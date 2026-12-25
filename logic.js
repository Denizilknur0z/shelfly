/* İş kuralları: arayüzden bağımsız, test edilebilir fonksiyonlar. */
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
  const norm = (s) => String(s || '').trim().toLocaleLowerCase('tr');
  const fail = (msg) => { throw new Error(msg); };
  const whole = (v) => (String(v).trim() === '' ? NaN : Number(v));

  const nextId = (list, prefix) => {
    const max = list.reduce((m, x) => Math.max(m, Number(x.id.split('-')[1]) || 0), 0);
    return `${prefix}-${String(max + 1).padStart(3, '0')}`;
  };

  const batchStock = (db, batchId) => db.movements
    .filter((h) => h.batchId === batchId)
    .reduce((s, h) => s + (h.type === 'in' ? h.qty : -h.qty), 0);

  const stock = (db, materialId) => db.movements
    .filter((h) => h.materialId === materialId)
    .reduce((s, h) => s + (h.type === 'in' ? h.qty : -h.qty), 0);

  const activeMaterials = (db) => db.materials.filter((m) => !m.deleted);
  const isCritical = (db, m) => stock(db, m.id) <= m.threshold;
  const criticalList = (db) => activeMaterials(db).filter((m) => isCritical(db, m));

  /* Stoğu kalan partiler, son kullanım tarihi en yakın olan önce. */
  const openBatches = (db, materialId) => db.batches
    .filter((b) => b.materialId === materialId && batchStock(db, b.id) > 0)
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));

  const daysLeft = (expiry, today) => Math.round((new Date(expiry + 'T00:00') - new Date(isoDay(today) + 'T00:00')) / 864e5);

  const expiring = (db, today, within = 30) => activeMaterials(db).flatMap((m) =>
    openBatches(db, m.id)
      .filter((b) => b.expiry && daysLeft(b.expiry, today) <= within)
      .map((b) => ({ material: m, batch: b, days: daysLeft(b.expiry, today) })))
    .sort((a, b) => a.days - b.days);

  function checkCard(db, f, selfId) {
    const name = String(f.name || '').trim();
    if (!name) fail('Malzeme adı boş bırakılamaz.');
    if (activeMaterials(db).some((m) => m.id !== selfId && norm(m.name) === norm(name))) fail('Bu adla bir malzeme zaten kayıtlı.');
    if (!f.category) fail('Kategori seçin.');
    if (!f.unit) fail('Ölçü birimi seçin.');
    const threshold = whole(f.threshold);
    if (!Number.isInteger(threshold) || threshold < 0) fail('Kritik stok sınırı 0 veya pozitif tam sayı olmalı.');
    return { name, category: f.category, unit: f.unit, threshold, location: String(f.location || '').trim() };
  }

  function addMovement(db, f, user, now) {
    const m = activeMaterials(db).find((x) => x.id === f.materialId) || fail('Malzeme seçin.');
    const qty = whole(f.qty);
    if (!Number.isInteger(qty) || qty <= 0) fail('Miktar pozitif tam sayı olmalı.');
    const note = String(f.note || '').trim();
    if (!note) fail('İşlem gerekçesi zorunludur.');
    const record = (batch, type, amount) => db.movements.push({
      id: nextId(db.movements, 'HR'), materialId: m.id, batchId: batch.id, type, qty: amount,
      note, user, at: now.toISOString(), balance: stock(db, m.id) + (type === 'in' ? amount : -amount),
    });

    if (f.type === 'in') {
      const code = String(f.batchCode || '').trim();
      if (!code) fail('Parti numarası zorunludur.');
      let batch = db.batches.find((b) => b.materialId === m.id && norm(b.code) === norm(code));
      if (batch && f.expiry && batch.expiry !== f.expiry) fail('Bu parti numarası farklı bir son kullanım tarihiyle kayıtlı.');
      if (!batch) {
        batch = { id: nextId(db.batches, 'PRT'), materialId: m.id, code, expiry: f.expiry || '' };
        db.batches.push(batch);
      }
      record(batch, 'in', qty);
    } else if (f.type === 'out') {
      const available = stock(db, m.id);
      if (qty > available) fail(`Yetersiz stok: mevcut ${available} ${m.unit}, istenen ${qty} ${m.unit}.`);
      let left = qty;
      for (const batch of openBatches(db, m.id)) {
        const take = Math.min(left, batchStock(db, batch.id));
        record(batch, 'out', take);
        left -= take;
        if (!left) break;
      }
    } else fail('İşlem türü seçin.');
  }

  function addMaterial(db, f, user, now) {
    const card = checkCard(db, f);
    const qty = whole(f.qty);
    if (!Number.isInteger(qty) || qty < 0) fail('Başlangıç miktarı 0 veya pozitif tam sayı olmalı.');
    if (qty > 0 && !String(f.batchCode || '').trim()) fail('Başlangıç miktarı için parti numarası girin.');
    const m = { id: nextId(db.materials, 'MLZ'), ...card };
    db.materials.push(m);
    if (qty > 0) addMovement(db, { materialId: m.id, type: 'in', qty, note: 'Başlangıç stoğu', batchCode: f.batchCode, expiry: f.expiry }, user, now);
    return m;
  }

  function updateMaterial(db, id, f) {
    const m = activeMaterials(db).find((x) => x.id === id) || fail('Malzeme bulunamadı.');
    const card = checkCard(db, f, id);
    if (card.unit !== m.unit && db.movements.some((h) => h.materialId === id)) fail('Hareketi olan malzemenin ölçü birimi değiştirilemez.');
    Object.assign(m, card);
  }

  /* Kart listeden kalkar; hareket geçmişi izlenebilirlik için korunur. */
  function deleteMaterial(db, id) {
    const m = activeMaterials(db).find((x) => x.id === id) || fail('Malzeme bulunamadı.');
    m.deleted = true;
    db.needs = db.needs.filter((n) => !(n.materialId === id && n.status === 'Bekliyor'));
  }

  const isOpenNeed = (n) => n.status === 'Bekliyor' || n.status === 'Onaylandı' || n.status === 'Sipariş verildi';

  /* Kritik malzemelerden, açık talebi olmayanları ihtiyaç listesine ekler. */
  function prepareNeeds(db, user, now) {
    let added = 0;
    for (const m of criticalList(db)) {
      if (db.needs.some((n) => n.materialId === m.id && isOpenNeed(n))) continue;
      db.needs.push({
        id: nextId(db.needs, 'IHT'), materialId: m.id, qty: Math.max(1, m.threshold * 2 - stock(db, m.id)),
        status: 'Bekliyor', createdBy: user, at: now.toISOString(), note: '',
      });
      added++;
    }
    return added;
  }

  /* Depo sorumlusunun tek bir malzeme için elle açtığı talep */
  function addNeed(db, f, user, now) {
    const m = activeMaterials(db).find((x) => x.id === f.materialId) || fail('Malzeme seçin.');
    const qty = whole(f.qty);
    if (!Number.isInteger(qty) || qty <= 0) fail('Miktar pozitif tam sayı olmalı.');
    if (db.needs.some((n) => n.materialId === m.id && isOpenNeed(n))) fail('Bu malzeme için açık bir talep zaten var.');
    db.needs.push({ id: nextId(db.needs, 'IHT'), materialId: m.id, qty, status: 'Bekliyor', createdBy: user, at: now.toISOString(), note: '' });
  }

  const NEXT = { Bekliyor: ['Onaylandı', 'Reddedildi'], Onaylandı: ['Sipariş verildi'], 'Sipariş verildi': ['Teslim alındı'] };

  function setNeedStatus(db, id, status, note = '') {
    const n = db.needs.find((x) => x.id === id) || fail('Talep bulunamadı.');
    if (!(NEXT[n.status] || []).includes(status)) fail('Bu durum geçişi yapılamaz.');
    if (status === 'Reddedildi' && !note.trim()) fail('Red gerekçesi yazın.');
    n.status = status;
    n.note = note.trim();
  }

  const ROLES = { admin: 'Yönetici', depo: 'Depo sorumlusu', satin: 'Satın alma sorumlusu' };

  /* Başlangıç hesapları. Parolalar düz metin tutulmaz; tuzlu SHA-256 özeti saklanır. */
  const seedUsers = () => [
    { username: 'admin', name: 'Yönetici', role: 'admin', salt: '207c47fd551047e3', hash: 'd2b96221b0ae532e93f940d177dbe2bd994be0caac7b355fe9a88f91c51d2f62' },
    { username: 'depo', name: 'Depo sorumlusu', role: 'depo', salt: '11499fb7809bd262', hash: '0baffdd70c028dd41124b1c2d28138964b4ac83c499fef63ae0435fb21a90de2' },
    { username: 'satinalma', name: 'Satın alma sorumlusu', role: 'satin', salt: '7586d8dde189db7a', hash: 'e42aeb78927b3fcc39f02977e9d23febfc33e38463e4a285e90e233d23900b53' }
  ];

  /* passwordHash: arayüzde hesaplanır; boşsa mevcut parola korunur. */
  function saveUser(db, f, currentUsername) {
    const old = db.users.find((u) => u.username === currentUsername);
    const name = String(f.name || '').trim();
    const username = old ? old.username : String(f.username || '').trim().toLowerCase();
    if (!name) fail('Ad soyad boş bırakılamaz.');
    if (!/^[a-z0-9._-]{3,20}$/.test(username)) fail('Kullanıcı adı 3-20 karakter olmalı; küçük İngilizce harf, rakam, nokta veya tire kullanın.');
    if (!old && db.users.some((u) => u.username === username)) fail('Bu kullanıcı adı zaten kayıtlı.');
    if (!ROLES[f.role]) fail('Rol seçin.');
    const password = String(f.password || '');
    if ((!old || password) && password.length < 6) fail('Parola en az 6 karakter olmalı.');
    if (old && old.role === 'admin' && f.role !== 'admin' && db.users.filter((u) => u.role === 'admin').length === 1) fail('Son yöneticinin rolü değiştirilemez.');
    const record = { username, name, role: f.role, salt: password ? f.salt : old.salt, hash: password ? f.passwordHash : old.hash };
    if (old) Object.assign(old, record); else db.users.push(record);
    return record;
  }

  function deleteUser(db, username, actingUsername) {
    const u = db.users.find((x) => x.username === username) || fail('Kullanıcı bulunamadı.');
    if (username === actingUsername) fail('Kendi hesabınızı silemezsiniz.');
    if (u.role === 'admin' && db.users.filter((x) => x.role === 'admin').length === 1) fail('Son yönetici silinemez.');
    db.users = db.users.filter((x) => x !== u);
  }

  function seed(now) {
    const db = { materials: [], batches: [], movements: [], needs: [], users: seedUsers() };
    const exp = (n) => isoDay(addDays(now, n));
    const at = (daysAgo, h, min) => { const d = addDays(now, -daysAgo); d.setHours(h, min, 0, 0); return d; };
    const user = 'Depo sorumlusu';
    /* ad, kategori, birim, eşik, konum, ilk miktar, parti, skt(gün), sonraki hareket */
    const rows = [
      ['Nitril eldiven · M', 'Sarf malzeme', 'kutu', 5, 'A-01', 8, 'EL-2611', 520, ['out', 4, 'Tedavi odası 2']],
      ['Cerrahi maske', 'Sarf malzeme', 'kutu', 5, 'A-02', 6, 'MK-2608', 600, ['in', 6, 'Satın alma teslimatı']],
      ['Kompozit dolgu · A2', 'Restoratif', 'tüp', 4, 'B-01', 4, 'KD-2605', 15, ['out', 1, 'Tedavi odası 1']],
      ['Yüzey dezenfektanı', 'Hijyen', 'şişe', 3, 'C-01', 3, 'DZ-2609', 280, ['out', 1, 'Temizlik kullanımı']],
      ['Sterilizasyon poşeti', 'Sterilizasyon', 'paket', 6, 'D-01', 18, 'SP-2610', 660],
      ['Aljinat ölçü maddesi', 'Ölçü', 'paket', 3, 'B-02', 7, 'AL-2606', 25],
      ['Pamuk rulo', 'Sarf malzeme', 'paket', 8, 'A-03', 12, 'PR-2607', 560, ['in', 12, 'Satın alma teslimatı']],
      ['Aspiratör ucu', 'Sarf malzeme', 'paket', 5, 'A-04', 17, 'AU-2609', 630, ['out', 2, 'Tedavi odası 2']],
    ];
    rows.forEach(([name, category, unit, threshold, location, qty, batchCode, skt], i) => {
      addMaterial(db, { name, category, unit, threshold, location, qty, batchCode, expiry: exp(skt) }, user, at(3, 9, i * 5));
    });
    rows.forEach((r, i) => {
      if (!r[8]) return;
      const [type, qty, note] = r[8];
      addMovement(db, { materialId: db.materials[i].id, type, qty, note, batchCode: r[6] }, user, at(1, 10 + i, 10));
    });
    return db;
  }

  const api = {
    isoDay, stock, batchStock, openBatches, activeMaterials, isCritical, criticalList, expiring, daysLeft,
    addMaterial, updateMaterial, deleteMaterial, addMovement, prepareNeeds, addNeed, setNeedStatus, seed, NEXT,
    ROLES, seedUsers, saveUser, deleteUser,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Stok = api;
})(this);

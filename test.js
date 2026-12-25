// Çalıştırma: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./logic.js');

const now = new Date(2026, 11, 25, 10, 0);
const fresh = () => S.seed(now);
const out = (db, materialId, qty, note = 'Deneme') => S.addMovement(db, { materialId, type: 'out', qty, note }, 'Test', now);
const card = { name: 'Gazlı bez', category: 'Sarf malzeme', unit: 'paket', threshold: '4', qty: '10', batchCode: 'GB-1', expiry: '2028-11-01' };

test('örnek veri: 8 malzeme, 3 kritik stok', () => {
  const db = fresh();
  assert.equal(S.activeMaterials(db).length, 8);
  assert.equal(S.criticalList(db).length, 3);
});

test('boş adlı malzeme kaydedilemez', () => {
  assert.throws(() => S.addMaterial(fresh(), { ...card, name: '  ' }, 'Test', now), /boş/);
});

test('negatif kritik sınır ve başlangıç miktarı reddedilir', () => {
  assert.throws(() => S.addMaterial(fresh(), { ...card, threshold: '-1' }, 'Test', now), /sınır/);
  assert.throws(() => S.addMaterial(fresh(), { ...card, qty: '-5' }, 'Test', now), /miktar/);
});

test('başlangıç miktarı hareket defterine işlenir', () => {
  const db = fresh();
  const m = S.addMaterial(db, card, 'Test', now);
  assert.equal(S.stock(db, m.id), 10);
  assert.equal(db.movements.at(-1).note, 'Başlangıç stoğu');
});

test('stoktan fazla çıkış reddedilir ve bakiye değişmez', () => {
  const db = fresh();
  assert.throws(() => out(db, 'MLZ-001', 5), /Yetersiz stok/);
  assert.equal(S.stock(db, 'MLZ-001'), 4);
});

test('gerekçesiz ve sıfır miktarlı hareket reddedilir', () => {
  assert.throws(() => out(fresh(), 'MLZ-001', 1, ''), /gerekçesi/);
  assert.throws(() => out(fresh(), 'MLZ-001', 0), /pozitif/);
});

test('çıkış, son kullanımı en yakın partiden düşülür', () => {
  const db = fresh();
  S.addMovement(db, { materialId: 'MLZ-002', type: 'in', qty: 5, note: 'Teslimat', batchCode: 'YENI', expiry: '2027-01-05' }, 'Test', now);
  out(db, 'MLZ-002', 7);
  assert.equal(S.batchStock(db, db.batches.find((b) => b.code === 'YENI').id), 0);
  assert.equal(S.stock(db, 'MLZ-002'), 10);
});

test('stok alt sınıra eşitken uyarı açık kalır, aşınca kapanır', () => {
  const db = fresh();
  const into = (qty) => S.addMovement(db, { materialId: 'MLZ-001', type: 'in', qty, note: 'Teslimat', batchCode: 'EL-2611' }, 'Test', now);
  const m = db.materials[0];
  into(1);
  assert.equal(S.isCritical(db, m), true);
  into(1);
  assert.equal(S.isCritical(db, m), false);
});

test('30 gün içinde son kullanımı dolacak partiler ayrılır', () => {
  assert.deepEqual(S.expiring(fresh(), now).map((e) => e.batch.code), ['KD-2605', 'AL-2606']);
});

test('düzenleme kaydedilir; hareketli malzemenin birimi değişmez', () => {
  const db = fresh();
  const m = db.materials[0];
  S.updateMaterial(db, m.id, { ...m, threshold: '2' });
  assert.equal(S.isCritical(db, m), false);
  assert.throws(() => S.updateMaterial(db, m.id, { ...m, unit: 'adet' }), /birimi/);
});

test('silinen malzeme listeden kalkar, geçmişi korunur', () => {
  const db = fresh();
  const count = db.movements.length;
  S.deleteMaterial(db, 'MLZ-001');
  assert.equal(S.activeMaterials(db).length, 7);
  assert.equal(db.movements.length, count);
});

test('ihtiyaç listesi tekrar kayıt üretmez', () => {
  const db = fresh();
  assert.equal(S.prepareNeeds(db, 'Test', now), 3);
  assert.equal(S.prepareNeeds(db, 'Test', now), 0);
});

test('talep akışı sırayla ilerler; red gerekçe ister', () => {
  const db = fresh();
  S.prepareNeeds(db, 'Test', now);
  assert.throws(() => S.setNeedStatus(db, 'IHT-001', 'Teslim alındı'), /geçişi/);
  assert.throws(() => S.setNeedStatus(db, 'IHT-002', 'Reddedildi'), /gerekçesi/);
  S.setNeedStatus(db, 'IHT-001', 'Onaylandı');
  S.setNeedStatus(db, 'IHT-001', 'Sipariş verildi');
  assert.equal(db.needs[0].status, 'Sipariş verildi');
});

test('kullanıcı ekleme, düzenleme ve silme kuralları', () => {
  const db = S.seed(new Date());
  const f = { name: 'Ayşe Demir', username: 'ayse', role: 'depo', password: 'abcdef', salt: 's', passwordHash: 'h' };
  S.saveUser(db, f);
  assert.equal(db.users.length, 4);
  assert.throws(() => S.saveUser(db, f), /zaten kayıtlı/);
  assert.throws(() => S.saveUser(db, { ...f, username: 'mehmet', password: '123' }), /en az 6/);
  S.saveUser(db, { name: 'Ayşe Kaya', role: 'satin', password: '' }, 'ayse');
  assert.deepEqual([db.users[3].name, db.users[3].role, db.users[3].hash], ['Ayşe Kaya', 'satin', 'h']);
  assert.throws(() => S.saveUser(db, { name: 'Yönetici', role: 'depo' }, 'admin'), /Son yöneticinin/);
  assert.throws(() => S.deleteUser(db, 'admin', 'admin'), /Kendi hesabınızı/);
  assert.throws(() => S.deleteUser(db, 'admin', 'ayse'), /Son yönetici/);
  S.deleteUser(db, 'ayse', 'admin');
  assert.equal(db.users.length, 3);
});

test('elle talep: miktar doğrulanır, açık talep tekrarlanmaz', () => {
  const db = fresh();
  S.addNeed(db, { materialId: 'MLZ-002', qty: '5' }, 'Depo', now);
  assert.deepEqual([db.needs[0].status, db.needs[0].qty], ['Bekliyor', 5]);
  assert.throws(() => S.addNeed(db, { materialId: 'MLZ-002', qty: '2' }, 'Depo', now), /açık bir talep/);
  assert.throws(() => S.addNeed(db, { materialId: 'MLZ-005', qty: '0' }, 'Depo', now), /pozitif/);
});

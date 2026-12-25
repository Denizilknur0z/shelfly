/* Arayüz: giriş, roller, ekranlar. İş kuralları logic.js içindedir. */
(function () {
  'use strict';
  const S = window.Stok;
  const DB_KEY = 'klinikStok.db.v1';
  const SESSION_KEY = 'klinikStok.user';

  const CATEGORIES = ['Sarf malzeme', 'Restoratif', 'Hijyen', 'Sterilizasyon', 'Ölçü', 'Diğer'];
  const UNITS = ['kutu', 'paket', 'tüp', 'şişe', 'adet'];
  const ALL = ['admin', 'depo', 'satin'];
  const STOCK = ['admin', 'depo'];
  /* başlık, kısa ad, simge, roller */
  const PAGES = {
    stok: ['Envanter', 'Envanter', 'box', ALL],
    hareketler: ['Hareketler', 'Hareketler', 'swap', ALL],
    uyarilar: ['Kritik uyarılar', 'Uyarılar', 'alert', STOCK],
    ihtiyac: ['İhtiyaç listesi', 'İhtiyaç', 'list', ALL],
    kullanicilar: ['Kullanıcılar', 'Kullanıcılar', 'users', ['admin']],
    kullanici: ['Kullanıcı', '', '', ['admin']],
    ekle: ['Yeni malzeme', '', '', STOCK],
    duzenle: ['Malzemeyi düzenle', '', '', STOCK],
  };
  const home = () => (user.role === 'satin' ? 'ihtiyac' : 'stok');
  const ICONS = {
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7.5M18 15.5c2.5.7 4 2.5 4 5.5',
    box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8', swap: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7',
    alert: 'M12 3l10 18H2zM12 10v5M12 18v.5', list: 'M9 6h12M9 12h12M9 18h12M4 6v.5M4 12v.5M4 18v.5',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', plus: 'M12 5v14M5 12h14',
    in: 'M12 4v12M7 11l5 5 5-5M5 20h14', out: 'M12 16V4M7 9l5-5 5 5M5 20h14', x: 'M6 6l12 12M18 6L6 18',
    back: 'M15 5l-7 7 7 7', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  };
  const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
  const LOGO = '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect class="tile" width="32" height="32" rx="6"/><path class="shelf" d="M7.5 15.5h17M7.5 25h17"/><rect x="9" y="8" width="6" height="6" rx="1"/><rect x="17.5" y="10" width="5.5" height="4" rx="1" opacity=".6"/><rect x="13" y="18.5" width="7" height="5" rx="1"/></svg>';
  const REASONS = { out: ['Tedavi odası 1', 'Tedavi odası 2', 'Sterilizasyon', 'Temizlik'], in: ['Satın alma teslimatı', 'İade', 'Sayım düzeltmesi'] };

  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => (iso ? new Date(iso + (iso.length === 10 ? 'T00:00' : '')).toLocaleDateString('tr-TR') : '—');
  const stamp = (iso) => new Date(iso).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  let db = load();
  const findUser = (username) => db.users.find((u) => u.username === username) || null;
  let user = findUser(sessionStorage.getItem(SESSION_KEY));
  let flash = '';
  let lastHash = '';
  const filters = { q: '', cat: '', status: '', exp: '', sort: 'name' };
  const moveFilters = { q: '', type: '', material: '', days: '' };
  const needFilters = { q: '', status: '', order: 'new' };
  let selected = '';

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(DB_KEY));
      if (saved && saved.materials) {
        if (!saved.users) saved.users = S.seedUsers();
        return saved;
      }
    } catch (e) { /* bozuk kayıt: örnek veriyle yeniden başla */ }
    const fresh = S.seed(new Date());
    localStorage.setItem(DB_KEY, JSON.stringify(fresh));
    return fresh;
  }
  const save = () => localStorage.setItem(DB_KEY, JSON.stringify(db));

  const material = (id) => db.materials.find((m) => m.id === id);
  const batch = (id) => db.batches.find((b) => b.id === id);
  const can = (page) => PAGES[page] && PAGES[page][3].includes(user.role);
  const isDepo = () => STOCK.includes(user.role); // stok yetkisi: depo ve yönetici
  const canBuy = () => user.role === 'satin' || user.role === 'admin';
  const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toLocaleUpperCase('tr');
  const digest = async (salt, password) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${password}`)))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const button = (href, text, kind = 'primary') => `<a class="btn ${kind}" href="#${href}">${text}</a>`;
  const state = (text, kind) => `<span class="state ${kind}">${esc(text)}</span>`;
  /* sütun: [başlık, sınıf]; sınıflar mobil yerleşimi ve dar ekranda gizlemeyi belirler */
  const table = (cols, rows, empty, rowClass = () => '') => (rows.length
    ? `<div class="sheet"><table><thead><tr>${cols.map(([h, c = '']) => `<th scope="col" class="${c}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r, n) =>
      `<tr class="${rowClass(n)}">${r.map((v, i) => `<td class="${cols[i][1] || ''}" data-label="${cols[i][0]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<p class="empty">${empty}</p>`);
  const sel = (key, label, opts, value) => `<select id="${key}" aria-label="${label}">${opts.map(([v, t]) =>
    `<option value="${esc(v)}"${value === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const search = (value, hint) => `<label class="search">${icon('search')}<input id="q" type="search" placeholder="${hint}" aria-label="${hint}" value="${esc(value)}"></label>`;
  const nameLink = (m) => (m.deleted ? `<b class="name">${esc(m.name)}</b> <span class="faint">silinmiş</span>` : `<a class="name" href="#stok/${m.id}">${esc(m.name)}</a>`);
  const muted = (v) => `<span class="muted">${v}</span>`;
  /* Uyarısı olan benzersiz malzemeler: minimum stok ve/veya 30 gün içinde son kullanma */
  const alertCount = () => new Set([...S.criticalList(db).map((m) => m.id), ...S.expiring(db, new Date()).map((x) => x.material.id)]).size;
  /* Filtre alanlarını state nesnesine bağlar; liste yerinde yeniden çizilir */
  const bind = (state, draw) => {
    for (const key of Object.keys(state)) {
      const el = document.getElementById(key === 'q' ? 'q' : `f-${key}`);
      el?.addEventListener(key === 'q' ? 'input' : 'change', () => { state[key] = el.value; draw(); });
    }
  };
  const options = (list, selected) => list.map((v) => `<option${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const qtyText = (m) => `<span class="qty${S.isCritical(db, m) ? ' low' : ''}"><b>${S.stock(db, m.id)}</b> ${esc(m.unit)}</span>`;
  /* Stoğu olan partiler içinde son kullanımı en yakın olan */
  const nearest = (m) => {
    const b = S.openBatches(db, m.id).find((x) => x.expiry);
    return b ? { ...b, days: S.daysLeft(b.expiry, new Date()) } : null;
  };
  const expiryText = (m) => {
    const b = nearest(m);
    if (!b) return '<span class="faint">—</span>';
    const soon = b.days <= 30 ? ` · ${b.days < 0 ? 'süresi geçti' : `${b.days} gün`}` : '';
    return `<span class="${soon ? 'soon' : 'muted'}">${day(b.expiry)}${soon}</span>`;
  };
  const lastMove = (m) => {
    const h = db.movements.filter((x) => x.materialId === m.id).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))[0];
    if (!h) return '<span class="faint">—</span>';
    const when = new Date(h.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    return `<span class="faint">${when} · ${h.type === 'in' ? 'Giriş +' : 'Çıkış −'}${h.qty}</span>`;
  };
  const sortedMoves = () => db.movements.slice().sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const signed = (h) => `<b class="num">${h.type === 'in' ? '+' : '−'}${h.qty}</b>`;

  /* ---------- Ekranlar ---------- */
  const views = {
    stok(id) {
      if (id) {
        const m = material(id);
        if (m && !m.deleted) return detail(m);
      }
      const view = !filters.status && !filters.exp ? 'all' : filters.status === 'low' && !filters.exp ? 'low' : filters.exp === '30' && !filters.status ? 'soon' : 'custom';
      return {
        action: isDepo() ? button('ekle', 'Malzeme ekle') : '',
        body: `<div class="toolbar">
          ${sel('view', 'Görünüm', [['all', 'Tüm malzemeler'], ['low', 'Azalan stok'], ['soon', 'SKT yaklaşan'], ...(view === 'custom' ? [['custom', 'Özel filtre']] : [])], view)}
          ${sel('f-sort', 'Sıralama', [['name', 'Sıralama: Malzeme adı'], ['stock', 'Sıralama: Mevcut stok'], ['expiry', 'Sıralama: Son kullanma'], ['code', 'Sıralama: Kod']], filters.sort)}
          ${sel('f-cat', 'Kategori', [['', 'Kategori'], ...CATEGORIES.map((c) => [c, c])], filters.cat)}
          ${sel('f-status', 'Stok durumu', [['', 'Stok durumu'], ['low', 'Azalan'], ['ok', 'Yeterli']], filters.status)}
          ${sel('f-exp', 'Son kullanma', [['', 'Son kullanma'], ['30', '30 gün içinde'], ['180', '6 ay içinde']], filters.exp)}
          ${search(filters.q, 'Malzeme, kod veya konum ara')}</div><div class="content" id="rows"></div>`,
        after() {
          $('#view').addEventListener('change', (e) => { setView(e.target.value); render(); });
          bind(filters, drawRows);
          for (const key of ['status', 'exp']) $(`#f-${key}`).addEventListener('change', render);
          drawRows();
        },
      };
    },

    uyarilar() {
      const list = S.criticalList(db);
      const soon = S.expiring(db, new Date());
      return {
        action: list.length ? '<button class="btn primary" id="prepare">İhtiyaç listesini hazırla</button>' : '',
        body: `<div class="content stack"><section><h2>Minimum stokta veya altında <span>${list.length}</span></h2>
          ${table([['Malzeme', 't'], ['Mevcut', 'v r'], ['Minimum', 'r'], ['Eksik', 'r'], ['Konum', 'c1'], ['Talep durumu', ''], ['', 'a r']], list.map((m) => {
            const need = db.needs.filter((n) => n.materialId === m.id).pop();
            return [nameLink(m), qtyText(m), muted(`${m.threshold} ${esc(m.unit)}`),
              `${Math.max(0, m.threshold - S.stock(db, m.id))} ${esc(m.unit)}`, muted(esc(m.location) || '—'),
              muted(need ? esc(need.status) : 'Listede değil'),
              isDepo() ? `<button class="btn link" data-move="in" data-id="${m.id}">Stok girişi</button>` : ''];
          }), 'Minimum stoğun altında malzeme yok.')}</section>
          <section><h2>Son kullanma tarihi 30 gün içinde <span>${soon.length}</span></h2>
          ${table([['Malzeme', 't'], ['Miktar', 'v r'], ['Parti', 'c1'], ['Son kullanma', ''], ['Kalan süre', ''], ['Konum', 'c1'], ['', 'a r']], soon.map(({ material: m, batch: b, days }) => [
            nameLink(m), `<b class="num">${S.batchStock(db, b.id)} ${esc(m.unit)}</b>`, muted(esc(b.code)), muted(day(b.expiry)),
            `<span class="soon">${days < 0 ? 'süresi geçti' : `${days} gün`}</span>`, muted(esc(m.location) || '—'),
            isDepo() ? `<button class="btn link" data-move="out" data-id="${m.id}">Stok çıkışı</button>` : '']), 'Süresi yaklaşan parti yok.')}</section></div>`,
        after() {
          $('#prepare')?.addEventListener('click', () => {
            const n = S.prepareNeeds(db, user.name, new Date());
            save();
            flash = n ? `${n} malzeme ihtiyaç listesine eklendi.` : 'Kritik malzemelerin tümü zaten listede.';
            go('ihtiyac');
          });
        },
      };
    },

    ihtiyac() {
      const count = (s) => db.needs.filter((n) => n.status === s).length;
      return {
        action: '',
        body: `<div class="toolbar">
          ${sel('f-status', 'Durum', [['', 'Tüm talepler'], ...['Bekliyor', 'Onaylandı', 'Sipariş verildi', 'Teslim alındı', 'Reddedildi'].map((x) => [x, x])], needFilters.status)}
          ${sel('f-order', 'Tarih sırası', [['new', 'Tarih: En yeni'], ['old', 'Tarih: En eski']], needFilters.order)}
          ${search(needFilters.q, 'Talep veya malzeme ara')}</div>
          <div class="content"><p class="summary"><b>${count('Bekliyor')}</b> onay bekliyor · <b>${count('Onaylandı')}</b> sipariş verilecek · <b>${count('Sipariş verildi')}</b> yolda</p><div id="rows"></div>
          <p class="hint">Akış: Bekliyor → Onaylandı → Sipariş verildi → Teslim alındı. Teslim alınan malzeme için depo sorumlusu stok girişi yapar.</p></div>`,
        after() { bind(needFilters, drawNeeds); drawNeeds(); },
      };
    },

    hareketler() {
      return {
        action: isDepo() ? '<button class="btn primary" data-move="out">Yeni hareket</button>' : '',
        body: `<div class="toolbar">
          ${sel('f-days', 'Tarih aralığı', [['', 'Tüm tarihler'], ['7', 'Son 7 gün'], ['30', 'Son 30 gün']], moveFilters.days)}
          ${sel('f-type', 'İşlem türü', [['', 'İşlem türü'], ['in', 'Giriş'], ['out', 'Çıkış']], moveFilters.type)}
          ${sel('f-material', 'Malzeme', [['', 'Malzeme'], ...db.materials.map((m) => [m.id, m.name])], moveFilters.material)}
          ${search(moveFilters.q, 'Malzeme veya gerekçe ara')}</div>
          <div class="content"><div id="rows"></div><p class="hint">Kayıtlar izlenebilirlik için değiştirilemez.</p></div>`,
        after() { bind(moveFilters, drawMoves); drawMoves(); },
      };
    },

    kullanicilar() {
      return {
        action: button('kullanici', 'Kullanıcı ekle'),
        body: `<div class="content stack"><section>${table([['Ad soyad', 't'], ['Kullanıcı adı', ''], ['Rol', ''], ['', 'a r']], db.users.map((u) => [
          `<a class="name" href="#kullanici/${u.username}">${esc(u.name)}</a>`, muted(esc(u.username)), esc(S.ROLES[u.role]),
          `<a class="btn link" href="#kullanici/${u.username}">Düzenle</a>${u.username === user.username ? '' : `<button class="btn link danger" data-deluser="${u.username}">Sil</button>`}`]), 'Kullanıcı yok.')}</section></div>`,
      };
    },
    kullanici(username) {
      const u = username ? findUser(username) : null;
      return username && !u ? null : userForm(u);
    },

    ekle() { return materialForm(); },
    duzenle(id) { const m = material(id); return m && !m.deleted ? materialForm(m) : null; },
  };

  function setView(v) {
    if (v === 'custom') return;
    filters.status = v === 'low' ? 'low' : '';
    filters.exp = v === 'soon' ? '30' : '';
  }

  function filtered() {
    const q = filters.q.toLocaleLowerCase('tr');
    const by = {
      name: (a, b) => a.name.localeCompare(b.name, 'tr'),
      stock: (a, b) => S.stock(db, a.id) - S.stock(db, b.id),
      expiry: (a, b) => (nearest(a)?.days ?? 1e9) - (nearest(b)?.days ?? 1e9),
      code: (a, b) => a.id.localeCompare(b.id),
    }[filters.sort];
    return S.activeMaterials(db).filter((m) => (!filters.cat || m.category === filters.cat)
      && (!filters.status || (filters.status === 'low') === S.isCritical(db, m))
      && (!filters.exp || nearest(m)?.days <= Number(filters.exp))
      && `${m.name} ${m.id} ${m.location}`.toLocaleLowerCase('tr').includes(q)).sort(by);
  }

  function drawRows() {
    const list = filtered();
    if (!list.some((m) => m.id === selected)) selected = '';
    const m = selected && material(selected);
    const pick = isDepo() ? [['', 'pick']] : [];
    const cols = [...pick, ['Malzeme', 't'], ['Kod', 'c2'], ['Kategori', 'c1'], ['Mevcut', 'v r'], ['Minimum', 'r'], ['Son kullanma', 'gap'], ['Konum', ''], ['Son hareket', 'c2'], ...(isDepo() ? [['', 'a only-m']] : [])];
    const bar = m ? `<div class="selbar"><span>${esc(m.name)} seçildi</span><button class="btn primary" data-move="out" data-id="${m.id}">Stok çıkışı</button><button class="btn" data-move="in" data-id="${m.id}">Stok girişi</button><a class="btn" href="#duzenle/${m.id}">Düzenle</a><button class="btn danger" data-delete="${m.id}">Sil</button></div>` : '';
    const soon = list.filter((x) => nearest(x)?.days <= 30).length;
    const rows = list.map((x) => [
      ...(isDepo() ? [`<input type="checkbox" data-pick="${x.id}" aria-label="${esc(x.name)} seç"${x.id === selected ? ' checked' : ''}>`] : []),
      nameLink(x), `<span class="faint">${x.id}</span>`, muted(esc(x.category)), qtyText(x), muted(`${x.threshold} ${esc(x.unit)}`), expiryText(x), muted(esc(x.location) || '—'), lastMove(x),
      ...(isDepo() ? [`<button class="btn" data-move="out" data-id="${x.id}">Stok çıkışı</button><button class="btn" data-move="in" data-id="${x.id}">Stok girişi</button>`] : []),
    ]);
    $('#rows').innerHTML = `${bar}${table(cols, rows, 'Aramanıza uyan malzeme yok.', (i) => (list[i].id === selected ? 'sel' : ''))}
      <p class="summary"><b>${list.length}</b> malzeme · <b>${list.filter((x) => S.isCritical(db, x)).length}</b> kritik stokta · <b>${soon}</b> tanesinin son kullanımı 30 gün içinde</p>`;
    document.querySelectorAll('[data-pick]').forEach((c) => c.addEventListener('change', () => {
      selected = c.checked ? c.dataset.pick : '';
      drawRows();
    }));
  }

  function drawMoves() {
    const f = moveFilters;
    const q = f.q.toLocaleLowerCase('tr');
    const since = f.days ? Date.now() - Number(f.days) * 864e5 : 0;
    const list = sortedMoves().filter((h) => (!f.type || h.type === f.type) && (!f.material || h.materialId === f.material)
      && new Date(h.at).getTime() >= since && `${material(h.materialId).name} ${h.note}`.toLocaleLowerCase('tr').includes(q));
    $('#rows').innerHTML = table([['Malzeme', 't'], ['Miktar', 'v r'], ['Tarih', ''], ['İşlem', ''], ['Kalan', 'r'], ['Parti', 'c2'], ['Gerekçe', ''], ['Yapan', 'c1']], list.map((h) => {
      const m = material(h.materialId);
      return [nameLink(m), signed(h), muted(stamp(h.at)), h.type === 'in' ? 'Giriş' : 'Çıkış', muted(`${h.balance} ${esc(m.unit)}`), muted(esc(batch(h.batchId).code)), esc(h.note), muted(esc(h.user))];
    }), 'Kayıt yok.');
  }

  function drawNeeds() {
    const f = needFilters;
    const q = f.q.toLocaleLowerCase('tr');
    const list = db.needs.filter((n) => (!f.status || n.status === f.status) && `${n.id} ${material(n.materialId).name}`.toLocaleLowerCase('tr').includes(q));
    if (f.order === 'new') list.reverse();
    $('#rows').innerHTML = needsTable(list);
  }

  /* Malzeme detayı: partiler ve geçmiş yalnızca burada */
  function detail(m) {
    const moves = sortedMoves().filter((h) => h.materialId === m.id);
    const open = S.openBatches(db, m.id);
    const facts = [['Mevcut stok', qtyText(m)], ['Minimum', `${m.threshold} ${esc(m.unit)}`], ['En yakın SKT', expiryText(m)], ['Kategori', esc(m.category)], ['Konum', esc(m.location) || '—'], ['Kod', m.id]];
    const entered = (b) => db.movements.find((h) => h.batchId === b.id);
    return {
      title: m.name,
      crumb: `<div class="crumb"><a href="#stok">Envanter</a> / ${m.id}</div>`,
      action: isDepo() ? `<button class="btn ghost danger" data-delete="${m.id}">Sil</button><a class="btn" href="#duzenle/${m.id}">Düzenle</a>
        <button class="btn" data-move="in" data-id="${m.id}">Stok girişi</button><button class="btn primary" data-move="out" data-id="${m.id}">Stok çıkışı</button>` : '',
      body: `<div class="content stack"><dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        <section><h2>Partiler <span>${open.length}</span></h2>${table([['Parti numarası', 't'], ['Kalan', 'v r'], ['Son kullanma', ''], ['Giriş tarihi', '']], open.map((b, i) => {
          const d = b.expiry ? S.daysLeft(b.expiry, new Date()) : null;
          return [`<b>${esc(b.code)}</b>${i === 0 ? ' <span class="faint">· önce kullanılacak</span>' : ''}`, `<b class="num">${S.batchStock(db, b.id)} ${esc(m.unit)}</b>`,
            `<span class="${d !== null && d <= 30 ? 'soon' : 'muted'}">${day(b.expiry)}${d !== null && d <= 30 ? ` · ${d} gün` : ''}</span>`, muted(stamp(entered(b).at))];
        }), 'Stokta parti yok.')}</section>
        <section><h2>Hareket geçmişi <span>${moves.length}</span></h2>${table([['Tarih', 't'], ['Miktar', 'v r'], ['İşlem', ''], ['Parti', 'c1'], ['Kalan', 'r'], ['Gerekçe', ''], ['Yapan', 'c1']], moves.map((h) => [
          muted(stamp(h.at)), signed(h), h.type === 'in' ? 'Giriş' : 'Çıkış', muted(esc(batch(h.batchId).code)), muted(`${h.balance} ${esc(m.unit)}`), esc(h.note), muted(esc(h.user))]), 'Hareket yok.')}</section></div>`,
    };
  }

  /* Stok giriş/çıkış penceresi; yalnızca işlem istendiğinde açılır */
  function openMovement(type, id) {
    const d = $('#dialog');
    const m = id && material(id);
    const reasons = REASONS[type].map((r) => `<option value="${r}">`).join('');
    d.innerHTML = `<form class="move" novalidate>
      <header><h2>${m ? (type === 'in' ? 'Stok girişi' : 'Stok çıkışı') : 'Yeni hareket'}</h2>${m ? `<p class="muted">${esc(m.name)} · ${m.id}</p>` : ''}</header><div class="dbody">
      ${m ? `<input type="hidden" name="materialId" value="${m.id}">`
        : `<label>Malzeme<select name="materialId"><option value="">Seçin</option>${S.activeMaterials(db).map((x) => `<option value="${x.id}">${esc(x.name)} (${S.stock(db, x.id)} ${esc(x.unit)})</option>`).join('')}</select></label>`}
      ${m ? `<input type="hidden" name="type" value="${type}">` : '<label>İşlem türü<select name="type"><option value="out">Çıkış</option><option value="in">Giriş</option></select></label>'}
      <label>Miktar${m ? ` (${esc(m.unit)})` : ''}<input name="qty" type="number" min="1" step="1" inputmode="numeric" value="1"></label>
      <label>Gerekçe<input name="note" list="reasons" autocomplete="off" placeholder="Örn. ${REASONS[type][0]}"></label>
      <datalist id="reasons">${reasons}</datalist>
      <div class="in-only"><label>Parti numarası<input name="batchCode" list="codes"></label><label>Son kullanım tarihi<input name="expiry" type="date"></label>
        <datalist id="codes">${db.batches.filter((b) => m && b.materialId === m.id).map((b) => `<option value="${esc(b.code)}">`).join('')}</datalist></div>
      <div class="preview" hidden></div><p class="error" role="alert"></p></div>
      <footer><button type="button" class="btn" data-close>Vazgeç</button><button class="btn primary save">Kaydet</button></footer></form>`;
    const form = $('form', d);
    const sync = () => {
      const out = form.type.value === 'out';
      form.classList.toggle('is-out', out);
      const x = material(form.materialId.value);
      const n = Number(form.qty.value);
      let html = '';
      if (x) {
        const have = S.stock(db, x.id);
        const valid = Number.isInteger(n) && n > 0 && (!out || n <= have);
        const next = valid ? (out ? have - n : have + n) : have;
        html = `<div class="change"><span class="muted">Stok</span><span><span class="muted">${have} ${esc(x.unit)} → </span><b>${next} ${esc(x.unit)}</b></span></div>`;
        if (out && valid) {
          let left = n;
          const used = [];
          for (const b of S.openBatches(db, x.id)) {
            if (!left) break;
            const take = Math.min(left, S.batchStock(db, b.id));
            left -= take;
            used.push(`${esc(b.code)} (${take})`);
          }
          html += `<p class="muted">Son kullanması en yakın partiden başlanır: ${used.join(', ')}.</p>`;
          if (next <= x.threshold) html += `<p class="low">Stok, ${x.threshold} ${esc(x.unit)} olan minimum sınırda veya altında kalacak.</p>`;
        } else if (out && n > have) html += `<p class="low">En fazla ${have} ${esc(x.unit)} çıkılabilir.</p>`;
      }
      $('.preview', d).innerHTML = html;
      $('.preview', d).hidden = !html;
      form.querySelector('.save').textContent = out ? 'Çıkışı kaydet' : 'Girişi kaydet';
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    $('[data-close]', d).addEventListener('click', () => d.close());
    submit(form, (f) => {
      S.addMovement(db, f, user.name, new Date());
      const x = material(f.materialId);
      flash = `${f.type === 'in' ? 'Giriş' : 'Çıkış'} kaydedildi. ${x.name}: ${S.stock(db, x.id)} ${x.unit}.${S.isCritical(db, x) ? ' Kritik stok uyarısı!' : ''}`;
      render();
    });
    sync();
    d.showModal();
  }

  function needsTable(list) {
    const labels = { Onaylandı: 'Onayla', Reddedildi: 'Reddet', 'Sipariş verildi': 'Sipariş verildi olarak işaretle', 'Teslim alındı': 'Teslim alındı olarak işaretle' };
    return table([['Malzeme', 't'], ['İstenen', 'v r'], ['Mevcut / minimum', 'r c1'], ['Talep', 'c2'], ['Talep eden', 'c2'], ['Tarih', ''], ['Durum', ''], ['', 'a r']], list.map((n) => {
      const m = material(n.materialId);
      const act = canBuy() && S.NEXT[n.status] ? [...S.NEXT[n.status]].reverse().map((x) =>
        `<button class="btn link${x === 'Reddedildi' ? ' danger' : ''}" data-need="${n.id}" data-status="${x}">${labels[x]}</button>`).join('') : '';
      const kind = { Bekliyor: 'soon', 'Teslim alındı': 'faint', Reddedildi: 'faint' }[n.status] || '';
      return [nameLink(m), `<b class="num">${n.qty} ${esc(m.unit)}</b>`, muted(`${S.stock(db, m.id)} / ${m.threshold}`), muted(n.id), muted(esc(n.createdBy)),
        muted(stamp(n.at)), `${state(n.status, kind)}${n.note ? `<small>${esc(n.note)}</small>` : ''}`, act];
    }), 'Talep yok.');
  }

  function materialForm(m) {
    const v = m || { name: '', category: '', unit: '', threshold: '', location: '' };
    const section = (title, text, fields) => `<section class="fsec"><div><h2>${title}</h2><p>${text}</p></div><div class="fields">${fields}</div></section>`;
    const moved = m && db.movements.some((h) => h.materialId === m.id);
    return {
      action: '',
      crumb: `<div class="crumb"><a href="#stok">Envanter</a> / ${m ? esc(m.name) : 'Yeni kayıt'}</div>`,
      body: `<form class="form content" novalidate>
        ${section('Malzeme bilgisi', m ? m.id : 'Kod kaydederken otomatik verilir.', `
          <label class="wide">Malzeme adı<input name="name" value="${esc(v.name)}"></label>
          <label>Kategori<select name="category"><option value="">Seçin</option>${options(CATEGORIES, v.category)}</select></label>
          <label>Ölçü birimi<select name="unit"><option value="">Seçin</option>${options(UNITS, v.unit)}</select>${moved ? '<small>Hareketi olan malzemede birim değiştirilemez.</small>' : ''}</label>
          <label>Minimum stok<input name="threshold" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.threshold)}"><small>Bu sınırda veya altında uyarı verilir.</small></label>
          <label>Depo konumu<input name="location" value="${esc(v.location)}" placeholder="Örn. A-06"></label>`)}
        ${m ? section('Stok', 'Miktar yalnızca giriş ve çıkış hareketiyle değişir.', `<div class="wide stockline"><span>Mevcut stok ${qtyText(m)}</span><button type="button" class="btn" data-move="in" data-id="${m.id}">Stok girişi</button><button type="button" class="btn" data-move="out" data-id="${m.id}">Stok çıkışı</button></div>`)
          : section('İlk parti', 'Elde stok yoksa miktarı 0 bırakın.', `
          <label class="wide">Başlangıç miktarı<input name="qty" type="number" min="0" step="1" inputmode="numeric"></label>
          <label>Parti numarası<input name="batchCode" placeholder="Kutudaki lot numarası"></label>
          <label>Son kullanım tarihi<input name="expiry" type="date"></label>`)}
        <p class="error" role="alert"></p>
        <footer>${m ? `<button type="button" class="btn ghost danger" data-delete="${m.id}">Malzemeyi sil</button>` : ''}<span></span>${button(m ? `stok/${m.id}` : 'stok', 'Vazgeç', '')}<button class="btn primary">${m ? 'Değişiklikleri kaydet' : 'Malzemeyi kaydet'}</button></footer></form>`,
      after() {
        submit($('form.form'), (f) => {
          let saved = m;
          if (m) S.updateMaterial(db, m.id, f);
          else saved = S.addMaterial(db, f, user.name, new Date());
          flash = m ? 'Malzeme güncellendi.' : 'Malzeme eklendi.';
          go(`stok/${saved.id}`);
        });
      },
    };
  }

  function userForm(u) {
    const own = u && u.username === user.username;
    return {
      action: '',
      title: u ? 'Kullanıcıyı düzenle' : 'Yeni kullanıcı',
      crumb: `<div class="crumb"><a href="#kullanicilar">Kullanıcılar</a> / ${u ? esc(u.username) : 'Yeni kayıt'}</div>`,
      body: `<form class="form content" novalidate><section class="fsec"><div><h2>Hesap bilgisi</h2><p>Rol, kullanıcının göreceği ekranları belirler.</p></div><div class="fields">
        <label class="wide">Ad soyad<input name="name" value="${esc(u?.name)}" autocomplete="off"></label>
        <label>Kullanıcı adı<input name="username" value="${esc(u?.username)}" autocomplete="off"${u ? ' disabled' : ''}></label>
        <label>Rol<select name="role"${own ? ' disabled' : ''}><option value="">Seçin</option>${Object.entries(S.ROLES).map(([k, t]) => `<option value="${k}"${u?.role === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="wide">${u ? 'Yeni parola' : 'Parola'}<input name="password" type="password" autocomplete="new-password"><small>${u ? 'Boş bırakırsanız parola değişmez.' : 'En az 6 karakter.'}</small></label></div></section>
        <p class="error" role="alert"></p>
        <footer><span></span>${button('kullanicilar', 'Vazgeç', '')}<button class="btn primary">${u ? 'Değişiklikleri kaydet' : 'Kullanıcıyı kaydet'}</button></footer></form>`,
      after() {
        const form = $('form.form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(form));
          if (own) f.role = u.role;
          if (f.password) {
            f.salt = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
            f.passwordHash = await digest(f.salt, f.password);
          }
          try {
            const saved = S.saveUser(db, f, u?.username);
            if (own) user = saved;
            save();
            flash = u ? 'Kullanıcı güncellendi.' : 'Kullanıcı kaydedildi.';
            go('kullanicilar');
          } catch (err) { $('.error', form).textContent = err.message; }
        });
      },
    };
  }

  /* ---------- Ortak ---------- */
  function submit(form, handler) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const copy = JSON.stringify(db);
      try {
        handler(Object.fromEntries(new FormData(form)));
        save();
      } catch (err) {
        db = JSON.parse(copy);
        $('.error', form).textContent = err.message;
      }
    });
  }

  function ask(title, text, okText, withNote) {
    const d = $('#dialog');
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p>${withNote ? '<label>Gerekçe<input name="note" autocomplete="off"></label>' : ''}
      <footer><button class="btn ghost" value="no">Vazgeç</button><button class="btn primary" value="ok">${esc(okText)}</button></footer></form>`;
    d.returnValue = '';
    d.showModal();
    return new Promise((resolve) => d.addEventListener('close', () =>
      resolve(d.returnValue === 'ok' ? { note: $('input', d)?.value || '' } : null), { once: true }));
  }

  function go(page) {
    if (location.hash === '#' + page) render();
    else location.hash = page;
  }

  function renderLogin() {
    document.body.className = 'login';
    $('#app').innerHTML = `<form class="loginbox" novalidate>
      <div class="brand">${LOGO}<div><b>Shelfly</b><small>Klinik stok ve malzeme takibi</small></div></div>
      <label>Kullanıcı adı<input name="username" autocomplete="username"></label>
      <label>Parola<input name="password" type="password" autocomplete="current-password"></label>
      <p class="error" role="alert"></p>
      <button class="btn primary">Giriş yap</button>
      <small>Hesabınız yoksa yöneticinize başvurun.</small>
      <small>Kayıtlar kurgusaldır ve yalnızca bu tarayıcıda saklanır.<br>Sistem Analizi ve Tasarımı · İlknur Özcomart</small></form>`;
    $('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const found = findUser(f.username.value.trim().toLowerCase());
      if (found && await digest(found.salt, f.password.value) === found.hash) {
        sessionStorage.setItem(SESSION_KEY, found.username);
        user = found;
        history.replaceState(null, '', location.pathname);
        go(home());
      } else $('.error').textContent = 'Kullanıcı adı veya parola hatalı.';
    });
  }

  function render() {
    if ($('#dialog').open) $('#dialog').close();
    if (!user) return renderLogin();
    let [page, id] = location.hash.slice(1).split('/');
    if (!can(page)) { page = home(); id = undefined; }
    let view = views[page](id);
    if (!view) { page = home(); view = views[page](); }
    const active = { ekle: 'stok', duzenle: 'stok', kullanici: 'kullanicilar' }[page] || page;
    const low = alertCount();
    if (page !== 'stok' || id) selected = '';
    const views2 = [['low', 'Azalan stok', S.criticalList(db).length], ['soon', 'SKT yaklaşan', S.activeMaterials(db).filter((m) => nearest(m)?.days <= 30).length]];
    document.body.className = '';
    $('#app').innerHTML = `
      <aside><div class="brand">${LOGO}<b>Shelfly</b></div>
        <nav aria-label="Ana menü">${Object.entries(PAGES).filter(([k, p]) => p[2] && can(k)).map(([k, p]) =>
          `<a href="#${k}" class="${k === active ? 'on' : ''}">${icon(p[2])}<span class="long">${p[0]}</span><span class="short">${p[1]}</span>${k === 'uyarilar' && low ? `<em title="Uyarısı olan malzeme">${low}</em>` : ''}</a>`).join('')}</nav>
        <div class="saved"><span>Görünümler</span>${views2.map(([k, t, n]) => `<button data-view="${k}">${t}<em>${n}</em></button>`).join('')}</div>
        <div class="me"><span class="avatar">${esc(initials(user.name))}</span><div><b>${esc(user.name)}</b><small>${S.ROLES[user.role]}</small></div></div>
        <div class="aside-links"><button class="btn link" id="logout">Çıkış yap</button><button class="btn link" id="reset">Örnek verileri sıfırla</button></div></aside>
      <main><div class="head"><div class="title">${view.crumb || ''}<h1>${esc(view.title || PAGES[page][0])}</h1></div><button class="btn link only-m" data-logout>Çıkış</button><div class="actions">${view.action}</div></div>
        ${flash ? `<div class="flash" role="status">${esc(flash)}</div>` : ''}
        ${view.body}</main>`;
    document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { setView(b.dataset.view); go('stok'); }));
    flash = '';
    view.after?.();
    const logout = () => { sessionStorage.removeItem(SESSION_KEY); user = null; history.replaceState(null, '', location.pathname); render(); };
    $('#logout').addEventListener('click', logout);
    $('[data-logout]').addEventListener('click', logout);
    $('#reset').addEventListener('click', async () => {
      if (!await ask('Örnek veriler sıfırlansın mı?', 'Yaptığınız tüm değişiklikler silinir.', 'Sıfırla')) return;
      db = { ...S.seed(new Date()), users: db.users }; save(); flash = 'Örnek veriler yüklendi.'; go(home());
    });
    if (location.hash !== lastHash) window.scrollTo(0, 0);
    lastHash = location.hash;
  }

  document.addEventListener('click', async (e) => {
    const move = e.target.closest('[data-move]');
    if (move) { openMovement(move.dataset.move, move.dataset.id); return; }
    const delUser = e.target.closest('[data-deluser]');
    if (delUser) {
      const u = findUser(delUser.dataset.deluser);
      if (!await ask('Kullanıcı silinsin mi?', `${u.name} artık giriş yapamaz. Hareket kayıtlarındaki adı korunur.`, 'Sil')) return;
      try { S.deleteUser(db, u.username, user.username); save(); flash = 'Kullanıcı silindi.'; } catch (err) { flash = err.message; }
      render();
      return;
    }
    const del = e.target.closest('[data-delete]');
    const need = e.target.closest('[data-need]');
    if (del) {
      const m = material(del.dataset.delete);
      if (!await ask('Malzeme silinsin mi?', `${m.name} listeden kaldırılır. Hareket geçmişi korunur.`, 'Sil')) return;
      S.deleteMaterial(db, m.id); save(); flash = 'Malzeme silindi.'; go('stok');
    } else if (need) {
      const { need: id, status } = need.dataset;
      let note = '';
      if (status === 'Reddedildi') {
        const answer = await ask('Talep reddedilsin mi?', 'Red gerekçesini yazın.', 'Reddet', true);
        if (!answer) return;
        note = answer.note;
      }
      try { S.setNeedStatus(db, id, status, note); save(); flash = `Talep durumu: ${status}.`; } catch (err) { flash = err.message; }
      render();
    }
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('storage', () => { db = load(); if (user) user = findUser(user.username); render(); });
  render();
})();

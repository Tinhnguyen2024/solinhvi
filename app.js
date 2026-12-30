'use strict';
const DEFAULT_CFG = Object.assign({
  TIEU_DE: 'SỔ LINH VỊ',
  PHU_DE: 'Cổng Thông Tin, Tra Cứu Linh Vị Trực Tuyến',
  TEN_LINH_DUONG: 'LINH ĐƯỜNG',
  TEN_TAB_TRA_CUU: 'Tra cứu & Linh Đường',
  TEN_TAB_THONG_BAO: 'Thông báo',
  TEN_CHU_TIEU: 'Chú Tiểu Dẫn Đường',
  DATA_URL: 'data/LINH_VI.xlsx',
  AN_BOT_SDT: true,
  HIEN_LIEN_LAC: true,
  SO_KET_QUA: 50,
  MAC_DINH_3D: true,
  HIEN_NUT_2D: false,
  SO_TANG_KE: 15,
  CHIEU_CAO_CHU_TIEU_CM: 170,
  THONG_BAO: []
}, window.APP_CONFIG || {});
const SETTINGS_KEY = 'solinhvi_ui_settings_v1';
const C = Object.assign({}, DEFAULT_CFG);
try {
  const savedCfg = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
  if (savedCfg && typeof savedCfg === 'object') {
    const serverTs = Number(DEFAULT_CFG.SETTINGS_UPDATED_AT || 0);
    const localTs = Number(savedCfg.SETTINGS_UPDATED_AT || 0);
    if (localTs >= serverTs) Object.assign(C, savedCfg);
    else localStorage.removeItem(SETTINGS_KEY);
  }
} catch (e) { }

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const fmt = n => Number(n).toLocaleString('vi-VN');
const S = { entry: null, khus: [], khuMap: {}, named: [], curKhu: null, curO: null, detailRec: null, results: [], shown: 0, tokens: [] };

/* ---------------- IndexedDB cache ---------------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('so-linh-vi', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  try { const db = await idb(); return await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); }
  catch (e) { return null; }
}
async function idbSet(k, v) {
  try { const db = await idb(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) { }
}

/* ---------------- Đọc Excel ---------------- */
let xlsxLoaded = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
async function parseExcel(buf) {
  try {
    return await new Promise((resolve, reject) => {
      const w = new Worker('parser-worker.js');
      w.onmessage = e => { w.terminate(); e.data.ok ? resolve(e.data.result) : reject(new Error(e.data.error)); };
      w.onerror = e => { w.terminate(); reject(new Error(e.message || 'worker')); };
      w.postMessage(buf.slice(0));
    });
  } catch (e) {
    console.warn('Worker lỗi, đọc trên luồng chính', e);
    xlsxLoaded = xlsxLoaded || Promise.all([loadScript('lib/xlsx.full.min.js'), loadScript('parser.js')]);
    await xlsxLoaded;
    return lvParseWorkbook(buf);
  }
}
async function digest(buf, fallback) {
  try { const h = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return fallback + ':' + buf.byteLength; }
}

async function loadData(force) {
  const cached = await idbGet('data');
  if (cached && !S.entry) useData(cached);
  if (!cached) setStatus('Đang tải dữ liệu từ file Excel…');
  try {
    const url = C.DATA_URL + (force ? (C.DATA_URL.includes('?') ? '&' : '?') + 't=' + Date.now() : '');
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('Không tải được file dữ liệu (HTTP ' + res.status + ')');
    const buf = await res.arrayBuffer();
    const key = await digest(buf, res.headers.get('etag') || res.headers.get('last-modified') || '');
    const sameServer = cached && cached.source === 'server' && cached.serverKey === key && cached.data && cached.data.ver === PARSER_VER_APP;
    if (sameServer) {
      if (force) toast('Dữ liệu đã là mới nhất');
      setStatus('');
      return;
    }
    setStatus('Đang đọc file Excel (lần đầu có thể mất vài giây)…');
    const data = await parseExcel(buf);
    const entry = { serverKey: key, source: 'server', fileDate: res.headers.get('last-modified') || '', loadedAt: Date.now(), size: buf.byteLength, data };
    await idbSet('data', entry);
    useData(entry);
    setStatus('');
    if (cached) toast('Đã cập nhật dữ liệu mới từ file Excel');
  } catch (e) {
    console.error(e);
    if (S.entry) { setStatus(''); if (force) toast('Không kết nối được, đang dùng dữ liệu đã lưu'); }
    else setStatus('⚠️ ' + e.message + '. Hãy kiểm tra kết nối mạng hoặc nạp file Excel ở tab Thông báo.', true);
  }
}
const PARSER_VER_APP = 3;

async function loadLocalFile(file) {
  try {
    toast('Đang đọc file ' + file.name + '…');
    const buf = await file.arrayBuffer();
    const data = await parseExcel(buf);
    if (!data.recs.length) throw new Error('Không tìm thấy sheet "SỔ HƯƠNG LINH" nào trong file');
    const old = await idbGet('data');
    const entry = { serverKey: old ? old.serverKey : '', source: 'local', fileName: file.name, fileDate: new Date(file.lastModified).toUTCString(), loadedAt: Date.now(), size: buf.byteLength, data };
    await idbSet('data', entry);
    useData(entry);
    toast('Đã nạp ' + fmt(S.named.length) + ' linh vị từ file ' + file.name);
  } catch (e) { toast('Lỗi đọc file: ' + e.message); }
}

function isThaiNhiRec(r) {
  if (!r || !r.t) return false;
  const ntu = norm(r.tu || '').replace(/\s+/g, ' ').trim();
  const ageNum = /^\d+$/.test(ntu) ? parseInt(ntu, 10) : null;
  if (ageNum === 1 || ageNum === 0 || /thang|ngay|tuan|so sinh/.test(ntu)) return true;
  const combined = (r.nt || '') + ' ' + (r.np || '');
  return /vo\s*danh|thai\s*nhi|hai\s*nhi|be\s*do|be\s*bo|chua\s*sinh|lac\s*thai|huy\s*do/.test(combined);
}

/* ---------------- Dựng dữ liệu ---------------- */
function useData(entry) {
  S.entry = entry;
  const { khus, recs } = entry.data;
  S.khus = khus.map(k => ({ id: k.id, sheet: k.sheet, os: new Map(), thaiNhiOs: new Set(), total: 0, filled: 0, maxO: 0 }));
  S.khuMap = {}; S.khus.forEach(k => S.khuMap[k.id] = k);
  S.named = [];
  for (const a of recs) {
    const r = { k: a[0], o: a[1], s: a[2], t: a[3], tu: a[4], n: a[5], p: a[6], sc: a[7], h: a[8], l: a[9], row: a[10] };
    const k = S.khuMap[r.k]; if (!k) continue;
    if (!k.os.has(r.o)) k.os.set(r.o, []);
    k.os.get(r.o).push(r);
    k.total++; if (r.o > k.maxO) k.maxO = r.o;
    if (r.t) {
      k.filled++;
      r.nt = norm(r.t); r.np = norm(r.p);
      r.wT = r.nt.split(' '); r.wP = r.np ? r.np.split(' ') : [];
      r.ld = r.l.replace(/\D/g, '');
      r.nx = norm([r.n, r.tu, r.sc, r.h, r.l, r.p, 'khu ' + r.k, 'o ' + r.o].join(' | '));
      S.named.push(r);
    }
  }
  S.khus.forEach(k => {
    k.os.forEach((arr, oNum) => {
      arr.sort((a, b) => a.s - b.s);
      let filled = 0, inf = 0;
      for (const r of arr) {
        if (r.t) {
          filled++;
          if (isThaiNhiRec(r)) inf++;
        }
      }
      if (inf >= 3 && filled > 0 && (inf / filled) >= 0.7) {
        k.thaiNhiOs.add(oNum);
      }
    });
  });
  S.hasContact = C.HIEN_LIEN_LAC && S.named.some(r => r.l);
  $('#q').placeholder = S.hasContact ? 'Nhập tên, pháp danh, mã vị trí hoặc SĐT...' : 'Nhập tên, pháp danh hoặc mã vị trí...';
  $('#f').placeholder = S.hasContact ? 'Năm mất, khu, tuổi hoặc SĐT (tùy chọn)...' : 'Năm mất, khu hoặc tuổi (tùy chọn)...';
  renderTemple(); renderInfo();
  window.dispatchEvent(new CustomEvent('slv:data', { detail: { khus: S.khus } }));
  handleHash();
}

/* ---------------- Tìm kiếm ---------------- */
function wordIncludes(hay, f) {
  let i = hay.indexOf(f);
  while (i >= 0) {
    const b = i === 0 || !/[a-z0-9]/.test(hay[i - 1]);
    const e = i + f.length >= hay.length || !/[a-z0-9]/.test(hay[i + f.length]) || /\d$/.test(f) === false;
    if (b && e) return true;
    i = hay.indexOf(f, i + 1);
  }
  return false;
}
function parsePos(q) {
  const m = q.match(/^(?:khu\s*)?([a-z])\s*[-.\/:, ]?\s*(?:o\s*)?(\d{1,4})(?:\s*[-.\/:, ]\s*(?:vt\s*|vi tri\s*)?(\d{1,3}))?$/);
  if (!m) return null;
  const k = m[1].toUpperCase();
  if (!S.khuMap[k]) return null;
  return { k, o: +m[2], s: m[3] ? +m[3] : null };
}

function queryRecords(qRaw, fRaw) {
  if (!S.entry) return { ready: false, list: [], pos: null, tokens: [] };
  const q = norm(qRaw).replace(/\s+/g, ' ').trim();
  const pos = parsePos(q);
  if (pos && !fRaw) {
    const k = S.khuMap[pos.k], arr = k && k.os.get(pos.o);
    if (!arr) return { ready: true, list: [], pos, tokens: [], missingO: true };
    const list = arr.filter(r => r.t && (!pos.s || r.s === pos.s));
    return { ready: true, list, pos, tokens: [] };
  }
  const tokens = q ? q.split(' ') : [];
  const txt = tokens.filter(t => !/^\d+$/.test(t)), nums = tokens.filter(t => /^\d+$/.test(t));
  const filters = norm(fRaw).split(/[,;]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const phrase = txt.join(' ');
  const out = [];
  for (const r of S.named) {
    let score = 0, ok = true;
    for (const t of txt) {
      if (r.wT.includes(t)) score += 3;
      else if (r.wT.some(w => w.startsWith(t))) score += 2;
      else if (r.wP.includes(t)) score += 1.5;
      else if (r.wP.some(w => w.startsWith(t))) score += 1;
      else if (t.length >= 3 && r.nt.includes(t)) score += .5;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (txt.length) {
      if (r.nt === phrase) score += 20;
      else if (txt.length > 1 && r.nt.includes(phrase)) score += 6;
      if (r.wT[r.wT.length - 1] === txt[txt.length - 1]) score += 2;
    }
    for (const n of nums) {
      if (n.length >= 4 ? r.ld.includes(n) : (r.tu === n || String(r.o) === n || r.nx.includes(n))) score += 1;
      else { ok = false; break; }
    }
    if (!ok) continue;
    for (const f of filters) {
      const d = f.replace(/[\s.]/g, '');
      if (/^\d{4,}$/.test(d) && r.ld.includes(d)) continue;
      if (!wordIncludes(r.nx, f)) { ok = false; break; }
    }
    if (ok) out.push({ r, score });
  }
  out.sort((a, b) => b.score - a.score || (a.r.k < b.r.k ? -1 : a.r.k > b.r.k ? 1 : 0) || a.r.o - b.r.o || a.r.s - b.r.s);
  return { ready: true, list: out.map(x => x.r), pos: null, tokens: txt };
}

function goToLocationSmart(khuId, opt = {}) {
  if (window.SLV_3D && window.SLV_3D.is3DActive()) {
    window.SLV_3D.openKhu(khuId, opt);
  } else {
    openKhu(khuId, opt);
  }
}

function doSearch() {
  const qRaw = $('#q').value.trim(), fRaw = $('#f').value.trim();
  const box = $('#results');
  if (!S.entry) { setStatus('Dữ liệu chưa tải xong, vui lòng đợi…', true); return; }
  if (!qRaw && !fRaw) {
    box.innerHTML = '';
    setStatus(S.hasContact ? 'Vui lòng nhập họ tên, pháp danh, mã vị trí hoặc số điện thoại.' : 'Vui lòng nhập họ tên, pháp danh hoặc mã vị trí.', true);
    window.dispatchEvent(new CustomEvent('slv:search', { detail: { list: [] } }));
    return;
  }
  setStatus('');
  const res = queryRecords(qRaw, fRaw);
  if (res.pos && !fRaw) {
    if (res.missingO) {
      renderResults([], qRaw);
      setStatus('Không có ô số ' + res.pos.o + ' trong Khu ' + res.pos.k + '.', true);
      window.dispatchEvent(new CustomEvent('slv:search', { detail: { list: [] } }));
      return;
    }
    S.tokens = [];
    renderResults(res.list, qRaw);
    markTempleHits(res.list);
    window.dispatchEvent(new CustomEvent('slv:search', { detail: { list: res.list } }));
    goToLocationSmart(res.pos.k, { o: res.pos.o, s: res.pos.s, rec: res.list.length === 1 ? res.list[0] : null });
    return;
  }
  S.tokens = res.tokens;
  renderResults(res.list, qRaw || fRaw);
  markTempleHits(res.list);
  window.dispatchEvent(new CustomEvent('slv:search', { detail: { list: res.list } }));
}

function hl(text, ntext) {
  if (!S.tokens.length || !text) return esc(text);
  if (ntext.length !== text.length) return esc(text);
  const mark = new Array(text.length).fill(false);
  for (const t of S.tokens) {
    let i = ntext.indexOf(t);
    while (i >= 0) {
      if (i === 0 || ntext[i - 1] === ' ') for (let j = i; j < i + t.length; j++) mark[j] = true;
      i = ntext.indexOf(t, i + 1);
    }
  }
  let h = '', open = false;
  for (let i = 0; i < text.length; i++) {
    if (mark[i] && !open) { h += '<mark>'; open = true; }
    if (!mark[i] && open) { h += '</mark>'; open = false; }
    h += esc(text[i]);
  }
  return h + (open ? '</mark>' : '');
}
function maskPhone(s) {
  if (!C.AN_BOT_SDT) return s;
  return s.replace(/\d[\d .]{7,14}\d/g, m => { const d = m.replace(/\D/g, ''); if (d.length < 9 || d.length > 11) return m; return d.slice(0, 4) + '*'.repeat(d.length - 7) + d.slice(-3); });
}
function contactHtml(l) {
  if (!l || !C.HIEN_LIEN_LAC) return '';
  if (C.AN_BOT_SDT) return esc(maskPhone(l));
  return esc(l).replace(/(0\d[\d .]{7,12}\d)/g, m => `<a href="tel:${m.replace(/\D/g, '')}">${m}</a>`);
}
const show = v => v && !/^k$/i.test(v) ? v : '';
const posText = r => `Khu ${r.k} · Ô ${r.o} · Vị trí ${r.s}`;
const posCode = r => `${r.k}-${r.o}-${r.s}`;

function renderResults(list, q) {
  S.results = list; S.shown = 0;
  const box = $('#results');
  if (!list.length) { box.innerHTML = `<div class="card"><b>Không tìm thấy kết quả cho “${esc(q)}”.</b><p class="muted">Thử nhập ít chữ hơn, ví dụ chỉ tên hoặc họ + tên, không cần dấu.</p></div>`; return; }
  box.innerHTML = `<div class="res-head">Tìm thấy ${fmt(list.length)} kết quả</div><div id="resList"></div>`;
  moreResults();
}
function moreResults() {
  const list = S.results, el = $('#resList');
  const old = $('#btnMore'); if (old) old.remove();
  const end = Math.min(list.length, S.shown + C.SO_KET_QUA);
  let h = '';
  for (let i = S.shown; i < end; i++) {
    const r = list[i];
    h += `<div class="res">
      <div class="res-name">${hl(r.t, r.nt)}</div>
      ${r.p ? `<div class="res-pd">Pháp danh: ${hl(r.p, r.np)}</div>` : ''}
      <dl class="res-grid">
        <dt>Vị trí</dt><dd><span class="pos-badge">${esc(posText(r))}</span></dd>
        ${show(r.tu) ? `<dt>Tuổi</dt><dd>${esc(r.tu)}</dd>` : ''}
        ${show(r.n) ? `<dt>Ngày mất</dt><dd>${esc(r.n)}</dd>` : ''}
        ${show(r.sc) ? `<dt>Số cũ</dt><dd>${esc(r.sc)}</dd>` : ''}
        ${C.HIEN_LIEN_LAC && r.l ? `<dt>Liên lạc</dt><dd>${contactHtml(r.l)}</dd>` : ''}
      </dl>
      <button class="btn-outline" data-goto="${posCode(r)}">📍 Xem trên sơ đồ linh đường</button>
    </div>`;
  }
  el.insertAdjacentHTML('beforeend', h);
  S.shown = end;
  if (end < list.length) el.insertAdjacentHTML('afterend', `<button id="btnMore" class="btn-outline more">Xem thêm ${fmt(Math.min(C.SO_KET_QUA, list.length - end))} kết quả</button>`);
}
function findRec(code) {
  const [k, o, s] = code.split('-'); const arr = S.khuMap[k] && S.khuMap[k].os.get(+o);
  return arr ? arr.find(r => r.s === +s) : null;
}

/* ---------------- Mô hình linh đường ---------------- */
function renderTemple() {
  $('#khuCount').textContent = S.khus.length;
  $('#temple').innerHTML = `<div class="tp">
    <div class="tp-finial"></div>
    <div class="tp-roof"></div>
    <div class="tp-sign">${esc(C.TEN_LINH_DUONG)}</div>
    <div class="tp-roof tp-roof2"></div>
    <div class="tp-hall">
      <div class="tp-altar"><div class="tp-altar-inner"><span>☸</span><b>Bàn Thờ Chư Hương Linh</b></div></div>
      <div class="tp-gians">${S.khus.map(k => {
        const pct = k.total ? Math.round(k.filled / k.total * 100) : 0;
        const lv = pct >= 85 ? 'hi' : pct >= 40 ? 'mid' : 'lo';
        const n10 = Math.round(pct / 10);
        let mini = '';
        for (let i = 0; i < 10; i++) mini += `<i class="${i < n10 ? 'on' : ''}"></i>`;
        return `<button class="gian" data-khu="${k.id}">
          <span class="gian-roof"></span>
          <span class="gian-body"><b>KHU ${esc(k.id)}</b>
            <span class="gauge ${lv}" style="--p:${pct}"><span class="gauge-in"><strong>${pct}%</strong><em>đã đầy</em></span></span>
            <span class="mini-shelf" title="${pct}% đầy">${mini}</span>
            <small>${fmt(k.filled)} / ${fmt(k.total)} linh vị<br>${fmt(k.os.size)} ô</small></span></button>`;
      }).join('')}</div>
    </div>
    <div class="tp-steps"></div><div class="tp-steps2"></div></div>`;
}
function markTempleHits(list) {
  const ks = new Set(list.map(r => r.k));
  document.querySelectorAll('.gian').forEach(g => g.classList.toggle('has-hit', ks.has(g.dataset.khu)));
}

function openKhu(id, opt = {}) {
  const k = S.khuMap[id]; if (!k) return;
  const already = S.curKhu === id && !$('#khuView').hidden;
  S.curKhu = id;
  if (!already) {
    $('#khuTitle').textContent = `KHU ${k.id} – Sổ Hương Linh ${k.id}`;
    $('#khuSub').textContent = `${fmt(k.filled)} linh vị / ${fmt(k.total)} vị trí · ${fmt(k.os.size)} ô`;
    let h = '';
    for (let o = 1; o <= k.maxO; o++) {
      const arr = k.os.get(o);
      if (!arr) { h += `<button class="oc none" disabled>${o}</button>`; continue; }
      const f = arr.filter(r => r.t).length, cap = arr.length;
      const isTN = k.thaiNhiOs && k.thaiNhiOs.has(o);
      const cls = isTN ? (f >= cap ? 'thai-nhi full' : 'thai-nhi') : (f === 0 ? 'empty' : f >= cap ? 'full' : 'part');
      h += `<button class="oc ${cls}" data-o="${o}" style="--p:${Math.round(f / cap * 100)}%">${o}<small>${f}/${cap}</small></button>`;
    }
    $('#oGrid').innerHTML = h;
    $('#goO').value = '';
    showLayer('khuView', closeKhu);
    $('.ov-body').scrollTop = 0;
  }
  document.querySelectorAll('.oc.target').forEach(e => e.classList.remove('target'));
  if (opt.o) {
    const cell = $(`.oc[data-o="${opt.o}"]`);
    if (cell) {
      cell.classList.add('target');
      cell.scrollIntoView({ block: 'center' });
      setTimeout(() => openO(opt.o, opt.s), already ? 0 : 450);
    } else toast(`Không có ô ${opt.o} trong khu ${id}`);
  }
}
function closeKhu() { $('#khuView').hidden = true; S.curKhu = null; }

function openO(o, target, khuOverride) {
  if (khuOverride) S.curKhu = String(khuOverride).toUpperCase();
  const k = S.khuMap[S.curKhu]; const arr = k && k.os.get(o); if (!arr) return;
  S.curO = o;
  document.querySelectorAll('.oc.sel').forEach(e => e.classList.remove('sel'));
  const cell = $(`.oc[data-o="${o}"]`); if (cell) cell.classList.add('sel');
  const f = arr.filter(r => r.t).length;
  const isTN = k.thaiNhiOs && k.thaiNhiOs.has(o);
  $('#oTitle').textContent = `Khu ${k.id} · Ô số ${o}${isTN ? ' 🪷' : ''}`;
  $('#oSub').textContent = `${isTN ? 'Ô Thai Nhi · ' : ''}${f}/${arr.length} linh vị · còn trống ${arr.length - f} vị trí`;
  $('#tablets').innerHTML = arr.map(r => r.t
    ? `<button class="tablet${r.s === target ? ' target' : ''}" data-rec="${posCode(r)}"><span class="tb-top">${r.s}</span><span class="tb-body"><b>${esc(r.t)}</b>${r.p ? `<i>${esc(r.p)}</i>` : ''}</span><span class="tb-base"></span></button>`
    : `<button class="tablet empty" data-empty="${r.s}"><span class="tb-top">${r.s}</span><span class="tb-body"><b>Trống</b></span><span class="tb-base"></span></button>`).join('');
  if ($('#oSheet').hidden) showLayer('oSheet', () => { $('#oSheet').hidden = true; S.curO = null; });
  const t = $('.tablet.target'); if (t) setTimeout(() => t.scrollIntoView({ block: 'center' }), 50);
  else $('#tablets').scrollTop = 0;
}

function openDetail(r, fromMap) {
  S.detailRec = r;
  const rows = [
    ['Họ và tên', esc(r.t)], ['Pháp danh', esc(r.p)], ['Tuổi', esc(show(r.tu))], ['Ngày mất (âm lịch)', esc(r.n)],
    ['Vị trí', `<span class="pos-badge">${esc(posText(r))}</span>`], ['Số cũ', esc(show(r.sc))], ['Hình', esc(show(r.h))],
    ['Liên lạc', contactHtml(r.l)]
  ].filter(x => x[1]);
  $('#detailBody').innerHTML = `<div class="d-name">${esc(r.t)}</div><table class="d-table">${rows.map(x => `<tr><td>${x[0]}</td><td>${x[1]}</td></tr>`).join('')}</table>`;
  $('#btnDetailMap').hidden = !!fromMap;
  $('#btnDetailEdit').hidden = !isAdmin();
  showLayer('detail', () => { $('#detail').hidden = true; });
}

/* ---------------- Lớp (overlay) + nút Back ---------------- */
const layers = [];
function showLayer(id, closeFn) {
  $('#' + id).hidden = false;
  layers.push({ id, closeFn });
  history.pushState({ layer: id, n: layers.length }, '');
}
window.addEventListener('popstate', e => {
  const target = (e.state && typeof e.state.n === 'number') ? e.state.n : 0;
  while (layers.length > target) {
    const l = layers.pop();
    if (l) l.closeFn();
  }
});
function closeTop() { if (layers.length) history.back(); }
function closeAll() { return new Promise(res => { if (!layers.length) return res(); const n = layers.length; window.addEventListener('popstate', function h() { if (!layers.length) { window.removeEventListener('popstate', h); res(); } }); history.go(-n); }); }

/* ---------------- Thông báo / thông tin ---------------- */
function renderInfo() {
  $('#notices').innerHTML = (C.THONG_BAO || []).map(n => `<div class="notice"><b>${esc(n.tieuDe)}</b> ${n.ngay ? `<span class="nd">· ${esc(n.ngay)}</span>` : ''}<div>${esc(n.noiDung)}</div></div>`).join('') || '<p class="muted">Chưa có thông báo.</p>';
  const e = S.entry; if (!e) return;
  const d = e.fileDate ? new Date(e.fileDate) : new Date(e.loadedAt);
  const tot = S.khus.reduce((a, k) => a + k.total, 0);
  $('#dataInfo').innerHTML = `<p class="muted">Nguồn: <b>${e.source === 'local' ? 'File nạp từ máy (' + esc(e.fileName) + ')' : 'File Excel chốt trên máy chủ'}</b><br>
    File cập nhật: <b>${isNaN(d) ? '-' : d.toLocaleString('vi-VN')}</b> · Đọc lúc: ${new Date(e.loadedAt).toLocaleString('vi-VN')}<br>
    Tổng cộng: <b>${fmt(S.named.length)}</b> linh vị / ${fmt(tot)} vị trí</p>
    <table class="info-table"><tr><th>Khu</th><th>Linh vị</th><th>Vị trí</th><th>Số ô</th></tr>
    ${S.khus.map(k => `<tr><td>Khu ${k.id}</td><td>${fmt(k.filled)}</td><td>${fmt(k.total)}</td><td>${fmt(k.os.size)}</td></tr>`).join('')}</table>`;
}

/* ---------------- Tiện ích ---------------- */
function setStatus(msg, err) { const s = $('#status'); s.textContent = msg || ''; s.classList.toggle('err', !!err); }
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function handleHash() {
  const m = decodeURIComponent(location.hash).match(/#vi=([A-Za-z])-(\d+)(?:-(\d+))?/);
  if (m && S.khuMap[m[1].toUpperCase()] && $('#khuView').hidden) {
    history.replaceState(null, '', location.pathname + location.search);
    const kId = m[1].toUpperCase(), oNum = +m[2], sNum = m[3] ? +m[3] : null;
    const arr = S.khuMap[kId].os.get(oNum) || [];
    const rec = sNum ? arr.find(r => r.s === sNum) : null;
    goToLocationSmart(kId, { o: oNum, s: sNum, rec });
  }
}

/* Cầu nối chuẩn cho module Linh Đường 3D & Chú Tiểu 3D */
window.SLV_API = {
  getState: () => ({ entry: S.entry, khus: S.khus, khuMap: S.khuMap, named: S.named, ready: !!S.entry, config: C }),
  searchQuery: (qRaw, fRaw, { updateDom = false } = {}) => {
    const res = queryRecords(qRaw || '', fRaw || '');
    if (updateDom && res.ready) {
      if ($('#q')) $('#q').value = qRaw || '';
      if ($('#f')) $('#f').value = fRaw || '';
      S.tokens = res.tokens || [];
      renderResults(res.list, qRaw || fRaw || '');
      markTempleHits(res.list);
      setStatus('');
    }
    return res;
  },
  openO: (khuId, oNum, targetStt) => openO(Number(oNum), targetStt ? Number(targetStt) : null, khuId),
  openDetail: (rec, fromMap) => openDetail(rec, fromMap),
  openKhu2D: (khuId, opt) => openKhu(khuId, opt),
  findRec,
  toast
};

function applyUiConfig() {
  if ($('#appTitle')) $('#appTitle').textContent = C.TIEU_DE || 'SỔ LINH VỊ';
  if ($('#appSub')) $('#appSub').textContent = C.PHU_DE || '';
  if ($('#tabTraCuuBtn')) $('#tabTraCuuBtn').textContent = C.TEN_TAB_TRA_CUU || 'Tra cứu & Linh Đường';
  if ($('#tabThongBaoBtn')) $('#tabThongBaoBtn').textContent = C.TEN_TAB_THONG_BAO || 'Thông báo';
  if ($('#templeTitle')) $('#templeTitle').textContent = C.TEN_LINH_DUONG || 'LINH ĐƯỜNG';
  if ($('#monkPanelTitle')) $('#monkPanelTitle').textContent = '🙏 ' + (C.TEN_CHU_TIEU || 'Chú Tiểu Dẫn Đường');
  document.title = (C.TIEU_DE || 'SỔ LINH VỊ') + ' - ' + (C.TEN_TAB_TRA_CUU || 'Tra Cứu & Linh Đường');
  fillSettingsForm();
  window.dispatchEvent(new CustomEvent('slv:config', { detail: { config: C } }));
}

function fillSettingsForm() {
  if (!$('#settingsForm')) return;
  $('#cfgTieuDe').value = C.TIEU_DE || '';
  $('#cfgPhuDe').value = C.PHU_DE || '';
  $('#cfgTabTraCuu').value = C.TEN_TAB_TRA_CUU || '';
  $('#cfgTabThongBao').value = C.TEN_TAB_THONG_BAO || '';
  $('#cfgTenLinhDuong').value = C.TEN_LINH_DUONG || '';
  $('#cfgTenChuTieu').value = C.TEN_CHU_TIEU || '';
  $('#cfgSoTangKe').value = C.SO_TANG_KE || 15;
  $('#cfgHien2D').checked = Boolean(C.HIEN_NUT_2D);
  $('#cfgAnSdt').checked = Boolean(C.AN_BOT_SDT);
}

/* ---------------- Sự kiện ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  applyUiConfig();
  renderInfo();

  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
    window.dispatchEvent(new CustomEvent('slv:tab', { detail: { tab: b.dataset.tab } }));
  }));
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); document.activeElement.blur(); doSearch(); });

  document.addEventListener('click', async e => {
    const t = e.target.closest('button,[data-close]'); if (!t) return;
    if (t.matches('[data-close]')) { closeTop(); return; }
    if (t.id === 'btnMore') { moreResults(); return; }
    if (t.dataset.goto) {
      const rec = findRec(t.dataset.goto);
      const [k, o, s] = t.dataset.goto.split('-');
      goToLocationSmart(k, { o: +o, s: +s, rec });
      return;
    }
    if (t.dataset.khu) { openKhu(t.dataset.khu); return; }
    if (t.dataset.o) { openO(+t.dataset.o); return; }
    if (t.dataset.rec) { const r = findRec(t.dataset.rec); if (r) openDetail(r, true); return; }
    if (t.dataset.empty) {
      if (isAdmin() && S.curKhu && S.curO) openEditModal('add', { k: S.curKhu, o: S.curO, s: +t.dataset.empty, t: '', tu: '', n: '', p: '', sc: '', h: '' });
      else toast('Vị trí ' + t.dataset.empty + ' còn trống');
      return;
    }
    if (t.dataset.cancelQ) { cancelQueueItem(t.dataset.cancelQ); return; }
  });
  $('#oSheet').addEventListener('click', e => { if (e.target.id === 'oSheet') closeTop(); });
  $('#detail').addEventListener('click', e => { if (e.target.id === 'detail') closeTop(); });
  $('#adminLoginModal').addEventListener('click', e => { if (e.target.id === 'adminLoginModal') closeTop(); });
  $('#editModal').addEventListener('click', e => { if (e.target.id === 'editModal') closeTop(); });
  $('#installGuideModal').addEventListener('click', e => { if (e.target.id === 'installGuideModal') closeTop(); });
  $('#btnDetailMap').addEventListener('click', async () => { const r = S.detailRec; await closeAll(); goToLocationSmart(r.k, { o: r.o, s: r.s, rec: r }); });
  $('#btnDetailEdit').addEventListener('click', () => { if (isAdmin() && S.detailRec) openEditModal('edit', S.detailRec); });
  $('#adminBar').addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'thong-bao'));
    document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('active', p.id === 'tab-thong-bao'));
    $('#adminCard').scrollIntoView({ behavior: 'smooth' });
  });
  // Chạm/click 3 lần liên tiếp vào tiêu đề to SỔ LINH VỊ để mở bảng đăng nhập Quản trị
  let titleTaps = 0, titleTapTimer = null;
  $('#appTitle').addEventListener('click', () => {
    titleTaps++;
    clearTimeout(titleTapTimer);
    if (titleTaps >= 3) {
      titleTaps = 0;
      if (isAdmin()) {
        document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'thong-bao'));
        document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('active', p.id === 'tab-thong-bao'));
        $('#adminCard').scrollIntoView({ behavior: 'smooth' });
      } else {
        openAdminLogin();
      }
      return;
    }
    titleTapTimer = setTimeout(() => { titleTaps = 0; }, 1500);
  });
  $('#adminLoginForm').addEventListener('submit', handleAdminLogin);
  $('#btnAdminLogout').addEventListener('click', adminLogout);
  $('#btnRefreshQueue').addEventListener('click', () => loadAdminQueue(true));
  if ($('#settingsForm')) $('#settingsForm').addEventListener('submit', handleSaveSettings);
  if ($('#btnResetSettings')) $('#btnResetSettings').addEventListener('click', handleResetSettings);
  $('#editForm').addEventListener('submit', handleEditSubmit);
  $('#btnProposeDelete').addEventListener('click', handleProposeDelete);
  $('#btnShare').addEventListener('click', async () => {
    const r = S.detailRec; const url = location.origin + location.pathname + '#vi=' + posCode(r);
    const text = `${r.t}${r.p ? ' (PD: ' + r.p + ')' : ''} – ${posText(r)}`;
    try { if (navigator.share) await navigator.share({ title: C.TIEU_DE, text, url }); else { await navigator.clipboard.writeText(text + '\n' + url); toast('Đã chép thông tin'); } } catch (e) { }
  });
  const goO = () => { const o = +$('#goO').value; if (o) openKhu(S.curKhu, { o }); };
  $('#btnGoO').addEventListener('click', goO);
  $('#goO').addEventListener('keydown', e => { if (e.key === 'Enter') goO(); });
  $('#btnReload').addEventListener('click', () => { toast('Đang kiểm tra cập nhật…'); loadData(true); });
  $('#fileInput').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadLocalFile(f); e.target.value = ''; });
  window.addEventListener('hashchange', handleHash);

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isInApp = /Zalo|FBAN|FBAV|Messenger|Line\/|Instagram/i.test(ua);
  const banner = $('#installBanner'), btnB = $('#btnBannerInstall'), txtB = $('#instBarText');

  function showInstallGuide() {
    let html = '';
    if (isInApp) {
      html = '<p><b>⚠️ Bạn đang mở trong ứng dụng Zalo / Facebook</b> nên chưa cài được app trực tiếp.</p>'
        + '<p><b>Cách làm:</b><br>1. Bấm dấu <b>⋯</b> (hoặc <b>⋮</b>) ở góc trên bên phải màn hình.<br>'
        + '2. Chọn <b>Mở bằng trình duyệt</b> (Chrome trên Android / Safari trên iPhone).<br>'
        + '3. Sau khi mở bằng trình duyệt, bấm lại nút <b>Cài app</b>.</p>';
    } else if (isIOS) {
      html = '<p><b>Cách cài trên iPhone / iPad (Safari):</b><br>'
        + '1. Nếu đang mở bằng Chrome/Zalo, hãy mở đường link này bằng trình duyệt <b>Safari</b>.<br>'
        + '2. Bấm nút <b>Chia sẻ (⬆)</b> ở thanh dưới cùng màn hình.<br>'
        + '3. Kéo xuống chọn <b>Thêm vào MH chính</b> → bấm <b>Thêm</b>.</p>';
    } else {
      html = '<p><b>Cách cài trên Android (Chrome / Edge / Samsung):</b><br>'
        + '1. Bấm nút menu <b>⋮</b> ở góc trên bên phải trình duyệt.<br>'
        + '2. Chọn <b>Cài đặt ứng dụng</b> (hoặc <b>Thêm vào màn hình chính</b> → <b>Cài đặt</b>).<br>'
        + '3. Biểu tượng <b>Sổ Linh Vị</b> sẽ xuất hiện ngoài màn hình chính và dùng được cả khi mất mạng.</p>';
    }
    $('#installGuideBody').innerHTML = html;
    showLayer('installGuideModal', () => { $('#installGuideModal').hidden = true; });
  }

  if (isStandalone) {
    banner.hidden = true;
    $('#installBox').innerHTML = '<p class="muted"><b>✅ Ứng dụng đã được cài đặt trên thiết bị này.</b> Bạn có thể tra cứu nhanh kể cả khi mất mạng.</p>';
  } else {
    let deferred = null;
    const dismissed = sessionStorage.getItem('slv_hide_inst') === '1';
    if (!dismissed) {
      if (isInApp) {
        txtB.innerHTML = '⚠️ Đang mở trong Zalo/Facebook – bấm <b>⋯ → Mở bằng trình duyệt</b> để cài app';
        btnB.textContent = 'Xem cách mở';
        banner.hidden = false;
      } else if (isIOS) {
        txtB.innerHTML = '📲 Cài <b>Sổ Linh Vị</b> lên màn hình chính iPhone (dùng được khi mất mạng)';
        btnB.textContent = 'Cách cài';
        banner.hidden = false;
      } else {
        txtB.innerHTML = '📲 Cài <b>Sổ Linh Vị</b> thành ứng dụng trên điện thoại';
        btnB.textContent = 'Cài app';
        banner.hidden = false;
      }
    }
    $('#btnBannerClose').addEventListener('click', () => { banner.hidden = true; sessionStorage.setItem('slv_hide_inst', '1'); });
    async function triggerInstall() {
      if (deferred) {
        deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice && choice.outcome === 'accepted') banner.hidden = true;
        deferred = null;
        $('#btnInstall').hidden = true;
      } else {
        showInstallGuide();
      }
    }
    btnB.addEventListener('click', triggerInstall);
    $('#btnInstall').addEventListener('click', triggerInstall);
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferred = e;
      $('#btnInstall').hidden = false;
      btnB.textContent = 'Cài đặt ngay';
      if (sessionStorage.getItem('slv_hide_inst') !== '1') banner.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      banner.hidden = true;
      $('#installBox').innerHTML = '<p class="muted"><b>✅ Đã cài đặt ứng dụng thành công!</b> Mở biểu tượng <i>Sổ Linh Vị</i> ngoài màn hình chính để dùng như app.</p>';
    });
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;
    let swReg = null;
    const safeReloadOnce = tag => {
      if (swReloading) return;
      const key = 'slv_reloaded_' + tag;
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
      swReloading = true;
      location.reload();
    };
    const activateWaiting = reg => {
      if (reg && reg.waiting) {
        try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) { }
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      safeReloadOnce('sw');
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      swReg = reg;
      activateWaiting(reg);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            activateWaiting(reg);
          }
        });
      });
      reg.update().catch(() => { });
    }).catch(() => { });

    // Kiểm tra version.json mỗi khi mở app hoặc quay lại app trên điện thoại (Android & iPhone PWA)
    let lastVerCheck = 0;
    const checkAppVersion = async () => {
      if (Date.now() - lastVerCheck < 30e3) return;
      lastVerCheck = Date.now();
      if (swReg) swReg.update().catch(() => { });
      try {
        const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return;
        const info = await res.json();
        const serverVer = info && info.ver ? String(info.ver) : '';
        if (!serverVer) return;
        const localVer = localStorage.getItem('slv_app_ver') || '';
        if (!localVer) {
          localStorage.setItem('slv_app_ver', serverVer);
          return;
        }
        if (localVer !== serverVer) {
          localStorage.setItem('slv_app_ver', serverVer);
          if ('caches' in window) {
            const ks = await caches.keys();
            await Promise.all(
              ks.filter(k => k !== 'solinhvi-data' && k !== 'solinhvi-static-v1').map(k => caches.delete(k))
            );
          }
          if (swReg) await swReg.update().catch(() => { });
          safeReloadOnce('ver_' + serverVer);
        }
      } catch (e) { }
    };
    checkAppVersion();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAppVersion(); });
    window.addEventListener('pageshow', e => { if (e.persisted) checkAppVersion(); });
    window.addEventListener('focus', () => { checkAppVersion(); });
  }
  initAdmin();
  loadData(false);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.entry && Date.now() - (S.lastCheck || 0) > 5 * 60e3) { S.lastCheck = Date.now(); loadData(false); } });
  S.lastCheck = Date.now();
});

/* ---------------- Quản trị & Hàng đợi duyệt (GitHub) ---------------- */
const ADMIN_KEY = 'solinhvi_admin_v1';
let ADM = null, ADM_QUEUE = [], EDIT_CTX = null;

function isAdmin() { return !!(ADM && ADM.user && ADM.repo && ADM.token); }
function detectGhFromUrl() {
  const cfg = C.GITHUB || {};
  let user = cfg.User || '', repo = cfg.Repo || '', branch = cfg.Branch || 'main';
  const hm = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (hm) {
    if (!user) user = hm[1];
    const seg = location.pathname.split('/').filter(Boolean)[0];
    if (!repo && seg) repo = seg;
  }
  return { user, repo, branch };
}
function ghHeaders(tok) {
  return {
    Authorization: 'Bearer ' + tok,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}
function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function b64ToBytes(b64) {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function b64ToUtf8(b64) { return new TextDecoder().decode(b64ToBytes(b64)); }

async function unlockAdminVault(password) {
  const res = await fetch('admin-vault.json?t=' + Date.now(), { cache: 'no-store' });
  if (res.status === 404) throw new Error('Chưa đặt mật khẩu Quản trị. Hãy mở app máy tính (Ctrl+Shift+S) → Tab Cấu hình GitHub → Đặt mật khẩu Admin.');
  if (!res.ok) throw new Error('Không tải được khóa bảo mật (HTTP ' + res.status + ').');
  const v = await res.json();
  if (!window.crypto || !window.crypto.subtle) throw new Error('Trình duyệt cần mở qua HTTPS để giải mã mật khẩu.');
  const salt = b64ToBytes(v.salt), iv = b64ToBytes(v.iv), ct = b64ToBytes(v.ct), mac = b64ToBytes(v.mac);
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: v.iter || 120000, hash: 'SHA-256' }, baseKey, 512);
  const dk = new Uint8Array(bits);
  const encKey = await crypto.subtle.importKey('raw', dk.slice(0, 32), { name: 'AES-CBC' }, false, ['decrypt']);
  const macKey = await crypto.subtle.importKey('raw', dk.slice(32, 64), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const macInput = new Uint8Array(iv.length + ct.length);
  macInput.set(iv, 0); macInput.set(ct, iv.length);
  const okMac = await crypto.subtle.verify('HMAC', macKey, mac, macInput);
  if (!okMac) throw new Error('Sai mật khẩu quản trị!');
  const pt = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, encKey, ct);
  return JSON.parse(new TextDecoder().decode(pt));
}

function initAdmin() {
  try { const raw = localStorage.getItem(ADMIN_KEY); if (raw) ADM = JSON.parse(raw); } catch (e) { ADM = null; }
  syncAdminUi();
  if (isAdmin()) loadAdminQueue(false);
}
function syncAdminUi() {
  const on = isAdmin();
  document.body.classList.toggle('is-admin', on);
  $('#dataCard').hidden = !on;
  $('#adminCard').hidden = !on;
  $('#adminBar').hidden = !on;
  if (on) {
    const label = ADM.name ? `${ADM.name} (${ADM.user}/${ADM.repo})` : `${ADM.user}/${ADM.repo}`;
    $('#adminStatus').innerHTML = `Đang đăng nhập Quản trị: <b>${esc(label)}</b>.<br>Chạm vào một linh vị để <b>Sửa/Xóa</b>, hoặc chạm vào <b>vị trí trống</b> trên sơ đồ để <b>Thêm mới</b>.`;
    $('#adminBar').textContent = `🔐 Quản trị · Hàng đợi: ${ADM_QUEUE.length}`;
    fillSettingsForm();
  }
}

function buildConfigJsSource(cfgObj) {
  return '/* ====== CẤU HÌNH ỨNG DỤNG – cập nhật tự động từ mục Cài đặt Quản trị ====== */\n'
    + 'window.APP_CONFIG = ' + JSON.stringify(cfgObj, null, 2) + ';\n';
}

async function ghUpsertFile(path, contentStr, message) {
  const apiBase = `https://api.github.com/repos/${encodeURIComponent(ADM.user)}/${encodeURIComponent(ADM.repo)}/contents/${path}`;
  let sha = undefined;
  const rGet = await fetch(`${apiBase}?ref=${encodeURIComponent(ADM.branch || 'main')}&t=${Date.now()}`, {
    headers: ghHeaders(ADM.token),
    cache: 'no-store'
  });
  if (rGet.ok) {
    const d = await rGet.json();
    sha = d && d.sha;
  }
  const body = { message, content: utf8ToB64(contentStr), branch: ADM.branch || 'main' };
  if (sha) body.sha = sha;
  const rPut = await fetch(apiBase, {
    method: 'PUT',
    headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(ADM.token)),
    body: JSON.stringify(body)
  });
  if (!rPut.ok) {
    const t = await rPut.text().catch(() => '');
    throw new Error(`HTTP ${rPut.status}: ${t.slice(0, 80)}`);
  }
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const next = {
    TIEU_DE: ($('#cfgTieuDe').value || '').trim() || 'SỔ LINH VỊ',
    PHU_DE: ($('#cfgPhuDe').value || '').trim(),
    TEN_TAB_TRA_CUU: ($('#cfgTabTraCuu').value || '').trim() || 'Tra cứu & Linh Đường',
    TEN_TAB_THONG_BAO: ($('#cfgTabThongBao').value || '').trim() || 'Thông báo',
    TEN_LINH_DUONG: ($('#cfgTenLinhDuong').value || '').trim() || 'LINH ĐƯỜNG',
    TEN_CHU_TIEU: ($('#cfgTenChuTieu').value || '').trim() || 'Chú Tiểu Dẫn Đường',
    SO_TANG_KE: Math.max(8, Math.min(20, parseInt($('#cfgSoTangKe').value, 10) || 15)),
    HIEN_NUT_2D: Boolean($('#cfgHien2D').checked),
    AN_BOT_SDT: Boolean($('#cfgAnSdt').checked),
    SETTINGS_UPDATED_AT: Date.now()
  };
  Object.assign(C, next);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch (err) { }
  applyUiConfig();
  if (S.entry) renderTemple();

  if (!isAdmin()) {
    toast('✅ Đã áp dụng cài đặt trên thiết bị này');
    return;
  }

  const btn = $('#btnSaveSettings');
  btn.disabled = true;
  btn.textContent = 'Đang lưu lên GitHub…';
  try {
    const fullCfg = Object.assign({}, DEFAULT_CFG, C);
    await ghUpsertFile('config.js', buildConfigJsSource(fullCfg), 'Cap nhat cai dat giao dien (config.js)');
    const verStamp = 'cfg-' + Date.now();
    try {
      await ghUpsertFile('version.json', JSON.stringify({ ver: verStamp }, null, 2) + '\n', 'Cap nhat version.json sau khi doi cai dat');
      localStorage.setItem('slv_app_ver', verStamp);
    } catch (e2) { }
    toast('✅ Đã lưu cài đặt lên Web & Mobile (sẽ tự cập nhật sau ~1 phút)');
  } catch (err) {
    toast('⚠️ Đã lưu trên máy này, nhưng chưa đẩy được lên GitHub: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Lưu cài đặt lên Web & Mobile';
  }
}

function handleResetSettings() {
  if (!confirm('Khôi phục cài đặt giao diện về mặc định theo file config.js?')) return;
  try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { }
  Object.assign(C, DEFAULT_CFG);
  applyUiConfig();
  if (S.entry) renderTemple();
  toast('Đã khôi phục cài đặt mặc định');
}
function openAdminLogin() {
  const det = detectGhFromUrl();
  $('#admPass').value = '';
  $('#admUser').value = (ADM && ADM.user) || det.user;
  $('#admRepo').value = (ADM && ADM.repo) || det.repo;
  $('#admToken').value = '';
  $('#admName').value = (ADM && ADM.name) || '';
  $('#admManualBox').open = false;
  showLayer('adminLoginModal', () => { $('#adminLoginModal').hidden = true; });
  setTimeout(() => $('#admPass').focus(), 80);
}
async function handleAdminLogin(e) {
  e.preventDefault();
  const pass = $('#admPass').value.trim();
  const name = $('#admName').value.trim();
  let user = $('#admUser').value.trim(), repo = $('#admRepo').value.trim(), token = $('#admToken').value.trim();
  let branch = detectGhFromUrl().branch || 'main';
  const btn = $('#btnDoAdminLogin');
  btn.disabled = true; btn.textContent = 'Đang xác thực…';
  try {
    if (pass) {
      const cfg = await unlockAdminVault(pass);
      user = cfg.user; repo = cfg.repo; branch = cfg.branch || branch; token = cfg.token;
    } else if (!user || !repo || !token) {
      throw new Error('Vui lòng nhập mật khẩu quản trị.');
    }
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(user)}/${encodeURIComponent(repo)}`, { headers: ghHeaders(token) });
    if (res.status === 401) throw new Error('Token GitHub không hợp lệ hoặc đã hết hạn.');
    if (res.status === 404) throw new Error('Không tìm thấy Repo hoặc Token chưa được cấp quyền.');
    if (!res.ok) throw new Error('Lỗi xác thực GitHub (HTTP ' + res.status + ').');
    const info = await res.json();
    if (info.permissions && info.permissions.push === false) throw new Error('Token thiếu quyền Contents: Read and write.');
    ADM = { user, repo, branch: info.default_branch || branch, token, name };
    localStorage.setItem(ADMIN_KEY, JSON.stringify(ADM));
    closeTop();
    syncAdminUi();
    toast('Đăng nhập Quản trị thành công');
    loadAdminQueue(false);
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Đăng nhập';
  }
}
function adminLogout() {
  ADM = null; ADM_QUEUE = [];
  localStorage.removeItem(ADMIN_KEY);
  $('#adminQueueList').innerHTML = '';
  syncAdminUi();
  toast('Đã đăng xuất chế độ Quản trị');
}

function openEditModal(mode, rec) {
  EDIT_CTX = { mode, rec };
  $('#editTitle').textContent = mode === 'add' ? '➕ Thêm linh vị mới' : '✏️ Sửa thông tin linh vị';
  $('#editPosInfo').innerHTML = `Vị trí: <b>${esc(posText(rec))}</b> (${esc(posCode(rec))})`;
  $('#edTen').value = rec.t || '';
  $('#edPd').value = rec.p || '';
  $('#edTuoi').value = rec.tu || '';
  $('#edNgay').value = rec.n || '';
  $('#edSocu').value = rec.sc || '';
  $('#edHinh').value = rec.h || '';
  $('#edNote').value = '';
  $('#btnProposeDelete').hidden = (mode === 'add');
  showLayer('editModal', () => { $('#editModal').hidden = true; EDIT_CTX = null; });
}

async function submitQueuePayload(payload) {
  const path = `queue/pending/${payload.id}.json`;
  const api = `https://api.github.com/repos/${encodeURIComponent(ADM.user)}/${encodeURIComponent(ADM.repo)}/contents/${path}`;
  const body = {
    message: `Hang doi [${payload.action}] ${payload.khu}-${payload.o}-${payload.stt}`,
    content: utf8ToB64(JSON.stringify(payload, null, 2)),
    branch: ADM.branch || 'main'
  };
  const res = await fetch(api, {
    method: 'PUT',
    headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(ADM.token)),
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Không gửi được lên GitHub (HTTP ${res.status})${res.status === 403 ? ' – kiểm tra quyền Contents: Read and write' : ''}. ${t.slice(0, 80)}`);
  }
}

function makeQueueId(r) {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rnd = Math.random().toString(36).slice(2, 6);
  return `${ts}_${r.k}-${r.o}-${r.s}_${rnd}`;
}

async function handleEditSubmit(e) {
  e.preventDefault();
  if (!isAdmin() || !EDIT_CTX) return;
  const r = EDIT_CTX.rec;
  const ten = $('#edTen').value.trim();
  if (!ten) { toast('Vui lòng nhập họ và tên'); return; }
  const btn = $('#btnSubmitEdit');
  btn.disabled = true; btn.textContent = 'Đang gửi vào hàng đợi…';
  try {
    const payload = {
      id: makeQueueId(r),
      time: new Date().toISOString(),
      by: ADM.name || ADM.user,
      action: EDIT_CTX.mode,
      khu: r.k, o: r.o, stt: r.s, row: r.row || 0,
      old: { t: r.t || '', p: r.p || '', tu: r.tu || '', n: r.n || '', sc: r.sc || '', h: r.h || '' },
      new: {
        t: ten, p: $('#edPd').value.trim(), tu: $('#edTuoi').value.trim(),
        n: $('#edNgay').value.trim(), sc: $('#edSocu').value.trim(), h: $('#edHinh').value.trim()
      },
      note: $('#edNote').value.trim()
    };
    await submitQueuePayload(payload);
    closeTop();
    toast('✅ Đã gửi vào hàng đợi duyệt trên máy tính!');
    loadAdminQueue(false);
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '📤 Gửi vào hàng đợi duyệt';
  }
}

async function handleProposeDelete() {
  if (!isAdmin() || !EDIT_CTX || EDIT_CTX.mode === 'add') return;
  const r = EDIT_CTX.rec;
  if (!confirm(`Đề xuất xóa linh vị "${r.t}" tại ${posText(r)} để trả về vị trí trống?\n(Yêu cầu sẽ chờ duyệt trên máy tính trước khi xóa khỏi Excel)`)) return;
  const btn = $('#btnProposeDelete');
  btn.disabled = true;
  try {
    const payload = {
      id: makeQueueId(r),
      time: new Date().toISOString(),
      by: ADM.name || ADM.user,
      action: 'delete',
      khu: r.k, o: r.o, stt: r.s, row: r.row || 0,
      old: { t: r.t || '', p: r.p || '', tu: r.tu || '', n: r.n || '', sc: r.sc || '', h: r.h || '' },
      new: { t: '', p: '', tu: '', n: '', sc: '', h: '' },
      note: $('#edNote').value.trim() || 'Đề xuất xóa trả vị trí trống'
    };
    await submitQueuePayload(payload);
    closeTop();
    toast('✅ Đã gửi yêu cầu xóa vào hàng đợi duyệt!');
    loadAdminQueue(false);
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function loadAdminQueue(showToast) {
  if (!isAdmin()) return;
  const box = $('#adminQueueList');
  if (showToast) toast('Đang tải hàng đợi từ GitHub…');
  try {
    const api = `https://api.github.com/repos/${encodeURIComponent(ADM.user)}/${encodeURIComponent(ADM.repo)}/contents/queue/pending?ref=${encodeURIComponent(ADM.branch || 'main')}&t=${Date.now()}`;
    const res = await fetch(api, { headers: ghHeaders(ADM.token), cache: 'no-store' });
    if (res.status === 404) { ADM_QUEUE = []; renderAdminQueue(); return; }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json();
    const files = Array.isArray(list) ? list.filter(x => x.type === 'file' && x.name.endsWith('.json')) : [];
    const items = [];
    for (const f of files) {
      const r2 = await fetch(f.url, { headers: ghHeaders(ADM.token), cache: 'no-store' });
      if (!r2.ok) continue;
      const d = await r2.json();
      try {
        const obj = JSON.parse(b64ToUtf8(d.content));
        obj._sha = d.sha; obj._path = f.path;
        items.push(obj);
      } catch (e) { }
    }
    items.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
    ADM_QUEUE = items;
    renderAdminQueue();
    if (showToast) toast(`Có ${items.length} yêu cầu đang chờ duyệt`);
  } catch (err) {
    box.innerHTML = `<p class="muted">Không tải được hàng đợi: ${esc(err.message)}</p>`;
  }
}

function renderAdminQueue() {
  syncAdminUi();
  const box = $('#adminQueueList');
  if (!ADM_QUEUE.length) { box.innerHTML = '<p class="muted">Hiện không có yêu cầu nào đang chờ duyệt trên máy tính.</p>'; return; }
  const tagTxt = a => a === 'add' ? 'THÊM MỚI' : a === 'delete' ? 'XÓA' : 'SỬA';
  const cls = a => a === 'add' ? 'add' : a === 'delete' ? 'del' : '';
  box.innerHTML = ADM_QUEUE.map(q => {
    const d = q.time ? new Date(q.time).toLocaleString('vi-VN') : '';
    const title = q.action === 'delete' ? `${q.old && q.old.t || '(trống)'} → [Trống]` : (q.action === 'add' ? q.new.t : `${q.old && q.old.t || ''} → ${q.new.t}`);
    return `<div class="q-item ${cls(q.action)}">
      <div class="q-head">
        <span><span class="q-tag">${tagTxt(q.action)}</span> <b>${esc(q.khu)}-${esc(q.o)}-${esc(q.stt)}</b></span>
        <button class="q-cancel" data-cancel-q="${esc(q.id)}">↩ Hủy</button>
      </div>
      <div><b>${esc(title)}</b></div>
      ${q.note ? `<div class="muted">Ghi chú: ${esc(q.note)}</div>` : ''}
      <div class="muted">${esc(d)}${q.by ? ' · ' + esc(q.by) : ''}</div>
    </div>`;
  }).join('');
}

async function cancelQueueItem(id) {
  const q = ADM_QUEUE.find(x => x.id === id);
  if (!q || !confirm('Hủy yêu cầu này khỏi hàng đợi?')) return;
  try {
    const api = `https://api.github.com/repos/${encodeURIComponent(ADM.user)}/${encodeURIComponent(ADM.repo)}/contents/${q._path}`;
    const res = await fetch(api, {
      method: 'DELETE',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(ADM.token)),
      body: JSON.stringify({ message: 'Huy yeu cau ' + id, sha: q._sha, branch: ADM.branch || 'main' })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    toast('Đã hủy yêu cầu');
    loadAdminQueue(false);
  } catch (err) {
    toast('⚠️ Không hủy được: ' + err.message);
  }
}

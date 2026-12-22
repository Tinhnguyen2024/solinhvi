/* Bộ đọc file Excel Sổ Hương Linh – dùng chung cho Worker và luồng chính. Cần XLSX (SheetJS). */
var PARSER_VER = 3;
function lvNorm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
function lvFillMerges(ws) {
  (ws['!merges'] || []).forEach(function (m) {
    if (m.s.c !== m.e.c) return;                    // chỉ điền ô gộp theo chiều dọc
    var top = ws[XLSX.utils.encode_cell(m.s)];
    if (!top) return;
    for (var r = m.s.r + 1; r <= m.e.r; r++) {
      var a = XLSX.utils.encode_cell({ r: r, c: m.s.c });
      if (!ws[a]) ws[a] = { t: top.t, v: top.v, w: top.w };
    }
  });
}
function lvParseWorkbook(buf) {
  var wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellStyles: false, cellHTML: false, cellFormula: false });
  var khus = [], recs = [];
  wb.SheetNames.forEach(function (name) {
    var nn = lvNorm(name).replace(/\s+/g, ' ').trim();
    var m = nn.match(/huong linh\s*([a-z0-9]+)$/);
    if (!m) return;
    var id = m[1].toUpperCase();
    var ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) return;
    lvFillMerges(ws);
    var range = XLSX.utils.decode_range(ws['!ref']);
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
    var hi = -1, col = {};
    for (var r = 0; r < Math.min(rows.length, 15) && hi < 0; r++) {
      var row = rows[r] || [];
      for (var c = 0; c < row.length; c++) {
        if (lvNorm(row[c]).replace(/[^a-z]/g, '').indexOf('hovaten') >= 0) { hi = r; break; }
      }
      if (hi >= 0) {
        row.forEach(function (v, c) {
          var h = lvNorm(v).replace(/[^a-z]/g, '');
          if (!h) return;
          if (h === 'stt') col.stt = c;
          else if (h.indexOf('hovaten') >= 0) col.ten = c;
          else if (h === 'tuoi') col.tuoi = c;
          else if (h.indexOf('ngaymat') >= 0) col.ngay = c;
          else if (h.indexOf('phapdanh') >= 0) col.pd = c;
          else if (h.indexOf('somoi') >= 0) col.o = c;
          else if (h.indexOf('socu') >= 0) col.socu = c;
          else if (h.indexOf('hinh') >= 0) col.hinh = c;
          else if (h.indexOf('lienlac') >= 0 || h.indexOf('dt') === 0) col.lh = c;
        });
      }
    }
    if (hi < 0 || col.o == null) return;
    khus.push({ id: id, sheet: name });
    var lastO = null, autoS = {};
    for (var i = hi + 1; i < rows.length; i++) {
      var rw = rows[i] || [];
      var g = function (c) { return c == null ? '' : String(rw[c] == null ? '' : rw[c]).replace(/\s+/g, ' ').trim(); };
      var sttRaw = g(col.stt), oRaw = g(col.o), ten = g(col.ten);
      if (!sttRaw && !oRaw && !ten) continue;
      if (lvNorm(ten).indexOf('ho va ten') >= 0) continue;
      var o = parseInt(oRaw, 10);
      if (isNaN(o)) o = lastO; else lastO = o;
      if (o == null) continue;
      var s = parseInt(sttRaw, 10);
      if (isNaN(s)) s = (autoS[o] || 0) + 1;
      autoS[o] = Math.max(autoS[o] || 0, s);
      recs.push([id, o, s, ten.normalize('NFC'), g(col.tuoi), g(col.ngay), g(col.pd).normalize('NFC'),
        g(col.socu), g(col.hinh), g(col.lh), i + range.s.r + 1]);
    }
  });
  khus.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  return { khus: khus, recs: recs, parsedAt: Date.now(), ver: PARSER_VER };
}

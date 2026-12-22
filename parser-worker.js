importScripts('lib/xlsx.full.min.js', 'parser.js');
self.onmessage = function (e) {
  try { self.postMessage({ ok: true, result: lvParseWorkbook(e.data) }); }
  catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
};

/* Приложение «Ядро»: страница лежит внутри приложения, а не открывается с сайта.
   Библиотеки сайта (vendor/…: Excel, PDF, QR, распознавание фото, стекло) тоже внутри: их отдаёт
   приложение (SiteBundle.swift, канал yadroAsset), здесь они превращаются в blob: и подключаются как обычно.
   Если приложение файл не отдало, остаётся прежний путь — сайт. */
(function () {
  var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.yadroAsset;
  window.yadroAppLocal = true;
  var BASE = location.origin, got = {}, url = {};
  function rel(u) {
    var x; try { x = new URL(u, location.href); } catch (e) { return ""; }
    if (x.origin !== BASE) return "";
    var m = /^(?:\/app)?\/(vendor\/[\w.\-\/]+)$/.exec(x.pathname);
    return m && m[1].indexOf("..") < 0 ? m[1] : "";
  }
  function load(p) {
    if (!h) return Promise.reject(new Error("нет приложения"));
    return got[p] || (got[p] = h.postMessage(p).then(function (b64) {
      var s = atob(b64), n = s.length, a = new Uint8Array(n);
      for (var i = 0; i < n; i++) a[i] = s.charCodeAt(i);
      return (url[p] = URL.createObjectURL(new Blob([a], { type: /\.js$/.test(p) ? "text/javascript" : "application/octet-stream" })));
    }).catch(function (e) { delete got[p]; throw e; }));
  }
  /* что понадобится воркеру библиотеки: он сам обратиться к приложению не может, поэтому готовим заранее */
  function simd() {
    try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); }
    catch (e) { return false; }
  }
  function extra(p) {
    if (p === "vendor/pdf.min.js") return ["vendor/pdf.worker.min.js"];
    if (p === "vendor/tesseract.min.js") return ["vendor/tesseract-worker.min.js",
      "vendor/tesseract-core/tesseract-core-" + (simd() ? "simd-" : "") + "lstm.wasm.js", "vendor/lang/rus.traineddata.gz"];
    return [];
  }
  var d = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
  Object.defineProperty(HTMLScriptElement.prototype, "src", {
    configurable: true, enumerable: true, get: d.get,
    set: function (v) {
      var el = this, p = rel(v);
      if (!p || !h) { d.set.call(el, v); return; }
      Promise.all([load(p)].concat(extra(p).map(load))).then(function (r) { d.set.call(el, r[0]); }, function () { d.set.call(el, v); });
    }
  });
  if (window.Worker) {
    var W = window.Worker;
    var NW = function (u, o) {
      var p = rel(u);
      if (!p || !url[p]) return new W(u, o);
      /* воркер запускается из blob:, поэтому адреса его файлов переводим в уже готовые blob: */
      var src = "(function(){var U=" + JSON.stringify(url) + ",B=" + JSON.stringify(BASE) + ";" +
        "function f(x){var s=String(x&&x.url||x),i=s.indexOf(B);if(i!==0)return x;s=s.slice(B.length).replace(/^\\/app\\//,'/').slice(1).split('?')[0];return U[s]||x}" +
        "var I=self.importScripts.bind(self),F=self.fetch.bind(self);" +
        "self.importScripts=function(){return I.apply(null,[].map.call(arguments,f))};self.fetch=function(x,o){return F(f(x),o)};" +
        "importScripts(" + JSON.stringify(url[p]) + ")})()";
      return new W(URL.createObjectURL(new Blob([src], { type: "text/javascript" })), o);
    };
    NW.prototype = W.prototype;
    window.Worker = NW;
  }
  /* «Агент обновлений» сверяет сборку с сайтом. В приложении экраны обновляются вместе с приложением,
     поэтому на сайт за номером не ходим. */
  var F = window.fetch;
  window.fetch = function (u) {
    var s = typeof u === "string" ? u : (u && u.url) || "";
    if (s.indexOf(location.pathname + "?v=") === 0) {
      var b = ""; try { b = BUILD; } catch (e) {}
      return Promise.resolve(new Response('const BUILD = "' + b + '"'));
    }
    return F.apply(this, arguments);
  };
})();

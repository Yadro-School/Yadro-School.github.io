/* Собирает сайт-витрину about.yadro-ed.ru из настоящего index.html платформы:
   те же стили и скрипт страницы о платформе, та же форма поддержки (настоящая отправка на сервер).
   Вход, приглашения и анкета — на yadro-ed.ru: страница монтируется с { site: "https://yadro-ed.ru" }.
   Запуск: node tools/about-build.js . <папка клона Yadro-School/about> — затем коммит и push в репозиторий about */
const fs = require("fs"), path = require("path");
const ROOT = process.argv[2], OUT = process.argv[3];
const SITE = "https://yadro-ed.ru", HOST = "about.yadro-ed.ru";
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const pick = (re, name) => { const m = html.match(re); if(!m) throw new Error("не найдено: " + name); return m[1]; };
const CSS = pick(/<style id="landing-css">([\s\S]*?)<\/style>/, "landing-css");
const LAND = pick(/<script id="landing">([\s\S]*?)<\/script>/, "landing");
const SUP = pick(/<script id="support-form">([\s\S]*?)<\/script>/, "support-form");
const API = (SUP.match(/var API = "([^"]+)"/) || [])[1];
if(!API || !/^https:\/\/functions\.yandexcloud\.net\//.test(API)) throw new Error("адрес сервера в форме поддержки не найден");
const BUILD = pick(/BUILD *= *"(\d+)"/, "BUILD");
if(/<\/script/i.test(LAND + SUP)) throw new Error("вложенные закрывающие теги");

const page = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data:; connect-src https://functions.yandexcloud.net; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Ядро — электронный дневник школы</title>
<meta name="description" content="Расписание, оценки, домашка, журнал и помощник к контрольной в одном месте. Вход — на yadro-ed.ru.">
<link rel="canonical" href="https://${HOST}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ядро">
<meta property="og:title" content="Ядро — электронный дневник школы">
<meta property="og:description" content="Расписание, оценки, домашка, журнал и помощник к контрольной в одном месте.">
<meta property="og:url" content="https://${HOST}/">
<meta property="og:image" content="https://${HOST}/images/landing/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ru_RU">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f6f4ef" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#141311" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/svg+xml" href="/images/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700&family=Inter:wght@100..900&display=swap">
<script>
/* тема и движение — до первой отрисовки, как на yadro-ed.ru (те же ключи) */
(function(){ try { var t = localStorage.getItem("bai-theme"); if(t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t); if(localStorage.getItem("bai-motion") === "off") document.documentElement.setAttribute("data-motion", "off"); } catch(e) {} })();
</script>
<style>
html,body{margin:0;height:100%}
body{background:#f6f4ef;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
html[data-theme="dark"] body{background:#141311}
@media(prefers-color-scheme:dark){html:not([data-theme="light"]) body{background:#141311}}
#ab-nojs{max-width:34em;margin:15vh auto;padding:0 20px;color:#3a3732;font-size:16px;line-height:1.5}
#ab-nojs a{color:#c25e3a}
</style>
<style id="landing-css">${CSS}</style>
</head>
<body>
<!-- Витрина «Ядро», собрана из сборки ${BUILD} платформы. Вход — на ${SITE}. -->
<noscript><div id="ab-nojs"><h1>Ядро — электронный дневник школы</h1><p>Расписание, оценки, домашка, журнал и помощник к контрольной в одном месте. Чтобы посмотреть пример, включите JavaScript.</p><p><a href="${SITE}">Войти на yadro-ed.ru</a></p></div></noscript>
<script id="support-form">
/* форма поддержки — та же, что на yadro-ed.ru. Если сервер не принял запрос с этого адреса — честно говорим и даём форму на yadro-ed.ru */
(function(fetch){
${SUP}
window.ydSupport = ydSupport;
})(function(u, o){
  return window.fetch(u, o).catch(function(){
    return { json: function(){ return Promise.resolve({ ok: false, error: "Отсюда отправить не вышло. Напишите через форму на yadro-ed.ru: " + ${JSON.stringify(SITE + "/?help=1")} }); } };
  });
});
</script>
<script id="landing">${LAND}</script>
<script>
(function(){
  var dark = (function(){ var a = document.documentElement.getAttribute("data-theme"); return a === "dark" ? true : a === "light" ? false : !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); })();
  var card = document.createElement("div");
  try { window.ydLanding.mount(card, dark, { site: ${JSON.stringify(SITE)} }); }
  catch(e) { var d = document.createElement("div"); d.id = "ab-nojs"; d.innerHTML = '<h1>Ядро — электронный дневник школы</h1><p>Страница не загрузилась. Войти можно на <a href="${SITE}">yadro-ed.ru</a>.</p>'; document.body.appendChild(d); try { console.error(e); } catch(x) {} }
})();
</script>
</body>
</html>
`;
fs.mkdirSync(path.join(OUT, "images", "landing"), { recursive: true });
fs.writeFileSync(path.join(OUT, "index.html"), page);
/* картинки страницы, значки сайта */
for(const f of fs.readdirSync(path.join(ROOT, "images", "landing"))) if(/\.(webp|jpg)$/.test(f)) fs.copyFileSync(path.join(ROOT, "images", "landing", f), path.join(OUT, "images", "landing", f));
for(const f of ["favicon.ico", "apple-touch-icon.png", "images/favicon.svg"]) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
fs.writeFileSync(path.join(OUT, "CNAME"), HOST + "\n");
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nAllow: /\nSitemap: https://" + HOST + "/sitemap.xml\n");
fs.writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://${HOST}/</loc></url></urlset>\n`);
fs.writeFileSync(path.join(OUT, "404.html"), `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ядро — страница не найдена</title><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f4ef;color:#3a3732;font:16px/1.5 Inter,system-ui,sans-serif;text-align:center}a{color:#c25e3a}</style></head><body><div><h1 style="font-weight:500">Такой страницы нет</h1><p><a href="/">О платформе</a> · <a href="${SITE}">Войти на yadro-ed.ru</a></p></div></body></html>\n`);
fs.writeFileSync(path.join(OUT, "README.md"), `# about.yadro-ed.ru — витрина платформы «Ядро»\n\nСтраница о платформе для школ, учеников и родителей. Вход, приглашения и анкета — на ${SITE}.\n\nФайлы собраны из \`index.html\` платформы (блоки \`landing-css\`, \`landing\`, \`support-form\`), сборка ${BUILD}. Не править вручную: правки — в платформе, затем пересборка.\n`);
console.log("ok", Buffer.byteLength(page), "байт, сборка", BUILD);

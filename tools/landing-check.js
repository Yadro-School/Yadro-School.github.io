/* Проверка страницы входа (без входа открывается страница о платформе) на стенде: сборка, все нажатия, три роли примера и связи
   между ними, формы (сервер подменён), темы, выключенные анимации, запасной вариант, телефон и планшет, чужие стили.
   Сеть наружу закрыта, сервер не трогается. Снимки экранов — в папку (по умолчанию во временную).
   Запуск из корня репозитория: node tools/landing-check.js [папка для снимков] [only=имя_блока]
   Блоки: base links student teacher parent page tour motion fallback isolation phone sizes.
   Шрифты: если рядом стоят пакеты @fontsource-variable/inter и @fontsource/unbounded (npm i --no-save …), стенд отдаёт
   настоящие Inter и Unbounded; без них проверка идёт на запасном шрифте — нажатия проверяются так же, вид на снимках отличается. */
const pw = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const ARGS = process.argv.slice(2), ROOT = path.resolve(__dirname, ".."), ONLY = ((ARGS.find(a => /^only=/.test(a)) || "").replace(/^only=/, "")), OUT = ARGS.find(a => !/^only=/.test(a)) || path.join(os.tmpdir(), "yadro-landing-shots");
const fontDir = pkg => { try { return path.join(path.dirname(require.resolve(pkg + "/package.json")), "files"); } catch(e) { return null; } };
const FD = fontDir("@fontsource/unbounded"), FI = fontDir("@fontsource-variable/inter");
const UR = { cyrillic: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116", latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" };
const FCSS = ["cyrillic", "latin"].map(k => '@font-face{font-family:Unbounded;font-weight:500;font-display:block;src:url(https://fonts.gstatic.com/local/u/unbounded-' + k + '-500-normal.woff2) format("woff2");unicode-range:' + UR[k] + '}' +
  '@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:block;src:url(https://fonts.gstatic.com/local/i/inter-' + k + '-wght-normal.woff2) format("woff2");unicode-range:' + UR[k] + '}').join("\n");
let BREAK = false, fails = 0, total = 0;
const ok = (name, cond, info) => { total++; if(!cond) fails++; console.log((cond ? "  ok   " : "  FAIL ") + name + (cond && info === undefined ? "" : " → " + JSON.stringify(info))); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  console.log("Снимки: " + OUT + (FD && FI ? "" : "\nШрифты Inter и Unbounded не найдены — проверка на запасном шрифте."));
  const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html")); if(!fs.existsSync(f) || fs.statSync(f).isDirectory()){ s.writeHead(404); return s.end(); }
    s.writeHead(200, { "Content-Type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    if(f.endsWith("index.html") && BREAK){ let h = fs.readFileSync(f, "utf8"); h = BREAK === "throw" ? h.replace("root.innerHTML = pageHtml();", "root.innerHTML = pageHtml(); throw new Error('проверка запасного варианта');") : h.replace('<script id="landing">', '<script id="landing">)(((syntax error here'); return s.end(h); }
    fs.createReadStream(f).pipe(s); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  /* сборка 688: на yadro-dnevnik.ru страница о платформе открывается только с ?land=1 (сама витрина — about.yadro-dnevnik.ru) */
  const base = "http://127.0.0.1:" + srv.address().port + "/", url = base + "?land=1";
  const br = await pw.chromium.launch();
  const open = async o => { o = o || {}; const ctx = await br.newContext({ viewport: { width: o.w || 1300, height: o.h || 860 }, deviceScaleFactor: o.dpr || 1, reducedMotion: o.reduce ? "reduce" : "no-preference", colorScheme: "light", hasTouch: !!o.touch }); const p = await ctx.newPage(); p.errs = []; p.sent = [];
    p.on("pageerror", x => p.errs.push(x.message.slice(0, 200)));
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = r.request().url();
      if(/fonts\.googleapis\.com/.test(u)) return FD && FI ? r.fulfill({ status: 200, contentType: "text/css", body: FCSS }) : r.abort();
      const m = u.match(/fonts\.gstatic\.com\/local\/([ui])\/(.+\.woff2)$/); if(m && FD && FI) return r.fulfill({ status: 200, contentType: "font/woff2", headers: { "Access-Control-Allow-Origin": "*" }, body: fs.readFileSync(path.join(m[1] === "u" ? FD : FI, m[2])) });
      if(/d4emaagg63hplr8c38ok/.test(u)){ let b = {}; try { b = JSON.parse(r.request().postData() || "{}"); } catch(e) {} p.sent.push(b); return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(b.a === "support_send" ? { ok: true, id: "x" } : { ok: false, error: "стенд" }) }); }
      return r.abort(); });
    if(o.ls) await p.addInitScript(ls => { try { for(const k in ls) localStorage.setItem(k, ls[k]); } catch(e) {} }, o.ls);
    await p.goto(o.plain ? base + (o.q || "") : url + (o.q ? o.q.replace(/^\?/, "&") : "")); await p.waitForTimeout(o.wait || 1500); await p.evaluate(() => document.fonts.ready); return p; };
  const L = "#yd-land ", DM = "#yd-land #lp-demo .lp-mac ";
  const lp = (p, a) => p.evaluate(a => { const b = document.querySelector('#yd-land #lp-demo [data-lp="' + a + '"]') || document.querySelector('#yd-land [data-lp="' + a + '"]'); if(!b) throw new Error("нет кнопки " + a); b.click(); }, a);
  const st = p => p.evaluate(() => { const d = document.querySelector("#yd-land #lp-demo .dm"), r = document.querySelector("#yd-land #lp-demo .dm-roles .yl-on"), n = d.querySelector(".dm-nav .yl-on span"); return { role: r && r.textContent, tab: n && n.textContent, tabs: d.querySelectorAll(".dm-nav button").length, auto: d.classList.contains("yl-auto"), open: d.querySelectorAll(".dm-body .yl-open").length }; });
  const txt = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);
  const cnt = (p, sel) => p.evaluate(s => document.querySelectorAll(s).length, sel);
  const ox = p => p.evaluate(() => { const r = document.getElementById("yd-land"), d = r.querySelector(".dm"); return [r.scrollWidth - r.clientWidth, d.scrollWidth - d.clientWidth]; });
  const shot = (p, name, full) => p.screenshot({ path: path.join(OUT, name + ".png"), fullPage: false });
  const run = async (name, fn) => { if(ONLY && ONLY !== name) return; console.log("\n[" + name + "]"); try { await fn(); } catch(e) { ok(name + ": блок дошёл до конца", false, String(e.message || e).slice(0, 300)); } };

  await run("base", async () => {
    const p = await open({ dpr: 2 });
    const s = await p.evaluate(() => { const R = document.getElementById("yd-land"); return R ? { card: !!R.querySelector("#lp-login #yd-login .c #yd-body button"), h1: R.querySelector("h1").textContent, nav: R.querySelectorAll(".lp-nav button").length, feats: R.querySelectorAll(".lp-f").length, steps: R.querySelectorAll(".lp-flow li").length, faq: R.querySelectorAll(".lp-q").length, th: R.querySelector('[data-lp="theme"]').getAttribute("aria-label"), h2: [...R.querySelectorAll(".lp-sec h2")].map(x => x.textContent), caps: [...R.querySelectorAll("main *")].filter(e => getComputedStyle(e).textTransform === "uppercase" && e.children.length === 0 && e.textContent.trim()).length } : null; });
    ok("страница собралась вокруг карточки входа", !!s && s.card, s);
    ok("заголовок: название и что это", s.h1 === "Ядроэлектронный дневник школы", s.h1);
    ok("разделы на месте", s.nav === 6 && s.feats === 8 && s.steps === 4 && s.faq === 6, [s.nav, s.feats, s.steps, s.faq]);
    ok("заголовки разделов", s.h2.join("|") === "Как войти|Вход в дневник|Помощник к контрольной|Сделано для учёбы|Что внутри|Чем Ядро отличается|Вопросы|Другим школам|Контакты", s.h2);
    ok("нет подписей ЗАГЛАВНЫМИ", s.caps === 0, s.caps);
    ok("у кнопки темы есть подпись", /тему/.test(s.th || ""), s.th);
    ok("горизонтальной прокрутки нет", (await ox(p)).every(x => x <= 0), await ox(p));
    await shot(p, "pc-1-hero");
    for(const [id, n] of [["about", "pc-2-about"], ["win", "pc-3-demo"], ["start", "pc-4-start"], ["faq", "pc-5-faq"], ["contacts", "pc-6-end"]]){ await p.evaluate(id => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-" + id); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 80; }, id); await p.waitForTimeout(500); await shot(p, n); }
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("links", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    ok("карточки «Что внутри» без «урока сейчас»", await cnt(p, '#yd-land [data-lp="show:now"]') === 0 && await cnt(p, "#yd-land .dm-bar") === 0 && !/до конца урока|до звонка|до конца \d+ мин/.test(await txt(p, "#yd-land main")));
    await lp(p, "show:inv"); await p.waitForTimeout(300); ok("«Класс подключается по ссылке» → к разделу «Как получить доступ»", await p.evaluate(() => { const R = document.getElementById("yd-land"), h = R.querySelector("#lp-start h2").getBoundingClientRect().top - R.getBoundingClientRect().top; return h > 40 && h < 200; }));
    ok("«Помощник к контрольной» без анимаций — сразу итог: план, вопрос, ответ и «Верно»", await p.evaluate(() => { const f = document.querySelector("#yd-land .lp-xf"); return ["yl-a1", "yl-a4", "yl-a6"].every(k => f.classList.contains(k)) && getComputedStyle(f.querySelector(".lp-x4")).display === "block" && getComputedStyle(f.querySelector(".lp-xty")).display === "none" && getComputedStyle(f.querySelector(".lp-xd li")).opacity === "1"; }));
    await lp(p, "show:test"); ok("кнопка «Попробовать в примере» открывает план подготовки в примере", !(await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-prep").hidden)));
    ok("без анимаций «Чем Ядро отличается» сразу в итоговом виде", await p.evaluate(() => { const w = document.querySelector("#yd-land .lp-nb"); return w.classList.contains("yl-on") && getComputedStyle(w.querySelector(".lp-dy svg")).transform === "none" && getComputedStyle(w.querySelector(".lp-chat p")).opacity === "1"; }));
    ok("без анимаций разделы видны сразу и свет за курсором выключен", await p.evaluate(() => { const R = document.getElementById("yd-land"); return !R.classList.contains("yl-mo") && !R.classList.contains("yl-go") && [...R.querySelectorAll(".lp-rv")].every(e => getComputedStyle(e).opacity === "1"); }));
    await lp(p, "show:sub"); let s = await st(p);
    ok("после нажатия пример на экране", await p.evaluate(() => { const R = document.getElementById("yd-land"), c = R.querySelector("#lp-win").getBoundingClientRect(); return c.top > 40 && c.top < 200; }));
    const sub = await txt(p, DM + ".dm-l.yl-open"); ok("«Замены» → Расписание, раскрыт заменённый урок", s.tab === "Расписание" && /Замена/.test(sub) && /Было: Английский язык/.test(sub) && /Информатика/.test(sub), [s, sub]);
    await lp(p, "show:avg"); s = await st(p); ok("«Видно, где проседает» → раскрыт самый слабый предмет, русский язык, с графиком", s.tab === "Оценки" && await cnt(p, DM + ".dm-gr.yl-open .dm-ch") === 1 && /Русский/.test(await txt(p, DM + ".dm-gr.yl-open .dm-gn")), s);
    await lp(p, "show:hw"); s = await st(p); ok("«Домашка» → список заданий", s.tab === "Домашка" && await cnt(p, DM + ".dm-hw") === 9, [s, await cnt(p, DM + ".dm-hw")]);
    await lp(p, "show:test"); s = await st(p); ok("«Помощник к контрольной» → главное ученика, ближайшая контрольная и открытый план подготовки", s.tab === "Главное" && s.tabs === 4 && /физика, контрольная работа/.test(await txt(p, DM + ".dm-soon")) && /План до 21 октября/.test(await txt(p, DM + ".dm-prep")) && !(await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-prep").hidden)), s);
    await lp(p, "prep"); ok("план подготовки сворачивается кнопкой", await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-prep").hidden));
    await lp(p, "show:par"); s = await st(p); ok("«Родитель» → роль родителя, две вкладки, двое детей", s.role === "Родитель" && s.tabs === 2 && await cnt(p, DM + ".dm-kd") === 2, s);
    await lp(p, "show:jr"); s = await st(p); ok("«Журнал» → роль учителя, 8 учеников, 7 столбцов", s.role === "Учитель" && s.tab === "Журнал" && await cnt(p, DM + ".dm-jt tbody tr") === 8 && await cnt(p, DM + ".dm-jt tbody tr:first-child .dm-jb") === 7, s);
    await lp(p, "show:pk"); await p.waitForTimeout(300); ok("«Вход по Face ID» → к карточке входа в разделе «Как войти»", await p.evaluate(() => (() => { const c = document.querySelector("#yd-login .c").getBoundingClientRect(); return c.top >= 40 && c.top < 420; })() && document.querySelector("#yd-login .c").classList.contains("lp-hl")));
    /* «Одна оценка — сразу у троих»: учитель, ученик, родитель — у каждого своё уведомление */
    const nts = () => p.evaluate(() => [...document.querySelectorAll("#yd-land .lp-wslot .lp-nt:not(.yl-out)")].map(t => t.querySelector(".lp-nt-t").textContent));
    await lp(p, "nt:te"); await p.waitForTimeout(400); ok("учитель → уведомление «Новая оценка · Алгебра»", JSON.stringify(await nts()) === '["Новая оценка · Алгебра"]', await nts());
    await lp(p, "nt:pa"); await p.waitForTimeout(400); ok("родитель → «Миша получил 5» с кнопками «♥ Отметить» и «Открыть»", (await nts()).includes("Миша получил 5") && await cnt(p, '#yd-land .lp-nt [data-lp="nth"]') === 1);
    await lp(p, "nth"); await p.waitForTimeout(1700); ok("«♥ Отметить» → ученик получает «Мама отметила оценку ♥»", (await nts()).includes("Мама отметила оценку ♥"), await nts());
    ok("уведомление в карточке под тремя кнопками, внутри карточки, текст в одну строку", await p.evaluate(() => { const w = document.querySelector("#yd-land .lp-wnt"), t = w && w.querySelector(".lp-wslot .lp-nt.yl-in .lp-nt-c"); if(!t) return false; const r = t.getBoundingClientRect(), c = w.getBoundingClientRect(), n = w.querySelector(".lp-w3").getBoundingClientRect(), one = [...t.querySelectorAll(".lp-nt-t,.lp-nt-b")].every(e => e.scrollWidth <= e.clientWidth + 1); return r.top >= n.bottom && r.bottom <= c.bottom && r.left >= c.left && r.right <= c.right && one; }));
    await lp(p, "ntx"); await p.waitForTimeout(500); ok("× закрывает уведомление", (await nts()).length === 0, await nts());
    await lp(p, "show:jr"); await p.waitForTimeout(300); s = await st(p); ok("«Учитель видит, кто отстаёт» → роль учителя, пример на экране", s.role === "Учитель" && await p.evaluate(() => { const r = document.querySelector("#yd-land #lp-demo .dm").getBoundingClientRect(); return r.top > 0 && r.top < 300; }), s);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("student", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:hw");
    ok("домашка: счётчики до нажатия", await txt(p, DM + '[data-b="h1"]') === "3" && await txt(p, DM + '[data-b="h2"]') === "3 из 7", [await txt(p, DM + '[data-b="h1"]'), await txt(p, DM + '[data-b="h2"]')]);
    ok("домашка: несданное в срок стоит первым под своим заголовком", await txt(p, DM + ".dm-hwc h5") === "Не сдано в срок" && await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-hwc h5").nextElementSibling.getAttribute("data-id")) === "1" && /срок был ср, 14 окт/.test(await txt(p, DM + '.dm-hw[data-id="1"]')));
    await lp(p, "hw:5"); ok("отметил алгебру: галочка, счётчики 2 и 4 из 7", await p.evaluate(() => document.querySelector('#yd-land #lp-demo .dm-hw[data-id="5"] .dm-ck').getAttribute("aria-checked")) === "true" && await txt(p, DM + '[data-b="h1"]') === "2" && await txt(p, DM + '[data-b="h2"]') === "4 из 7", [await txt(p, DM + '[data-b="h1"]'), await txt(p, DM + '[data-b="h2"]')]);
    await lp(p, "hw:1"); ok("сделал несданное: зачёркнуто и посчитано", await cnt(p, DM + '.dm-hw.yl-done[data-id="1"]') === 1 && await txt(p, DM + '[data-b="h2"]') === "5 из 7");
    await lp(p, "tab:ov"); const chips = await txt(p, DM + ".dm-chips"), wk = await txt(p, DM + ".dm-wk"); ok("главное: «ДЗ на завтра» и «домашек сделано» пересчитались", /2ДЗ на завтра/.test(chips) && /5 из 7домашек сделано/.test(wk), [chips, wk]);
    ok("главное: следующий урок — замена", /Информатика.*замена/.test(await txt(p, DM + '[data-b="n2"]')), await txt(p, DM + '[data-b="n2"]'));
    ok("главное: новые оценки, три с меткой «новая»", await cnt(p, DM + ".dm-feed .dm-fr") === 5 && await cnt(p, DM + ".dm-feed .dm-nw") === 3, [await cnt(p, DM + ".dm-feed .dm-fr"), await cnt(p, DM + ".dm-feed .dm-nw")]);
    ok("главное: неделя 9 оценок, средний 4,33 и 4,19", /9оценок за 7 дней/.test(wk) && /4,33/.test(wk) && /4,19/.test(wk), wk);
    await lp(p, "tab:sc"); await lp(p, "day:4"); const fri = await txt(p, DM + ".dm-dl"); ok("расписание: в пятницу отмена последнего урока", /Пятница, 16 октября/.test(fri) && /Отмена/.test(fri) && await cnt(p, DM + ".dm-dl .dm-l.yl-off") === 1, fri.slice(0, 80));
    await lp(p, "les:5"); ok("отменённый урок: «Урок убрали из расписания»", /Урок убрали из расписания/.test(await txt(p, DM + ".dm-l.yl-open")));
    await lp(p, "tab:gr"); await lp(p, "subj:6"); ok("оценки: у русского двойка выделена, средний 3,50, итог 4", await cnt(p, DM + '.dm-gr[data-i="6"] .dm-m.yl-low') === 1 && /3,50/.test(await txt(p, DM + '.dm-gr[data-i="6"] .dm-ga')) && await txt(p, DM + '.dm-gr[data-i="6"] .dm-gf') === "4", await txt(p, DM + '.dm-gr[data-i="6"] .dm-gf'));
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("teacher", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:jr");
    ok("журнал: цифры класса и средний ученика", await txt(p, DM + '[data-b="j1"]') === "4,17" && await txt(p, DM + '[data-b="ja-me"]') === "4,14" && await txt(p, DM + '[data-b="jf-me"]') === "4" && await txt(p, DM + '[data-b="j3"]') === "0", [await txt(p, DM + '[data-b="j1"]'), await txt(p, DM + '[data-b="j2"]'), await txt(p, DM + '[data-b="j3"]'), await txt(p, DM + '[data-b="ja-me"]')]);
    ok("журнал как на сайте: выбор класса, сводка, работы четверти, колонка «Класс» и «Нужно внимание»", await cnt(p, DM + ".dm-sel") === 3 && await txt(p, DM + '[data-b="j5"]') === "47" && await txt(p, DM + '[data-b="j6"]') === "8/8" && /Воронин Д\./.test(await txt(p, DM + '[data-b="jat"]')) && await txt(p, DM + '[data-b="j1b"]') === "4,17", [await txt(p, DM + '[data-b="j5"]'), await txt(p, DM + '[data-b="j6"]'), await txt(p, DM + '[data-b="j7"]'), await txt(p, DM + '[data-b="j4"]'), await txt(p, DM + '[data-b="jat"]')]);
    await lp(p, "jadd"); ok("«Добавить оценку» открывает окошко у Миши", /Климов М\./.test(await txt(p, DM + ".dm-pop .dm-pnm") || "")); await p.keyboard.press("Escape");
    await lp(p, "cell:me|6"); let pop = await p.evaluate(() => { const e = document.querySelector("#yd-land #lp-demo .dm-pop"); if(!e) return null; const r = e.getBoundingClientRect(), m = document.querySelector("#yd-land #lp-demo .dm").getBoundingClientRect(); return { n: e.querySelectorAll("button").length, on: (e.querySelector(".yl-on") || {}).textContent, head: e.querySelector(".dm-pnm").textContent, inside: r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom, focus: e.contains(document.activeElement) }; });
    ok("клетка → окошко с оценками у клетки", pop && pop.n === 6 && pop.on === "4" && /Климов М\./.test(pop.head) && pop.inside && !pop.focus, pop);
    await shot(p, "pc-jr-pop");
    await p.keyboard.press("Escape"); await p.focus(DM + '[data-lp="cell:me|6"]'); await p.keyboard.press("Enter");
    ok("с клавиатуры: окошко открылось и фокус в нём (мышью — без рамки)", await p.evaluate(() => { const e = document.querySelector("#yd-land #lp-demo .dm-pop"); return !!e && e.contains(document.activeElement); }));
    await lp(p, "set:5");
    ok("поставил 5: клетка, средний 4,29, окошко закрылось", await txt(p, DM + '[data-lp="cell:me|6"]') === "5" && await txt(p, DM + '[data-b="ja-me"]') === "4,29" && await cnt(p, DM + ".dm-pop") === 0, [await txt(p, DM + '[data-lp="cell:me|6"]'), await txt(p, DM + '[data-b="ja-me"]')]);
    ok("подсказка «уже в дневнике Миши»", /Оценка 5 уже в дневнике Миши/.test(await txt(p, DM + ".dm-hint") || ""), await txt(p, DM + ".dm-hint"));
    await shot(p, "pc-jr-hint");
    await lp(p, "jump:ov"); let s = await st(p); const f0 = await txt(p, DM + ".dm-feed .dm-fr");
    ok("«Открыть как ученик» → главное ученика, первая в ленте — новая 5 по алгебре", s.role === "Ученик" && s.tab === "Главное" && /^5Алгебра/.test(f0) && /новая/.test(f0), [s, f0]);
    ok("в уроке алгебры сегодня стоит 5", await txt(p, DM + '.dm-l[data-i="4"] .dm-g') === "5");
    ok("подсказка убрана", await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-hint").hidden));
    await lp(p, "tab:gr"); ok("оценки ученика: алгебра 4,29", /4,29/.test(await txt(p, DM + '.dm-gr[data-i="0"] .dm-ga')), await txt(p, DM + '.dm-gr[data-i="0"] .dm-ga'));
    await lp(p, "role:pa"); ok("родитель видит ту же 10 в оценках за неделю", /^5Алгебра/.test(await txt(p, DM + ".dm-feed .dm-fr")));
    await lp(p, "role:te");
    await lp(p, "cell:a|3"); await lp(p, "set:н"); ok("«н» ставится и в средний не идёт", await txt(p, DM + '[data-lp="cell:a|3"]') === "н" && await txt(p, DM + '[data-b="ja-a"]') === "3,80", await txt(p, DM + '[data-b="ja-a"]'));
    await lp(p, "cell:v|1"); await lp(p, "set:2"); ok("двойка выделена, средний и «ниже 3» пересчитаны", await cnt(p, DM + '[data-lp="cell:v|1"].yl-low') === 1 && await txt(p, DM + '[data-b="ja-v"]') === "2,83" && await txt(p, DM + '[data-b="j3"]') === "1", await txt(p, DM + '[data-b="ja-v"]'));
    await lp(p, "cell:b|0"); await lp(p, "set:x"); ok("оценку можно убрать", await txt(p, DM + '[data-lp="cell:b|0"]') === "" && await cnt(p, DM + '[data-lp="cell:b|0"].yl-empty') === 1);
    await lp(p, "cell:s|6"); await p.keyboard.press("Escape"); ok("Escape закрывает окошко и возвращает фокус в клетку", await cnt(p, DM + ".dm-pop") === 0 && await p.evaluate(() => document.activeElement.getAttribute("data-lp")) === "cell:s|6");
    await lp(p, "cell:s|6"); await p.mouse.click(40, 300); ok("нажатие мимо закрывает окошко", await cnt(p, DM + ".dm-pop") === 0);
    await p.fill(DM + '[data-b="jq"]', "лап"); ok("поиск: «лап» → одна строка", await p.evaluate(() => [...document.querySelectorAll("#yd-land #lp-demo .dm-jt tbody tr")].filter(r => !r.hidden).map(r => r.querySelector(".yl-nm").textContent).join("|")) === "6Лаптева Н.");
    await p.fill(DM + '[data-b="jq"]', "ъъъ"); ok("поиск: никого → сообщение", await p.evaluate(() => !document.querySelector('#yd-land #lp-demo [data-b="jnone"]').hidden && getComputedStyle(document.querySelector('#yd-land #lp-demo [data-b="jnone"]')).display !== "none"));
    await p.fill(DM + '[data-b="jq"]', ""); ok("поиск очищен → все 8", await p.evaluate(() => [...document.querySelectorAll("#yd-land #lp-demo .dm-jt tbody tr")].filter(r => !r.hidden).length) === 8);
    /* в журнале нажимается всё: сводка, столбцы, ученики, «Класс», «Нужно внимание», работы, сортировка, выбор класса */
    const jdim = () => p.evaluate(() => [...document.querySelectorAll("#yd-land #lp-demo .lp-mac .dm-jt tbody tr")].filter(r => !r.classList.contains("yl-dim")).map(r => r.getAttribute("data-id")));
    const jhint = async () => (await txt(p, DM + ".dm-hint")) || "";
    await lp(p, "jf:need"); const jn = await jdim(); ok("«нужна ещё оценка» подсвечивает этих учеников", jn.length === +(await txt(p, DM + '[data-b="j4"]')) && jn.length > 0 && /Меньше шести оценок/.test(await jhint()), [jn, await jhint()]);
    await lp(p, "jf:need"); ok("второе нажатие снимает подсветку", (await jdim()).length === 8);
    await lp(p, "jf:low"); ok("«средний ниже 3» → подсказка со списком", /Средний ниже 3|ни у кого/.test(await jhint()), await jhint());
    await lp(p, "jcol:5"); ok("работа четверти → столбец подсвечен, в подсказке средняя", await cnt(p, DM + ".dm-jt .yl-hc") >= 9 && /9 октября, контрольная работа/.test(await jhint()), await jhint());
    await lp(p, "jstu:me"); ok("имя Миши → строка подсвечена, «Открыть как ученик»", JSON.stringify(await jdim()) === '["me"]' && /Климов М\.: средний/.test(await jhint()) && await cnt(p, DM + '.dm-hint [data-lp="jump:gr"]') === 1, await jhint());
    await lp(p, "jf:abs"); ok("«пропусков» → клетки «н» подсвечены", await cnt(p, DM + ".dm-jb.yl-hc") === +(await txt(p, DM + '[data-b="j7"]')), await jhint());
    await lp(p, "jsort:avg"); const so = await p.evaluate(() => [...document.querySelectorAll('#yd-land #lp-demo .lp-mac .dm-jt tbody tr td.yl-av')].map(t => parseFloat(t.textContent.replace(",", "."))));
    ok("«Средний» сортирует от сильных, номера по порядку", so.every((x, i) => !i || so[i - 1] >= x) && await txt(p, DM + ".dm-jt tbody tr:first-child .dm-jnm span") === "1", so);
    await lp(p, "jsel:c"); ok("выбор класса → меню из 3 пунктов", await cnt(p, DM + ".dm-menu button") === 3);
    await lp(p, "jopt:c|1"); ok("другой класс → меню закрыто, подсказка «в примере открыт только 8 «А»»", await cnt(p, DM + ".dm-menu") === 0 && /только 8 «А»/.test(await jhint()));
    await lp(p, "tipx");
    /* домашка учителя */
    await lp(p, "tab:th"); ok("домашка учителя: два задания уже есть", await cnt(p, DM + ".dm-tr") === 2);
    await lp(p, "hadd"); ok("пустое задание не задаётся", /Напишите, что задать/.test(await txt(p, DM + '[data-b="he"]')) && await cnt(p, DM + ".dm-tr") === 2);
    await lp(p, "hs:geo"); await lp(p, "hd:19"); await p.fill(DM + '[data-b="ht"]', '№ 101 <img src=x onerror="window.__xss=1"> и 102'); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    const tr = await txt(p, DM + ".dm-tr"); ok("задал клавишей Enter: строка сверху, текст как текст", await cnt(p, DM + ".dm-tr") === 3 && /^Геометрия№ 101 <img/.test(tr) && /сдать пн, 19 окт, задано сегодня/.test(tr) && await cnt(p, DM + ".dm-tr img") === 0 && !(await p.evaluate(() => window.__xss)), tr);
    ok("подсказка «уже у учеников»", /Задание уже у учеников 8 «А»/.test(await txt(p, DM + ".dm-hint") || ""));
    await shot(p, "pc-th");
    await lp(p, "jump:hw"); s = await st(p); const nw = await txt(p, DM + ".dm-hw:has(.dm-nw)");
    ok("у ученика в «Домашке» новое задание с меткой", s.role === "Ученик" && s.tab === "Домашка" && await cnt(p, DM + ".dm-hw") === 10 && /Геометрия.*новое.*№ 101/.test(nw || ""), [s, nw]);
    await shot(p, "pc-hw-new");
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("parent", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:par");
    const k4 = await txt(p, DM + ".dm-k4"); ok("родитель: цифры Миши", /4,19/.test(k4) && /37оценок/.test(k4) && /1просрочено домашки/.test(k4) && /5 днейдо контрольной по физике/.test(k4), k4);
    ok("родитель: оценки за неделю с сердечками, предметы от слабых", await cnt(p, DM + ".dm-feed button.dm-like") === 6 && /^Русский язык/.test(await txt(p, DM + ".dm-ps button")), await txt(p, DM + ".dm-ps button"));
    await shot(p, "pc-parent");
    const key = await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-feed button.dm-like").getAttribute("data-lp"));
    await lp(p, key); ok("сердечко поставлено", await p.evaluate(k => { const b = document.querySelector('#yd-land [data-lp="' + k + '"]'); return b.classList.contains("yl-on") && b.getAttribute("aria-pressed") === "true" && b.getAttribute("data-tip") === "Вы отметили"; }, key));
    ok("подсказка «Миша увидит сердечко»", /Миша увидит сердечко/.test(await txt(p, DM + ".dm-hint") || ""));
    await lp(p, "jump:ov"); ok("ученик видит сердечко у этой оценки", await cnt(p, DM + ".dm-feed .dm-fr:first-child span.dm-like.yl-on") === 1 && await cnt(p, DM + ".dm-feed .dm-like") === 1);
    await shot(p, "pc-student-heart");
    await lp(p, "role:pa"); ok("у родителя сердечко осталось", await cnt(p, DM + ".dm-feed button.dm-like.yl-on") === 1);
    await lp(p, key); ok("сердечко можно снять", await cnt(p, DM + ".dm-feed button.dm-like.yl-on") === 0 && await p.evaluate(() => document.querySelector("#yd-land #lp-demo .dm-hint").hidden));
    await lp(p, "kid:1"); const k2 = await txt(p, DM + ".dm-k4"); ok("второй ребёнок: свои цифры", /17оценок/.test(k2) && /0просрочено/.test(k2) && /4 днядо контрольной по математике/.test(k2) && await cnt(p, DM + ".dm-kd.yl-on") === 1 && /Аня/.test(await txt(p, DM + ".dm-kd.yl-on")), k2);
    await lp(p, "psubj:3"); let s = await st(p); ok("предмет из списка → «Оценки» ребёнка, предмет раскрыт", s.tab === "Оценки" && await cnt(p, DM + ".dm-gr") === 5 && /Математика/.test(await txt(p, DM + ".dm-gr.yl-open .dm-gn")) && /Аня, 5 «Б»/.test(await txt(p, DM + ".dm-ey")), [s, await txt(p, DM + ".dm-ey")]);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("page", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    /* вопросы */
    await lp(p, "faq:0"); await lp(p, "faq:1"); ok("вопросы: открыт только второй", await p.evaluate(() => [...document.querySelectorAll("#yd-land .lp-q")].map(q => q.classList.contains("yl-open") ? 1 : 0).join("")) === "010" + "000");
    ok("закрытый ответ не ловит фокус", await p.evaluate(() => getComputedStyle(document.querySelector("#yd-land .lp-q:last-child .lp-qw>div")).visibility) === "hidden");
    await lp(p, "faq:5"); await p.click(L + '.lp-q.yl-open [data-lp="form:login"]'); await p.waitForTimeout(200);
    ok("из ответа «Не получается войти» открывается поддержка с темой", await p.evaluate(() => { const s = document.getElementById("yd-sup"); return s && s.querySelector("h1").textContent + "/" + (s.querySelector('[aria-pressed="true"]') || {}).textContent; }) === "Поддержка/Не могу войти");
    await p.click("#yd-sup-x");
    /* код приглашения — шаг настоящей карточки */
    await lp(p, "to:start"); await p.waitForTimeout(200); await lp(p, "inv"); await p.waitForTimeout(300);
    ok("«Ввести код приглашения» → шаг карточки входа с полем кода", await p.evaluate(() => ({ y: document.getElementById("yd-land").scrollTop, inp: !!document.querySelector("#yd-login #yd-iv"), focus: document.activeElement && document.activeElement.id, sub: document.getElementById("yd-sub").textContent })), undefined);
    const inv = await p.evaluate(() => ({ y: document.getElementById("yd-land").scrollTop, inp: !!document.querySelector("#yd-login #yd-iv"), focus: document.activeElement && document.activeElement.id }));
    ok("…карточка входа на экране, поле в фокусе", await p.evaluate(() => (() => { const c = document.querySelector("#yd-login .c").getBoundingClientRect(); return c.top >= 40 && c.top < 420; })()) && inv.inp && inv.focus === "yd-iv", inv);
    await p.click("#yd-back"); await p.click("#yd-mlt"); await p.waitForTimeout(200); ok("«Войти по почте (до …)» внутри страницы работает (сборка 701)", await cnt(p, "#yd-login input[type=email]") === 1); await p.click("#yd-back");
    /* тема */
    const th = () => p.evaluate(() => ({ root: document.getElementById("yd-land").classList.contains("yl-dk"), card: document.getElementById("yd-login").classList.contains("dk"), dm: document.querySelector("#yd-land #lp-demo .dm").classList.contains("yl-dk"), attr: document.documentElement.getAttribute("data-theme"), ls: localStorage.getItem("bai-theme"), tip: document.querySelector('#yd-land [data-lp="theme"]').getAttribute("data-tip") }));
    await lp(p, "theme"); let t = await th(); ok("тема: тёмная везде и запомнена", t.root && t.card && t.dm && t.attr === "dark" && t.ls === "dark" && t.tip === "Светлая тема", t);
    await shot(p, "pc-dark-hero");
    await lp(p, "form:school"); await p.waitForTimeout(150); ok("форма заявки открылась тёмной", await p.evaluate(() => document.getElementById("yd-sup").classList.contains("dk")));
    await p.click("#yd-sup-go"); const e1 = await p.textContent("#yd-sup-e"); await p.fill("#yd-sup-s", "Гимназия № 5, Казань"); await p.fill("#yd-sup-c", "school@example.ru"); await p.click("#yd-sup-go"); await p.waitForTimeout(400);
    const snt = p.sent.filter(x => x.a === "support_send")[0]; ok("заявка школы: проверка поля и отправка", /какая школа/.test(e1) && snt && /^Заявка от школы: Гимназия № 5, Казань\./.test(snt.text) && snt.topic === "Другое" && /Заявка получена/.test(await p.textContent("#yd-sup h1")), [e1, snt]);
    await p.click("#yd-sup-x2");
    await lp(p, "theme"); t = await th(); ok("тема: обратно светлая", !t.root && !t.card && !t.dm && t.attr === "light" && t.ls === "light", t);
    /* шапка: переходы и подсветка раздела */
    const nav = []; for(const id of ["demo", "start", "about", "faq", "schools", "contacts"]){ await lp(p, "to:" + id); await p.waitForTimeout(250); nav.push(await p.evaluate(() => { const R = document.getElementById("yd-land"), on = R.querySelector(".lp-nav .yl-on"); return [Math.round(R.scrollTop), on && on.textContent]; })); }
    ok("шапка: разделы по порядку, активный пункт совпадает", nav.every((x, i) => i === 0 || x[0] >= nav[i - 1][0]) && nav.map(x => x[1]).join("|") === "Попробовать|Доступ|Что внутри|Вопросы|Школам|Контакты", nav);
    await p.click(L + '.lp-hd [data-lp="to:login"]'); await p.waitForTimeout(200); ok("«Войти» в шапке → к карточке входа, фокус в ней", await p.evaluate(() => (() => { const c = document.querySelector("#yd-login .c").getBoundingClientRect(); return c.top >= 40 && c.top < 420; })() && document.getElementById("yd-login").contains(document.activeElement)));
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("tour", async () => {
    const p = await open(); const r = {};
    r.before = await st(p); await lp(p, "to:demo"); await p.waitForTimeout(1600); r.t0 = await st(p);
    await p.waitForTimeout(2700); r.t3 = await st(p); await p.waitForTimeout(4200); r.t7 = await st(p); await shot(p, "pc-tour-sc"); await p.waitForTimeout(2400); r.t10 = await st(p); await shot(p, "pc-tour-fri");
    ok("автопоказ: начался, раскрыл урок, перешёл на «Расписание»", r.t0.auto && r.t0.tab === "Главное" && r.t3.open === 1 && r.t7.tab === "Расписание", [r.t0, r.t3, r.t7]);
    ok("автопоказ: в расписании открыл пятницу с отменой", /Пятница/.test(await txt(p, DM + ".dm-dl h4")), await txt(p, DM + ".dm-dl h4"));
    await p.mouse.click(700, 420); await p.waitForTimeout(300); const a = await st(p); await p.waitForTimeout(7500); const b = await st(p);
    ok("автопоказ: после нажатия ждёт", !a.auto && !b.auto && a.tab === b.tab, [a, b]);
    { await lp(p, "to:faq"); await p.waitForTimeout(600); const off = await st(p); await lp(p, "to:demo"); await p.waitForTimeout(400); ok("автопоказ: замирает, когда пример ушёл с экрана", !off.auto, off); }
    ok("строка «Сейчас» без отсчёта до звонка", /^(Сейчас \S|Перемена|Скоро первый урок|Уроки на сегодня закончились)/.test(await txt(p, DM + '[data-b="s1"]')) && !/мин/.test(await txt(p, DM + '[data-b="s1"]')), await txt(p, DM + '[data-b="s1"]'));
    { const h = await p.evaluate(() => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-how"); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 60; return 1; }); await p.waitForTimeout(6200);
      const f = await p.evaluate(() => { const f = document.querySelector("#yd-land .lp-xf"), R = document.getElementById("yd-land"); return { cls: f.className, mo: R.classList.contains("yl-mo"), inn: [...R.querySelectorAll("#lp-how .lp-rv")].every(e => e.classList.contains("yl-in")) }; });
      ok("«Помощник к контрольной» проигрывается: кнопка → вопрос → план → тест → «Верно»", h && /yl-a6/.test(f.cls) && f.mo && f.inn, f); }
    { await p.evaluate(() => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-nums"); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 60; }); await p.waitForTimeout(1600);
      const n = await p.evaluate(() => { const w = document.querySelector("#yd-land .lp-nb"); return { on: w.classList.contains("yl-on"), rows: w.querySelectorAll(".lp-dr").length, wg: w.querySelectorAll("button.lp-wg").length, qr: w.querySelectorAll(".lp-wqr .lp-qr path").length }; });
      ok("«Чем Ядро отличается»: 5 сравнений, 3 карточки-кнопки, настоящий QR", n.on && n.rows === 5 && n.wg === 3 && n.qr === 1, n);
      await p.click('#yd-land .lp-dr[data-lp="show:avg"]'); await p.waitForTimeout(700); const s2 = await st(p);
      ok("строка «Слабый предмет» открывает оценки", s2.tab === "Оценки", s2);
      await p.click('#yd-land button.lp-wg[data-lp="fq:3"]', { force: true }); await p.waitForTimeout(800);
      ok("«Данные под защитой» → открыт вопрос «Кто видит оценки ученика?»", await p.evaluate(() => document.querySelectorAll("#yd-land .lp-q")[3].classList.contains("yl-open"))); }
    { await p.mouse.move(300, 300); await p.mouse.move(640, 380, { steps: 6 }); await p.waitForTimeout(250);
      const L = await p.evaluate(() => { const R = document.getElementById("yd-land"); return { on: R.classList.contains("yl-lon"), cx: R.style.getPropertyValue("--cx"), op: getComputedStyle(R.querySelector(".lp-lt")).opacity }; });
      ok("свет идёт за курсором", L.on && L.cx === "640px", L); }
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("motion", async () => {
    for(const [nm, o] of [["выключены на сайте", { ls: { "bai-motion": "off" } }], ["«меньше движения» в системе", { reduce: true }]]){
      const p = await open(o); await lp(p, "to:demo"); await p.waitForTimeout(7500); const s = await st(p);
      const an = await p.evaluate(() => { const g = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).animationName + "/" + getComputedStyle(e).transitionDuration : null; }; document.querySelector('#yd-land [data-lp="show:avg"]').click(); return [g("#yd-land #lp-demo .dm-scr"), g("#yd-land #lp-demo .dm-dot"), g("#yd-land .lp-btn"), g("#yd-land #lp-demo .dm-ch .yl-ln")]; });
      ok("анимации " + nm + ": автопоказа нет, ничего не движется", !s.auto && s.tab === "Главное" && s.open === 0 && an.every(x => x === "none/0s"), [s, an]);
      ok("график виден сразу", await p.evaluate(() => { const l = document.querySelector("#yd-land #lp-demo .dm-ch .yl-ln"); return !!l && getComputedStyle(l).strokeDashoffset === "0px"; }));
      ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close(); }
  });

  await run("fallback", async () => {
    for(const kind of ["syntax", "throw"]){ BREAK = kind; const p = await open();
      const s = await p.evaluate(() => { const C = document.getElementById("yd-login"); return { land: !!document.getElementById("yd-land"), card: !!C && C.parentNode === document.body, h: C && C.querySelector("#yd-h").tagName + ":" + C.querySelector("#yd-h").textContent, pos: C && getComputedStyle(C).position, btns: C && C.querySelectorAll("#yd-body button").length }; });
      ok("сломанная страница (" + kind + ") → обычная карточка входа по центру", !s.land && s.card && /^H1:(Вход в дневник|С возвращением|Ядро)$/.test(s.h) && s.pos === "fixed" && s.btns >= 1, s); await p.context().close(); }
    BREAK = false;
    const p = await open({ q: "?reg=" + "a".repeat(32) }); const s = await p.evaluate(() => ({ land: !!document.getElementById("yd-land") })); ok("анкета по ссылке: страницы о платформе нет", !s.land, s); ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  /* сборка 688: на yadro-dnevnik.ru — только окно входа (вариант 1 «Face ID главный»), страница о платформе — на about.yadro-dnevnik.ru */
  await run("yadro", async () => {
    for(const [w, th] of [[1300, "light"], [390, "light"], [390, "dark"]]){
      const p = await open({ plain: true, w, ls: { "bai-theme": th } }), k = w + " " + th + ": ";
      const s = await p.evaluate(() => { const C = document.getElementById("yd-login"), wh = C && C.querySelector("a.wh"), c = C && C.querySelector(".c");
        return { land: !!document.getElementById("yd-land"), card: !!C && C.parentNode === document.body, v1: !!c && c.classList.contains("v1"), h: C && C.querySelector("#yd-h").textContent,
          fld: !!C && !C.querySelector("#yd-em0") && !!C.querySelector("#yd-pk") && !!C.querySelector("#yd-mx"), wh: wh && wh.getAttribute("href"), inv: C && (C.querySelector("#yd-inv") || {}).textContent,
          br: !!C && !!C.querySelector(":scope > .br + .c") && /Ядро/.test(C.querySelector(".br").textContent) && !!C.querySelector(".br svg"), ya: !!C && /Яндекс/.test(C.textContent), whBtn: !!wh && !!wh.querySelector("i svg") && wh.getBoundingClientRect().height >= 40,
          sub: C && getComputedStyle(C.querySelector("#yd-sub")).display, over: document.documentElement.scrollWidth > innerWidth + 1, dk: !!C && C.classList.contains("dk") }; });
      ok(k + "страницы о платформе нет, окно входа по центру", !s.land && s.card, s);
      ok(k + "«Вход в дневник»: Face ID и MAX, поля почты нет (сборка 701), без серого подзаголовка", s.v1 && s.h === "Вход в дневник" && s.fld === true && s.sub === "none", s);
      ok(k + "внизу «Ввести код приглашения», под окном «Что такое Ядро» → about.yadro-dnevnik.ru", s.inv === "Ввести код приглашения" && s.wh === "https://about.yadro-dnevnik.ru", s);
      ok(k + "над окном знак и «Ядро», Яндекс ID нет, «Что такое Ядро» — кнопка", s.br && !s.ya && s.whBtn, s);
      ok(k + "тема и ширина", s.dk === (th === "dark") && !s.over, s);
      if(w === 1300){
        await shot(p, "yadro-login");
        await p.click("#yd-inv"); await p.waitForTimeout(200);
        ok("«Ввести код приглашения» → поле кода, заголовок шага в окне, знак «Ядро» над окном", await cnt(p, "#yd-login #yd-iv") === 1 && await p.evaluate(() => { const C = document.querySelector("#yd-login"), sub = C.querySelector("#yd-sub"); return getComputedStyle(C.querySelector("#yd-h")).display === "none" && /код/i.test(sub.textContent) && parseFloat(getComputedStyle(sub).fontSize) >= 20 && !!C.querySelector(".br"); }));
        await shot(p, "yadro-invite");
        await p.click("#yd-back"); await p.waitForTimeout(200);
        await p.click("#yd-mlt"); await p.waitForSelector("input#yd-em"); await p.fill("input#yd-em", "anna@yandex.ru"); await p.click("#yd-go"); await p.waitForTimeout(500);
        ok("«Прислать код» с почтой → запрос code_send с этой почтой, ответ сервера на экране", p.sent.some(b => b.a === "code_send" && b.email === "anna@yandex.ru") && /стенд|Если почта привязана/.test(await txt(p, "#yd-login .e") || ""), p.sent.map(b => b.a));
      }
      ok(k + "ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
    }
    let p = await open({ plain: true, q: "?invite=1" });
    ok("ссылка с витрины ?invite=1 → сразу шаг «Ввести код приглашения»", await cnt(p, "#yd-login #yd-iv") === 1 && !(await cnt(p, "#yd-land")), await txt(p, "#yd-sub")); await p.context().close();
    p = await open({ plain: true, ls: { "yd-pk-here": "u_x:abc" } });
    const s = await p.evaluate(() => { const C = document.getElementById("yd-login"); return { h: C.querySelector("#yd-h").textContent, fid: !!C.querySelector(".c > .fid + #yd-h") && !!C.querySelector(".fid svg"), pk: C.querySelector("#yd-pk") && C.querySelector("#yd-pk").className, or: (C.querySelector(".or") || {}).textContent }; });
    ok("ключ уже на устройстве → тот же экран (сборка 701): «Вход в дневник», главная кнопка Face ID", s.h === "Вход в дневник" && s.pk === "fb", s);
    await shot(p, "yadro-login-key"); await p.context().close();
  });

  await run("isolation", async () => {
    /* стили сайта под страницей не должны цеплять её элементы: все классы страницы — со своими приставками, и ни одно чужое правило с классом к ним не подходит */
    const p = await open({ ls: { "bai-motion": "off" } });
    const res = await p.evaluate(() => {
      const R = document.getElementById("yd-land"), card = document.getElementById("yd-login"), click = a => { const b = R.querySelector('#lp-demo [data-lp="' + a + '"]') || R.querySelector('[data-lp="' + a + '"]'); if(b) b.click(); };
      const rules = [];
      for(const sh of document.styleSheets){ if(sh.ownerNode && (sh.ownerNode.id === "landing-css" || R.contains(sh.ownerNode))) continue; let rs; try { rs = sh.cssRules; } catch(x) { continue; }
        const walk = list => { for(const r of list){ if(r.cssRules && r.cssRules.length && !r.selectorText){ walk(r.cssRules); continue; } if(r.selectorText && /[.\[]/.test(r.selectorText) && !/#yd-|:root\[data-motion|^:where\(/.test(r.selectorText)) rules.push(r.selectorText); } }; walk(rs); }
      const bad = new Set(), alien = new Set(); let els = 0;
      const scan = () => R.querySelectorAll("*").forEach(e => { if(card.contains(e)) return; els++;
        const cls = typeof e.className === "string" ? e.className : (e.className && e.className.baseVal) || ""; cls.split(/\s+/).filter(Boolean).forEach(c => { if(!/^(lp|dm|yl)-|^dm$/.test(c)) bad.add(c); });
        for(const sel of rules){ let m = false; try { m = e.matches(sel); } catch(x) {} if(m){ const parts = sel.split(",").map(x => x.trim()).filter(x => /[.\[]/.test(x) && (() => { try { return e.matches(x); } catch(z) { return false; } })()); if(parts.length) alien.add(parts.join(", ").slice(0, 80) + "  ←  " + e.tagName.toLowerCase() + "." + cls.trim().replace(/\s+/g, ".")); } } });
      scan();
      for(const [role, tabs] of [["st", ["ov", "sc", "gr", "hw"]], ["pa", ["kid", "pg"]], ["te", ["jr", "th"]]]){ click("role:" + role); for(const t of tabs){ click("tab:" + t); if(t === "ov") click("les:4"); if(t === "sc"){ click("day:4"); click("les:5"); } if(t === "gr" || t === "pg") click("subj:0"); if(t === "hw") click("hw:5"); if(t === "kid") R.querySelector(".dm-feed button.dm-like").click(); if(t === "jr"){ click("cell:me|6"); scan(); click("set:3"); click("cell:a|3"); click("set:н"); } if(t === "th") click("hadd"); scan(); } }
      click("faq:1"); scan();
      return { rules: rules.length, els, bad: [...bad], alien: [...alien].filter(x => !/^\[hidden\]|^label input:focus/.test(x)) };
    });
    ok("у всех классов страницы свои приставки", res.bad.length === 0, res.bad);
    ok("правила сайта с классами не подходят ни к одному элементу страницы (правил " + res.rules + ", проверок по " + res.els + " элементам)", res.alien.length === 0, res.alien.slice(0, 12));
    const tw = await p.evaluate(() => { const g = s => { const c = getComputedStyle(document.querySelector(s)); return c.fontWeight + "/" + c.fontVariationSettings + "/" + c.boxSizing; }; return [g("#yd-land .lp-ld"), g("#yd-land h1"), g("#yd-land .lp-f b"), g("#yd-land .lp-flow li > span:last-child"), g("#yd-login #yd-sub")]; });
    ok("толщина букв своя: текст 340, заголовок 400, выделенное 500", tw.join(" ") === "340/normal/border-box 400/normal/border-box 500/normal/border-box 340/normal/border-box 340/normal/border-box", tw);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("phone", async () => {
    /* наверху рядом: ноутбук (фото владельца) и телефон, оба листаются; уже 1240 — только ноутбук */
    const p = await open({ w: 1440, h: 900 }); await p.waitForTimeout(500);
    const m = await p.evaluate(() => { const v = document.querySelector("#yd-land .lp-mac-v"), r = v.getBoundingClientRect(), f = document.querySelector("#yd-land .lp-mac-f"), fr = f.getBoundingClientRect(), ph = document.getElementById("lp-phone"), pr = ph && ph.getBoundingClientRect(); return { img: f.complete && f.naturalWidth === 1118, inside: r.left > fr.left && r.right < fr.right && r.top > fr.top && r.bottom < fr.bottom, ph: !!ph && getComputedStyle(ph).display !== "none", side: !!pr && pr.left >= fr.right - 2, level: !!pr && Math.abs(pr.bottom - fr.bottom) < 60, w: Math.round(r.width) }; });
    ok("ноутбук с фото владельца и телефон рядом, на одном уровне", m.img && m.inside && m.ph && m.side && m.level && m.w > 780, m);
    const ph = () => p.evaluate(() => { const d = document.querySelector("#lp-phone .dm"), mm = d.querySelector(".dm-main"); return { tab: d.querySelector(".dm-nav .yl-on span").textContent, auto: d.classList.contains("yl-auto"), ox: mm.scrollWidth - mm.clientWidth, big: document.querySelector("#lp-demo .lp-mac .dm .dm-nav .yl-on span").textContent }; });
    await p.click("#lp-phone .dm-nav button:nth-child(3)"); await p.waitForTimeout(300); const c = await ph();
    ok("нажатие в телефоне: открылись «Оценки», ноутбук не тронут", c.tab === "Оценки" && !c.auto, c);
    const ox = []; for(const n of [1, 2, 3, 4]){ await p.click("#lp-phone .dm-nav button:nth-child(" + n + ")"); await p.waitForTimeout(150); ox.push((await ph()).ox); }
    ok("в телефоне нет горизонтальной прокрутки ни на одной вкладке", ox.every(x => x <= 0), ox);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
    const q = await open({ w: 1100, h: 800 }); ok("уже 1240 телефона нет, ноутбук на всю ширину", await q.evaluate(() => getComputedStyle(document.getElementById("lp-phone")).display === "none" && document.querySelector("#yd-land .lp-mac-v").getBoundingClientRect().width > 780)); await q.context().close();
    const r = await open({ w: 390, h: 760 }); const n = await r.evaluate(() => ({ f: getComputedStyle(document.querySelector("#yd-land .lp-mac-f")).display, ox: document.getElementById("yd-land").scrollWidth - document.getElementById("yd-land").clientWidth }));
    ok("на телефоне рамки ноутбука нет, пример во всю ширину", n.f === "none" && n.ox <= 0, n); await r.context().close();
  });

  await run("sizes", async () => {
    for(const [w, h, theme, tag] of [[390, 760, "light", "ph"], [390, 760, "dark", "ph-dk"], [820, 1000, "light", "tb"], [1300, 860, "dark", "pc-dk"]]){
      const p = await open({ w, h, dpr: w < 500 ? 2 : 1, touch: w < 900, ls: { "bai-theme": theme, "bai-motion": "off" } }); const bad = [];
      const chk = async n => { const o = await ox(p); if(o.some(x => x > 0)) bad.push(n + ":" + o.join("/")); };
      await chk("page"); await shot(p, tag + "-1-hero");
      for(const [role, tabs] of [["st", ["ov", "sc", "gr", "hw"]], ["pa", ["kid", "pg"]], ["te", ["jr", "th"]]]){ await lp(p, "role:" + role); for(const t of tabs){ await lp(p, "tab:" + t); if(t === "ov") await lp(p, "les:4"); if(t === "gr" || t === "pg") await lp(p, "subj:0"); await chk(role + "/" + t);
        await p.evaluate(() => { const R = document.getElementById("yd-land"), c = R.querySelector("#lp-win"); R.scrollTop = c.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 66; }); await p.waitForTimeout(120); await shot(p, tag + "-" + role + "-" + t); } }
      await lp(p, "role:te"); await lp(p, "tab:jr");
      if(w < 500){ const j = await p.evaluate(() => { const sc = document.querySelector("#yd-land #lp-demo .dm-jsc"), a = document.querySelector('#yd-land #lp-demo [data-b="ja-me"]').getBoundingClientRect(), f = document.querySelector('#yd-land #lp-demo [data-b="jf-me"]').getBoundingClientRect(), c = document.querySelector('#yd-land [data-lp="cell:me|6"]').getBoundingClientRect(), s = sc.getBoundingClientRect(); return { scrolled: sc.scrollLeft > 0, avg: a.left >= s.left && a.right <= s.right + 1, fin: f.right <= s.right + 1, last: c.right <= a.left + 1 && c.left >= s.left }; });
        ok(w + "×" + h + " " + theme + ": журнал на телефоне открыт на последних уроках, средний и итог видны", j.scrolled && j.avg && j.fin && j.last, j);
        await lp(p, "cell:me|6"); await p.evaluate(() => { document.querySelector("#yd-land #lp-demo .dm-jsc").scrollLeft = 0; }); await p.waitForTimeout(120); ok(w + "×" + h + " " + theme + ": сдвиг таблицы закрывает окошко оценки", await cnt(p, DM + ".dm-pop") === 0); await p.evaluate(() => { const sc = document.querySelector("#yd-land #lp-demo .dm-jsc"); sc.scrollLeft = sc.scrollWidth; }); await p.waitForTimeout(120); }
      await lp(p, "cell:me|6"); await p.waitForTimeout(150);
      const pin = await p.evaluate(() => { const e = document.querySelector("#yd-land #lp-demo .dm-pop"); if(!e) return false; const r = e.getBoundingClientRect(), m = document.querySelector("#yd-land #lp-demo .dm").getBoundingClientRect(); return r.left >= m.left - 1 && r.right <= m.right + 1 && r.top >= m.top && r.bottom <= m.bottom + 1; });
      await shot(p, tag + "-te-pop"); await lp(p, "set:5"); await p.waitForTimeout(150); await shot(p, tag + "-te-hint");
      const hintVis = await p.evaluate(() => { const e = document.querySelector("#yd-land #lp-demo .dm-hint"), r = e.getBoundingClientRect(); return !e.hidden && r.bottom <= window.innerHeight + 1 && r.top > 0; });
      for(const id of ["about", "start", "faq", "schools"]){ await p.evaluate(id => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-" + id); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 70; }, id); await p.waitForTimeout(120); if(id === "faq") await lp(p, "faq:1"); await p.waitForTimeout(80); await shot(p, tag + "-z-" + id); }
      await chk("end");
      const navTxt = await p.evaluate(() => { const b = [...document.querySelectorAll("#yd-land #lp-demo .dm-nav button span")]; return b.every(s => s.scrollWidth <= s.parentNode.clientWidth + 1); });
      ok(w + "×" + h + " " + theme + ": нигде нет горизонтальной прокрутки", bad.length === 0, bad);
      ok(w + "×" + h + " " + theme + ": окошко оценки внутри примера, подсказка видна на экране", pin && hintVis, [pin, hintVis]);
      ok(w + "×" + h + " " + theme + ": подписи вкладок помещаются", navTxt);
      ok(w + "×" + h + " " + theme + ": ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close(); }
  });

  await br.close(); srv.close();
  console.log("\nИТОГО: " + (total - fails) + " из " + total + (fails ? " — ЕСТЬ ОШИБКИ: " + fails : " — всё в порядке"));
  process.exit(fails ? 1 : 0);
})();

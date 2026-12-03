/* Проверка страницы входа (без входа открывается страница о платформе) на стенде: сборка, все нажатия, три роли примера и связи
   между ними, формы (сервер подменён), темы, выключенные анимации, запасной вариант, телефон и планшет, чужие стили.
   Сеть наружу закрыта, сервер не трогается. Снимки экранов — в папку (по умолчанию во временную).
   Запуск из корня репозитория: node tools/landing-check.js [папка для снимков] [only=имя_блока]
   Блоки: base links student teacher parent page tour motion fallback isolation sizes.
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
  const url = "http://127.0.0.1:" + srv.address().port + "/";
  const br = await pw.chromium.launch();
  const open = async o => { o = o || {}; const ctx = await br.newContext({ viewport: { width: o.w || 1300, height: o.h || 860 }, deviceScaleFactor: o.dpr || 1, reducedMotion: o.reduce ? "reduce" : "no-preference", colorScheme: "light", hasTouch: !!o.touch }); const p = await ctx.newPage(); p.errs = []; p.sent = [];
    p.on("pageerror", x => p.errs.push(x.message.slice(0, 200)));
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = r.request().url();
      if(/fonts\.googleapis\.com/.test(u)) return FD && FI ? r.fulfill({ status: 200, contentType: "text/css", body: FCSS }) : r.abort();
      const m = u.match(/fonts\.gstatic\.com\/local\/([ui])\/(.+\.woff2)$/); if(m && FD && FI) return r.fulfill({ status: 200, contentType: "font/woff2", headers: { "Access-Control-Allow-Origin": "*" }, body: fs.readFileSync(path.join(m[1] === "u" ? FD : FI, m[2])) });
      if(/d4emaagg63hplr8c38ok/.test(u)){ let b = {}; try { b = JSON.parse(r.request().postData() || "{}"); } catch(e) {} p.sent.push(b); return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(b.a === "support_send" ? { ok: true, id: "x" } : { ok: false, error: "стенд" }) }); }
      return r.abort(); });
    if(o.ls) await p.addInitScript(ls => { try { for(const k in ls) localStorage.setItem(k, ls[k]); } catch(e) {} }, o.ls);
    await p.goto(url + (o.q || "")); await p.waitForTimeout(o.wait || 1500); await p.evaluate(() => document.fonts.ready); return p; };
  const L = "#yd-land ";
  const lp = (p, a) => p.evaluate(a => { const b = document.querySelector('#yd-land [data-lp="' + a + '"]'); if(!b) throw new Error("нет кнопки " + a); b.click(); }, a);
  const st = p => p.evaluate(() => { const d = document.querySelector("#yd-land .dm"), r = document.querySelector("#yd-land .dm-roles .yl-on"), n = d.querySelector(".dm-nav .yl-on span"); return { role: r && r.textContent, tab: n && n.textContent, tabs: d.querySelectorAll(".dm-nav button").length, auto: d.classList.contains("yl-auto"), open: d.querySelectorAll(".dm-body .yl-open").length }; });
  const txt = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);
  const cnt = (p, sel) => p.evaluate(s => document.querySelectorAll(s).length, sel);
  const ox = p => p.evaluate(() => { const r = document.getElementById("yd-land"), d = r.querySelector(".dm"); return [r.scrollWidth - r.clientWidth, d.scrollWidth - d.clientWidth]; });
  const shot = (p, name, full) => p.screenshot({ path: path.join(OUT, name + ".png"), fullPage: false });
  const run = async (name, fn) => { if(ONLY && ONLY !== name) return; console.log("\n[" + name + "]"); try { await fn(); } catch(e) { ok(name + ": блок дошёл до конца", false, String(e.message || e).slice(0, 300)); } };

  await run("base", async () => {
    const p = await open({ dpr: 2 });
    const s = await p.evaluate(() => { const R = document.getElementById("yd-land"); return R ? { card: !!R.querySelector("#lp-login #yd-login .c #yd-body button"), h1: R.querySelector("h1").textContent, nav: R.querySelectorAll(".lp-nav button").length, feats: R.querySelectorAll(".lp-f").length, steps: R.querySelectorAll(".lp-st li").length, faq: R.querySelectorAll(".lp-q").length, th: R.querySelector('[data-lp="theme"]').getAttribute("aria-label"), h2: [...R.querySelectorAll(".lp-sec h2")].map(x => x.textContent), caps: [...R.querySelectorAll("main *")].filter(e => getComputedStyle(e).textTransform === "uppercase" && e.children.length === 0 && e.textContent.trim()).length } : null; });
    ok("страница собралась вокруг карточки входа", !!s && s.card, s);
    ok("заголовок без лозунга", s.h1 === "Электронный дневник школы", s.h1);
    ok("разделы на месте", s.nav === 6 && s.feats === 8 && s.steps === 4 && s.faq === 6, [s.nav, s.feats, s.steps, s.faq]);
    ok("заголовки разделов", s.h2.join("|") === "Что внутри|Пример|Как получить доступ|Вопросы|Другим школам|Контакты", s.h2);
    ok("нет подписей ЗАГЛАВНЫМИ", s.caps === 0, s.caps);
    ok("у кнопки темы есть подпись", /тему/.test(s.th || ""), s.th);
    ok("горизонтальной прокрутки нет", (await ox(p)).every(x => x <= 0), await ox(p));
    await shot(p, "pc-1-hero");
    for(const [id, n] of [["about", "pc-2-about"], ["win", "pc-3-demo"], ["start", "pc-4-start"], ["faq", "pc-5-faq"], ["contacts", "pc-6-end"]]){ await p.evaluate(id => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-" + id); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 80; }, id); await p.waitForTimeout(500); await shot(p, n); }
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("links", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:now"); let s = await st(p); ok("«Урок сейчас» → ученик, Главное, раскрыт текущий урок", s.role === "Ученик" && s.tab === "Главное" && s.open === 1 && await cnt(p, L + '.dm-l.yl-open[data-i="4"]') === 1, s);
    ok("после нажатия пример на экране", await p.evaluate(() => { const R = document.getElementById("yd-land"), c = R.querySelector("#lp-win").getBoundingClientRect(); return c.top > 40 && c.top < 200; }));
    await lp(p, "show:sub"); s = await st(p); const sub = await txt(p, L + ".dm-l.yl-open"); ok("«Замены» → Расписание, раскрыт заменённый урок", s.tab === "Расписание" && /Замена/.test(sub) && /Было: Английский язык/.test(sub) && /Информатика/.test(sub), [s, sub]);
    await lp(p, "show:avg"); s = await st(p); ok("«Оценки» → раскрыта алгебра с графиком", s.tab === "Оценки" && await cnt(p, L + ".dm-gr.yl-open .dm-ch") === 1 && /Алгебра/.test(await txt(p, L + ".dm-gr.yl-open .dm-gn")), s);
    await lp(p, "show:hw"); s = await st(p); ok("«Домашка» → список заданий", s.tab === "Домашка" && await cnt(p, L + ".dm-hw") === 9, [s, await cnt(p, L + ".dm-hw")]);
    await lp(p, "show:mon"); s = await st(p); ok("«Тесты» → Мониторинг", s.tab === "Мониторинг" && await cnt(p, L + ".dm-tl button") === 6, s);
    await lp(p, "show:par"); s = await st(p); ok("«Родитель» → роль родителя, две вкладки, двое детей", s.role === "Родитель" && s.tabs === 2 && await cnt(p, L + ".dm-kd") === 2, s);
    await lp(p, "show:jr"); s = await st(p); ok("«Журнал» → роль учителя, 8 учеников, 7 столбцов", s.role === "Учитель" && s.tab === "Журнал" && await cnt(p, L + ".dm-jt tbody tr") === 8 && await cnt(p, L + ".dm-jt tbody tr:first-child .dm-jb") === 7, s);
    await lp(p, "show:pk"); await p.waitForTimeout(300); ok("«Вход без пароля» → наверх к карточке входа", await p.evaluate(() => document.getElementById("yd-land").scrollTop === 0 && document.querySelector("#yd-login .c").classList.contains("lp-hl")));
    await lp(p, "see:pa"); await p.waitForTimeout(300); s = await st(p); ok("кнопка «у родителя» наверху → роль родителя и прокрутка к примеру", s.role === "Родитель" && await p.evaluate(() => document.getElementById("yd-land").scrollTop > 300), s);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("student", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:hw");
    ok("домашка: счётчики до нажатия", await txt(p, L + '[data-b="h1"]') === "3" && await txt(p, L + '[data-b="h2"]') === "3 из 7", [await txt(p, L + '[data-b="h1"]'), await txt(p, L + '[data-b="h2"]')]);
    ok("домашка: несданное в срок стоит первым под своим заголовком", await txt(p, L + ".dm-hwc h5") === "Не сдано в срок" && await p.evaluate(() => document.querySelector("#yd-land .dm-hwc h5").nextElementSibling.getAttribute("data-id")) === "1" && /срок был ср, 14 окт/.test(await txt(p, L + '.dm-hw[data-id="1"]')));
    await lp(p, "hw:5"); ok("отметил алгебру: галочка, счётчики 2 и 4 из 7", await p.evaluate(() => document.querySelector('#yd-land .dm-hw[data-id="5"] .dm-ck').getAttribute("aria-checked")) === "true" && await txt(p, L + '[data-b="h1"]') === "2" && await txt(p, L + '[data-b="h2"]') === "4 из 7", [await txt(p, L + '[data-b="h1"]'), await txt(p, L + '[data-b="h2"]')]);
    await lp(p, "hw:1"); ok("сделал несданное: зачёркнуто и посчитано", await cnt(p, L + '.dm-hw.yl-done[data-id="1"]') === 1 && await txt(p, L + '[data-b="h2"]') === "5 из 7");
    await lp(p, "tab:ov"); const chips = await txt(p, L + ".dm-chips"), wk = await txt(p, L + ".dm-wk"); ok("главное: «ДЗ на завтра» и «домашек сделано» пересчитались", /2ДЗ на завтра/.test(chips) && /5 из 7домашек сделано/.test(wk), [chips, wk]);
    ok("главное: следующий урок — замена", /Информатика.*замена/.test(await txt(p, L + '[data-b="n2"]')), await txt(p, L + '[data-b="n2"]'));
    ok("главное: новые оценки, три с меткой «новая»", await cnt(p, L + ".dm-feed .dm-fr") === 5 && await cnt(p, L + ".dm-feed .dm-nw") === 3, [await cnt(p, L + ".dm-feed .dm-fr"), await cnt(p, L + ".dm-feed .dm-nw")]);
    ok("главное: неделя 9 оценок, средний 8,30 и 7,92", /9оценок за 7 дней/.test(wk) && /8,30/.test(wk) && /7,92/.test(wk), wk);
    await lp(p, "tab:sc"); await lp(p, "day:4"); const fri = await txt(p, L + ".dm-dl"); ok("расписание: в пятницу отмена последнего урока", /Пятница, 16 октября/.test(fri) && /Отмена/.test(fri) && await cnt(p, L + ".dm-dl .dm-l.yl-off") === 1, fri.slice(0, 80));
    await lp(p, "les:5"); ok("отменённый урок: «Урок убрали из расписания»", /Урок убрали из расписания/.test(await txt(p, L + ".dm-l.yl-open")));
    await lp(p, "tab:gr"); await lp(p, "subj:6"); ok("оценки: у русского плохая оценка выделена, итог 6", await cnt(p, L + '.dm-gr[data-i="6"] .dm-m.yl-low') === 1 && await txt(p, L + '.dm-gr[data-i="6"] .dm-gf') === "6", await txt(p, L + '.dm-gr[data-i="6"] .dm-gf'));
    await lp(p, "tab:mn"); await lp(p, "test:1"); ok("мониторинг: выбран тест «Степени», 19 из 30", /Степени/.test(await txt(p, L + '[data-b="det"]')) && /не хватило 3 баллов/.test(await txt(p, L + '[data-b="det"]')), (await txt(p, L + '[data-b="det"]')).slice(0, 60));
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("teacher", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:jr");
    ok("журнал: цифры класса и средний ученика", await txt(p, L + '[data-b="ja-me"]') === "7,78" && await txt(p, L + '[data-b="jf-me"]') === "8" && await txt(p, L + '[data-b="j3"]') === "1", [await txt(p, L + '[data-b="j1"]'), await txt(p, L + '[data-b="j2"]'), await txt(p, L + '[data-b="j3"]'), await txt(p, L + '[data-b="ja-me"]')]);
    await lp(p, "cell:me|6"); let pop = await p.evaluate(() => { const e = document.querySelector("#yd-land .dm-pop"); if(!e) return null; const r = e.getBoundingClientRect(), m = document.querySelector("#yd-land .dm").getBoundingClientRect(); return { n: e.querySelectorAll("button").length, on: (e.querySelector(".yl-on") || {}).textContent, head: e.querySelector("p").textContent, inside: r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom, focus: e.contains(document.activeElement) }; });
    ok("клетка → окошко с оценками у клетки", pop && pop.n === 12 && pop.on === "9" && /Климов М\./.test(pop.head) && pop.inside && pop.focus, pop);
    await shot(p, "pc-jr-pop");
    await lp(p, "set:10");
    ok("поставил 10: клетка, средний 7,89, окошко закрылось", await txt(p, L + '[data-lp="cell:me|6"]') === "10" && await txt(p, L + '[data-b="ja-me"]') === "7,89" && await cnt(p, L + ".dm-pop") === 0, [await txt(p, L + '[data-lp="cell:me|6"]'), await txt(p, L + '[data-b="ja-me"]')]);
    ok("подсказка «уже в дневнике Миши»", /Оценка 10 уже в дневнике Миши/.test(await txt(p, L + ".dm-hint") || ""), await txt(p, L + ".dm-hint"));
    await shot(p, "pc-jr-hint");
    await lp(p, "jump:ov"); let s = await st(p); const f0 = await txt(p, L + ".dm-feed .dm-fr");
    ok("«Открыть как ученик» → главное ученика, первая в ленте — новая 10 по алгебре", s.role === "Ученик" && s.tab === "Главное" && /^10Алгебра/.test(f0) && /новая/.test(f0), [s, f0]);
    ok("в уроке алгебры сегодня стоит 10", await txt(p, L + '.dm-l[data-i="4"] .dm-g') === "10");
    ok("подсказка убрана", await p.evaluate(() => document.querySelector("#yd-land .dm-hint").hidden));
    await lp(p, "tab:gr"); ok("оценки ученика: алгебра 7,89", /7,89/.test(await txt(p, L + '.dm-gr[data-i="0"] .dm-ga')), await txt(p, L + '.dm-gr[data-i="0"] .dm-ga'));
    await lp(p, "role:pa"); ok("родитель видит ту же 10 в оценках за неделю", /^10Алгебра/.test(await txt(p, L + ".dm-feed .dm-fr")));
    await lp(p, "role:te");
    await lp(p, "cell:a|3"); await lp(p, "set:н"); ok("«н» ставится и в средний не идёт", await txt(p, L + '[data-lp="cell:a|3"]') === "н" && await txt(p, L + '[data-b="ja-a"]') === "7,29", await txt(p, L + '[data-b="ja-a"]'));
    await lp(p, "cell:v|1"); await lp(p, "set:3"); ok("плохая оценка выделена, средний пересчитан", await cnt(p, L + '[data-lp="cell:v|1"].yl-low') === 1 && await txt(p, L + '[data-b="ja-v"]') === "5,00", await txt(p, L + '[data-b="ja-v"]'));
    await lp(p, "cell:b|0"); await lp(p, "set:x"); ok("оценку можно убрать", await txt(p, L + '[data-lp="cell:b|0"]') === "" && await cnt(p, L + '[data-lp="cell:b|0"].yl-empty') === 1);
    await lp(p, "cell:s|6"); await p.keyboard.press("Escape"); ok("Escape закрывает окошко и возвращает фокус в клетку", await cnt(p, L + ".dm-pop") === 0 && await p.evaluate(() => document.activeElement.getAttribute("data-lp")) === "cell:s|6");
    await lp(p, "cell:s|6"); await p.mouse.click(40, 300); ok("нажатие мимо закрывает окошко", await cnt(p, L + ".dm-pop") === 0);
    await p.fill(L + '[data-b="jq"]', "лап"); ok("поиск: «лап» → одна строка", await p.evaluate(() => [...document.querySelectorAll("#yd-land .dm-jt tbody tr")].filter(r => !r.hidden).map(r => r.querySelector(".yl-nm").textContent).join("|")) === "6Лаптева Н.");
    await p.fill(L + '[data-b="jq"]', "ъъъ"); ok("поиск: никого → сообщение", await p.evaluate(() => !document.querySelector('#yd-land [data-b="jnone"]').hidden && getComputedStyle(document.querySelector('#yd-land [data-b="jnone"]')).display !== "none"));
    await p.fill(L + '[data-b="jq"]', ""); ok("поиск очищен → все 8", await p.evaluate(() => [...document.querySelectorAll("#yd-land .dm-jt tbody tr")].filter(r => !r.hidden).length) === 8);
    /* домашка учителя */
    await lp(p, "tab:th"); ok("домашка учителя: два задания уже есть", await cnt(p, L + ".dm-tr") === 2);
    await lp(p, "hadd"); ok("пустое задание не задаётся", /Напишите, что задать/.test(await txt(p, L + '[data-b="he"]')) && await cnt(p, L + ".dm-tr") === 2);
    await lp(p, "hs:geo"); await lp(p, "hd:19"); await p.fill(L + '[data-b="ht"]', '№ 101 <img src=x onerror="window.__xss=1"> и 102'); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    const tr = await txt(p, L + ".dm-tr"); ok("задал клавишей Enter: строка сверху, текст как текст", await cnt(p, L + ".dm-tr") === 3 && /^Геометрия№ 101 <img/.test(tr) && /сдать пн, 19 окт, задано сегодня/.test(tr) && await cnt(p, L + ".dm-tr img") === 0 && !(await p.evaluate(() => window.__xss)), tr);
    ok("подсказка «уже у учеников»", /Задание уже у учеников 8 «А»/.test(await txt(p, L + ".dm-hint") || ""));
    await shot(p, "pc-th");
    await lp(p, "jump:hw"); s = await st(p); const nw = await txt(p, L + ".dm-hw:has(.dm-nw)");
    ok("у ученика в «Домашке» новое задание с меткой", s.role === "Ученик" && s.tab === "Домашка" && await cnt(p, L + ".dm-hw") === 10 && /Геометрия.*новое.*№ 101/.test(nw || ""), [s, nw]);
    await shot(p, "pc-hw-new");
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("parent", async () => {
    const p = await open({ ls: { "bai-motion": "off" } });
    await lp(p, "show:par");
    const k4 = await txt(p, L + ".dm-k4"); ok("родитель: цифры Миши", /7,92/.test(k4) && /37оценок/.test(k4) && /1просрочено домашки/.test(k4) && /5 днейдо контрольной по физике/.test(k4), k4);
    ok("родитель: оценки за неделю с сердечками, предметы от слабых", await cnt(p, L + ".dm-feed button.dm-like") === 6 && /^Русский язык/.test(await txt(p, L + ".dm-ps button")), await txt(p, L + ".dm-ps button"));
    await shot(p, "pc-parent");
    const key = await p.evaluate(() => document.querySelector("#yd-land .dm-feed button.dm-like").getAttribute("data-lp"));
    await lp(p, key); ok("сердечко поставлено", await p.evaluate(k => { const b = document.querySelector('#yd-land [data-lp="' + k + '"]'); return b.classList.contains("yl-on") && b.getAttribute("aria-pressed") === "true" && b.getAttribute("data-tip") === "Вы отметили"; }, key));
    ok("подсказка «Миша увидит сердечко»", /Миша увидит сердечко/.test(await txt(p, L + ".dm-hint") || ""));
    await lp(p, "jump:ov"); ok("ученик видит сердечко у этой оценки", await cnt(p, L + ".dm-feed .dm-fr:first-child span.dm-like.yl-on") === 1 && await cnt(p, L + ".dm-feed .dm-like") === 1);
    await shot(p, "pc-student-heart");
    await lp(p, "role:pa"); ok("у родителя сердечко осталось", await cnt(p, L + ".dm-feed button.dm-like.yl-on") === 1);
    await lp(p, key); ok("сердечко можно снять", await cnt(p, L + ".dm-feed button.dm-like.yl-on") === 0 && await p.evaluate(() => document.querySelector("#yd-land .dm-hint").hidden));
    await lp(p, "kid:1"); const k2 = await txt(p, L + ".dm-k4"); ok("второй ребёнок: свои цифры", /17оценок/.test(k2) && /0просрочено/.test(k2) && /4 днядо контрольной по математике/.test(k2) && await cnt(p, L + ".dm-kd.yl-on") === 1 && /Аня/.test(await txt(p, L + ".dm-kd.yl-on")), k2);
    await lp(p, "psubj:3"); let s = await st(p); ok("предмет из списка → «Оценки» ребёнка, предмет раскрыт", s.tab === "Оценки" && await cnt(p, L + ".dm-gr") === 5 && /Математика/.test(await txt(p, L + ".dm-gr.yl-open .dm-gn")) && /Аня, 5 «Б»/.test(await txt(p, L + ".dm-ey")), [s, await txt(p, L + ".dm-ey")]);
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
    ok("…страница наверху, поле в фокусе", inv.y === 0 && inv.inp && inv.focus === "yd-iv", inv);
    await p.click("#yd-back"); await p.click("#yd-em"); await p.waitForTimeout(200); ok("«Код на почту» внутри страницы работает", await cnt(p, "#yd-login input[type=email]") === 1); await p.click("#yd-back");
    /* тема */
    const th = () => p.evaluate(() => ({ root: document.getElementById("yd-land").classList.contains("yl-dk"), card: document.getElementById("yd-login").classList.contains("dk"), dm: document.querySelector("#yd-land .dm").classList.contains("yl-dk"), attr: document.documentElement.getAttribute("data-theme"), ls: localStorage.getItem("bai-theme"), tip: document.querySelector('#yd-land [data-lp="theme"]').getAttribute("data-tip") }));
    await lp(p, "theme"); let t = await th(); ok("тема: тёмная везде и запомнена", t.root && t.card && t.dm && t.attr === "dark" && t.ls === "dark" && t.tip === "Светлая тема", t);
    await shot(p, "pc-dark-hero");
    await lp(p, "form:school"); await p.waitForTimeout(150); ok("форма заявки открылась тёмной", await p.evaluate(() => document.getElementById("yd-sup").classList.contains("dk")));
    await p.click("#yd-sup-go"); const e1 = await p.textContent("#yd-sup-e"); await p.fill("#yd-sup-s", "Гимназия № 5, Казань"); await p.fill("#yd-sup-c", "school@example.ru"); await p.click("#yd-sup-go"); await p.waitForTimeout(400);
    const snt = p.sent.filter(x => x.a === "support_send")[0]; ok("заявка школы: проверка поля и отправка", /какая школа/.test(e1) && snt && /^Заявка от школы: Гимназия № 5, Казань\./.test(snt.text) && snt.topic === "Другое" && /Заявка получена/.test(await p.textContent("#yd-sup h1")), [e1, snt]);
    await p.click("#yd-sup-x2");
    await lp(p, "theme"); t = await th(); ok("тема: обратно светлая", !t.root && !t.card && !t.dm && t.attr === "light" && t.ls === "light", t);
    /* шапка: переходы и подсветка раздела */
    const nav = []; for(const id of ["about", "demo", "start", "faq", "schools", "contacts"]){ await lp(p, "to:" + id); await p.waitForTimeout(250); nav.push(await p.evaluate(() => { const R = document.getElementById("yd-land"), on = R.querySelector(".lp-nav .yl-on"); return [Math.round(R.scrollTop), on && on.textContent]; })); }
    ok("шапка: разделы по порядку, активный пункт совпадает", nav.every((x, i) => i === 0 || x[0] >= nav[i - 1][0]) && nav.map(x => x[1]).join("|") === "Что внутри|Пример|Доступ|Вопросы|Школам|Контакты", nav);
    await p.click(L + '.lp-hd [data-lp="to:login"]'); await p.waitForTimeout(200); ok("«Войти» в шапке → наверх, фокус в карточке", await p.evaluate(() => document.getElementById("yd-land").scrollTop === 0 && document.getElementById("yd-login").contains(document.activeElement)));
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("tour", async () => {
    const p = await open(); const r = {};
    r.before = await st(p); await lp(p, "to:demo"); await p.waitForTimeout(1600); r.t0 = await st(p);
    await p.waitForTimeout(2700); r.t3 = await st(p); await p.waitForTimeout(4200); r.t7 = await st(p); await shot(p, "pc-tour-sc"); await p.waitForTimeout(2400); r.t10 = await st(p); await shot(p, "pc-tour-fri");
    ok("автопоказ: не идёт, пока пример не на экране", !r.before.auto, r.before);
    ok("автопоказ: начался, раскрыл урок, перешёл на «Расписание»", r.t0.auto && r.t0.tab === "Главное" && r.t3.open === 1 && r.t7.tab === "Расписание", [r.t0, r.t3, r.t7]);
    ok("автопоказ: в расписании открыл пятницу с отменой", /Пятница/.test(await txt(p, L + ".dm-dl h4")), await txt(p, L + ".dm-dl h4"));
    await p.mouse.click(700, 420); await p.waitForTimeout(300); const a = await st(p); await p.waitForTimeout(7500); const b = await st(p);
    ok("автопоказ: после нажатия остановился", !a.auto && !b.auto && a.tab === b.tab, [a, b]);
    ok("часы примера идут", /до конца \d+ мин/.test(await txt(p, L + '[data-b="s1"]')), await txt(p, L + '[data-b="s1"]'));
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("motion", async () => {
    for(const [nm, o] of [["выключены на сайте", { ls: { "bai-motion": "off" } }], ["«меньше движения» в системе", { reduce: true }]]){
      const p = await open(o); await lp(p, "to:demo"); await p.waitForTimeout(7500); const s = await st(p);
      const an = await p.evaluate(() => { const g = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).animationName + "/" + getComputedStyle(e).transitionDuration : null; }; document.querySelector('#yd-land [data-lp="show:avg"]').click(); return [g("#yd-land .dm-scr"), g("#yd-land .dm-dot"), g("#yd-land .lp-btn"), g("#yd-land .dm-ch .yl-ln")]; });
      ok("анимации " + nm + ": автопоказа нет, ничего не движется", !s.auto && s.tab === "Главное" && s.open === 0 && an.every(x => x === "none/0s"), [s, an]);
      ok("график виден сразу", await p.evaluate(() => { const l = document.querySelector("#yd-land .dm-ch .yl-ln"); return !!l && getComputedStyle(l).strokeDashoffset === "0px"; }));
      ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close(); }
  });

  await run("fallback", async () => {
    for(const kind of ["syntax", "throw"]){ BREAK = kind; const p = await open();
      const s = await p.evaluate(() => { const C = document.getElementById("yd-login"); return { land: !!document.getElementById("yd-land"), card: !!C && C.parentNode === document.body, h: C && C.querySelector("#yd-h").tagName + ":" + C.querySelector("#yd-h").textContent, pos: C && getComputedStyle(C).position, btns: C && C.querySelectorAll("#yd-body button").length }; });
      ok("сломанная страница (" + kind + ") → обычная карточка входа по центру", !s.land && s.card && s.h === "H1:Ядро" && s.pos === "fixed" && s.btns >= 1, s); await p.context().close(); }
    BREAK = false;
    const p = await open({ q: "?reg=" + "a".repeat(32) }); const s = await p.evaluate(() => ({ land: !!document.getElementById("yd-land") })); ok("анкета по ссылке: страницы о платформе нет", !s.land, s); ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("isolation", async () => {
    /* стили сайта под страницей не должны цеплять её элементы: все классы страницы — со своими приставками, и ни одно чужое правило с классом к ним не подходит */
    const p = await open({ ls: { "bai-motion": "off" } });
    const res = await p.evaluate(() => {
      const R = document.getElementById("yd-land"), card = document.getElementById("yd-login"), click = a => { const b = R.querySelector('[data-lp="' + a + '"]'); if(b) b.click(); };
      const rules = [];
      for(const sh of document.styleSheets){ if(sh.ownerNode && (sh.ownerNode.id === "landing-css" || R.contains(sh.ownerNode))) continue; let rs; try { rs = sh.cssRules; } catch(x) { continue; }
        const walk = list => { for(const r of list){ if(r.cssRules && r.cssRules.length && !r.selectorText){ walk(r.cssRules); continue; } if(r.selectorText && /[.\[]/.test(r.selectorText) && !/#yd-|:root\[data-motion|^:where\(/.test(r.selectorText)) rules.push(r.selectorText); } }; walk(rs); }
      const bad = new Set(), alien = new Set(); let els = 0;
      const scan = () => R.querySelectorAll("*").forEach(e => { if(card.contains(e)) return; els++;
        const cls = typeof e.className === "string" ? e.className : (e.className && e.className.baseVal) || ""; cls.split(/\s+/).filter(Boolean).forEach(c => { if(!/^(lp|dm|yl)-|^dm$/.test(c)) bad.add(c); });
        for(const sel of rules){ let m = false; try { m = e.matches(sel); } catch(x) {} if(m){ const parts = sel.split(",").map(x => x.trim()).filter(x => /[.\[]/.test(x) && (() => { try { return e.matches(x); } catch(z) { return false; } })()); if(parts.length) alien.add(parts.join(", ").slice(0, 80) + "  ←  " + e.tagName.toLowerCase() + "." + cls.trim().replace(/\s+/g, ".")); } } });
      scan();
      for(const [role, tabs] of [["st", ["ov", "sc", "gr", "hw", "mn"]], ["pa", ["kid", "pg"]], ["te", ["jr", "th"]]]){ click("role:" + role); for(const t of tabs){ click("tab:" + t); if(t === "ov") click("les:4"); if(t === "sc"){ click("day:4"); click("les:5"); } if(t === "gr" || t === "pg") click("subj:0"); if(t === "hw") click("hw:5"); if(t === "kid") R.querySelector(".dm-feed button.dm-like").click(); if(t === "jr"){ click("cell:me|6"); scan(); click("set:3"); click("cell:a|3"); click("set:н"); } if(t === "th") click("hadd"); scan(); } }
      click("faq:1"); scan();
      return { rules: rules.length, els, bad: [...bad], alien: [...alien].filter(x => !/^\[hidden\]|^label input:focus/.test(x)) };
    });
    ok("у всех классов страницы свои приставки", res.bad.length === 0, res.bad);
    ok("правила сайта с классами не подходят ни к одному элементу страницы (правил " + res.rules + ", проверок по " + res.els + " элементам)", res.alien.length === 0, res.alien.slice(0, 12));
    const tw = await p.evaluate(() => { const g = s => { const c = getComputedStyle(document.querySelector(s)); return c.fontWeight + "/" + c.fontVariationSettings + "/" + c.boxSizing; }; return [g("#yd-land .lp-ld"), g("#yd-land h1"), g("#yd-land .lp-f b"), g("#yd-land .lp-st span"), g("#yd-login #yd-sub")]; });
    ok("толщина букв своя: текст 340, заголовок 400, выделенное 500", tw.join(" ") === "340/normal/border-box 400/normal/border-box 500/normal/border-box 340/normal/border-box 340/normal/border-box", tw);
    ok("ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close();
  });

  await run("sizes", async () => {
    for(const [w, h, theme, tag] of [[390, 760, "light", "ph"], [390, 760, "dark", "ph-dk"], [820, 1000, "light", "tb"], [1300, 860, "dark", "pc-dk"]]){
      const p = await open({ w, h, dpr: w < 500 ? 2 : 1, touch: w < 900, ls: { "bai-theme": theme, "bai-motion": "off" } }); const bad = [];
      const chk = async n => { const o = await ox(p); if(o.some(x => x > 0)) bad.push(n + ":" + o.join("/")); };
      await chk("page"); await shot(p, tag + "-1-hero");
      for(const [role, tabs] of [["st", ["ov", "sc", "gr", "hw", "mn"]], ["pa", ["kid", "pg"]], ["te", ["jr", "th"]]]){ await lp(p, "role:" + role); for(const t of tabs){ await lp(p, "tab:" + t); if(t === "ov") await lp(p, "les:4"); if(t === "gr" || t === "pg") await lp(p, "subj:0"); await chk(role + "/" + t);
        await p.evaluate(() => { const R = document.getElementById("yd-land"), c = R.querySelector("#lp-win"); R.scrollTop = c.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 66; }); await p.waitForTimeout(120); await shot(p, tag + "-" + role + "-" + t); } }
      await lp(p, "role:te"); await lp(p, "tab:jr");
      if(w < 500){ const j = await p.evaluate(() => { const sc = document.querySelector("#yd-land .dm-jsc"), a = document.querySelector('#yd-land [data-b="ja-me"]').getBoundingClientRect(), f = document.querySelector('#yd-land [data-b="jf-me"]').getBoundingClientRect(), c = document.querySelector('#yd-land [data-lp="cell:me|6"]').getBoundingClientRect(), s = sc.getBoundingClientRect(); return { scrolled: sc.scrollLeft > 0, avg: a.left >= s.left && a.right <= s.right + 1, fin: f.right <= s.right + 1, last: c.right <= a.left + 1 && c.left >= s.left }; });
        ok(w + "×" + h + " " + theme + ": журнал на телефоне открыт на последних уроках, средний и итог видны", j.scrolled && j.avg && j.fin && j.last, j);
        await lp(p, "cell:me|6"); await p.evaluate(() => { document.querySelector("#yd-land .dm-jsc").scrollLeft = 0; }); await p.waitForTimeout(120); ok(w + "×" + h + " " + theme + ": сдвиг таблицы закрывает окошко оценки", await cnt(p, L + ".dm-pop") === 0); await p.evaluate(() => { const sc = document.querySelector("#yd-land .dm-jsc"); sc.scrollLeft = sc.scrollWidth; }); await p.waitForTimeout(120); }
      await lp(p, "cell:me|6"); await p.waitForTimeout(150);
      const pin = await p.evaluate(() => { const e = document.querySelector("#yd-land .dm-pop"); if(!e) return false; const r = e.getBoundingClientRect(), m = document.querySelector("#yd-land .dm").getBoundingClientRect(); return r.left >= m.left - 1 && r.right <= m.right + 1 && r.top >= m.top && r.bottom <= m.bottom + 1; });
      await shot(p, tag + "-te-pop"); await lp(p, "set:10"); await p.waitForTimeout(150); await shot(p, tag + "-te-hint");
      const hintVis = await p.evaluate(() => { const e = document.querySelector("#yd-land .dm-hint"), r = e.getBoundingClientRect(); return !e.hidden && r.bottom <= window.innerHeight + 1 && r.top > 0; });
      for(const id of ["about", "start", "faq", "schools"]){ await p.evaluate(id => { const R = document.getElementById("yd-land"), t = R.querySelector("#lp-" + id); R.scrollTop = t.getBoundingClientRect().top - R.getBoundingClientRect().top + R.scrollTop - 70; }, id); await p.waitForTimeout(120); if(id === "faq") await lp(p, "faq:1"); await p.waitForTimeout(80); await shot(p, tag + "-z-" + id); }
      await chk("end");
      const navTxt = await p.evaluate(() => { const b = [...document.querySelectorAll("#yd-land .dm-nav button span")]; return b.every(s => s.scrollWidth <= s.parentNode.clientWidth + 1); });
      ok(w + "×" + h + " " + theme + ": нигде нет горизонтальной прокрутки", bad.length === 0, bad);
      ok(w + "×" + h + " " + theme + ": окошко оценки внутри примера, подсказка видна на экране", pin && hintVis, [pin, hintVis]);
      ok(w + "×" + h + " " + theme + ": подписи вкладок помещаются", navTxt);
      ok(w + "×" + h + " " + theme + ": ошибок скриптов нет", p.errs.length === 0, p.errs); await p.context().close(); }
  });

  await br.close(); srv.close();
  console.log("\nИТОГО: " + (total - fails) + " из " + total + (fails ? " — ЕСТЬ ОШИБКИ: " + fails : " — всё в порядке"));
  process.exit(fails ? 1 : 0);
})();

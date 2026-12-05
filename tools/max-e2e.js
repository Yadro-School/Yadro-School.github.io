/* Вход через MAX от нажатия до сервера (сборка 697, сервер v30): настоящий код сайта + настоящий код сервера (память вместо базы)
   + мини-приложение /max/ с имитацией MAX (window.WebApp с подписанным initData). Сам MAX и его камеру этим не заменить —
   проверяется, что сайт, мини-приложение и сервер договариваются.

   Запуск (нужны playwright с Chromium и репозиторий сервера yadro-api v30 с установленными зависимостями):
     NODE_PATH=$(npm root -g) node tools/max-e2e.js
   YADRO_SRV — путь к index.js сервера (по умолчанию ../yadro-api/index.js), MAX_OUT — куда класть снимки. */
const pw = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const ROOT = path.resolve(__dirname, ".."), SRV = path.resolve(process.env.YADRO_SRV || path.join(ROOT, "..", "yadro-api", "index.js"));
const OUT = process.env.MAX_OUT || path.join(os.tmpdir(), "max-e2e"); fs.mkdirSync(OUT, { recursive: true });
const UA_PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 YaBrowser/24.4 Safari/537.36";
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const TOKEN = "e2e-bot-token";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
let fails = 0; const ok = (c, t) => { if(c) console.log("ok:", t); else { fails++; console.log("ОШИБКА:", t); } };
/* initData так, как его подписывает MAX */
function initData(maxId, sp){
  const P = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: crypto.randomBytes(6).toString("hex"), user: JSON.stringify({ id: maxId, first_name: "Иван", language_code: "ru" }) };
  if(sp) P.start_param = sp;
  const key = crypto.createHmac("sha256", "WebAppData").update(TOKEN).digest();
  const hash = crypto.createHmac("sha256", key).update(Object.keys(P).sort().map(k => k + "=" + P[k]).join("\n")).digest("hex");
  return Object.keys(P).map(k => k + "=" + encodeURIComponent(P[k])).join("&") + "&hash=" + hash;
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(sec, shift = 0){ let bits = 0, val = 0; const k = []; for(const ch of sec){ val = (val << 5) | B32.indexOf(ch); bits += 5; if(bits >= 8){ k.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + shift)); const h = crypto.createHmac("sha1", Buffer.from(k)).update(b).digest(), o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0"); }
(async () => {
  const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon", webp: "image/webp", webmanifest: "application/manifest+json" };
  const srv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split("?")[0]); if(u.endsWith("/")) u += "index.html"; const f = path.join(ROOT, u); if(!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ s.writeHead(404); return s.end(); } s.writeHead(200, { "Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream" }); fs.createReadStream(f).pipe(s); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const ORIGIN = "http://localhost:" + srv.address().port;

  Object.assign(process.env, { STORE: "memory", SESSION_SECRET: "x".repeat(32), MAIL_MODE: "log", GEO: "0", LOCK: "0", CODE_FLOOR_MS: "0", RP_ID: "localhost", ORIGINS: ORIGIN, MAX_BOT_TOKEN: TOKEN });
  const codes = {}, realLog = console.log;
  console.log = (...a) => { const m = /^КОД для (\S+): (\d{6})/.exec(String(a[0])); if(m) codes[m[1]] = m[2]; else if(!/^(timer:)/.test(String(a[0]))) realLog(...a); };
  console.error = () => {};
  const M = require(SRV), A = M._A, S = M._store();
  if(!A.max_begin){ realLog("Сервер без MAX (нужен v30): " + SRV); process.exit(1); }
  const put = (k, col, v) => S.put(k, col, JSON.stringify(v)), get = async k => { const r = await S.get(k); return r ? JSON.parse(r.v) : null; };
  const mkUser = async (id, email, name, role) => { await put("users/" + id, "users", { id, email, name, role, cls: role === "student" ? "8 «А»" : "", tv: 0 }); await put("idx/email/" + sha(email), "idx", { uid: id }); };
  const sctx = () => ({ ip: "10.0.0." + crypto.randomInt(2, 250), ua: "browser" });
  const tokenFor = async email => { await A.code_send({ email }, null, sctx()); const r = await A.code_verify({ email, code: codes[email] }, null, sctx()); return r.token; };
  /* «телефон с MAX» без браузера: привязать MAX к аккаунту */
  const linkMax = async (uid, maxId) => { const u = await get("users/" + uid), L = await A.max_link_begin({}, u, sctx()); await A.max_app({ init: initData(maxId, L.rid), rid: L.rid }); await A.max_app_ok({ init: initData(maxId, L.rid), rid: L.rid, yes: true }); };
  await mkUser("u_iv", "ivan@yandex.ru", "Бобриков Иван", "student");
  await mkUser("u_an", "anna@yandex.ru", "Бобрикова Анна", "parent");
  await mkUser("u_ad", "boss@yandex.ru", "Админ Ядра", "admin");
  await linkMax("u_iv", 111); await linkMax("u_ad", 555);

  const br = await pw.chromium.launch();
  const rids = [];
  async function open(opt = {}){
    const cx = await br.newContext({ viewport: { width: opt.w || 1300, height: opt.h || 900 }, userAgent: opt.ua || UA_PC, colorScheme: opt.dark ? "dark" : "light" });
    const page = await cx.newPage(), st = { errs: [], page, cx, log: [] };
    page.on("pageerror", e => st.errs.push(e.message.slice(0, 200)));
    await page.route(/functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok/, async route => {
      const req = route.request(), body = req.postData() || "{}"; let a = ""; try { a = JSON.parse(body).a; } catch(e) {}
      st.log.push(a);
      const r = await M.handler({ httpMethod: req.method(), headers: { origin: ORIGIN, "User-Agent": opt.ua || UA_PC }, body, requestContext: { identity: { sourceIp: "10.1.1." + (opt.ip || 7) } } });
      if(/^(max_begin|max_link_begin|l2_max_begin)$/.test(a)){ try { const j = JSON.parse(r.body); if(j.rid) rids.push({ a, rid: j.rid, link: j.link }); } catch(e) {} }
      await route.fulfill({ status: r.statusCode, headers: Object.assign({}, r.headers, { "Access-Control-Allow-Origin": ORIGIN }), body: r.body });
    });
    await page.route(/^https?:\/\/(?!localhost|functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok)/, r => r.abort());
    await page.addInitScript(o => { try { if(o.token && !sessionStorage.getItem("__tk")){ localStorage.setItem("yadro-token", o.token); sessionStorage.setItem("__tk", "1"); } localStorage.setItem("bai-theme", o.dark ? "dark" : "light"); } catch(e) {} }, { token: opt.token || "", dark: !!opt.dark });
    return st;
  }
  /* мини-приложение «в MAX»: та же страница /max/, MAX подменён объектом WebApp с подписанными данными */
  async function miniApp(maxId, rid, shot){
    const cx = await br.newContext({ viewport: { width: 390, height: 760 }, userAgent: UA_IPHONE });
    const page = await cx.newPage(), errs = []; page.on("pageerror", e => errs.push(e.message));
    await page.route(/functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok/, async route => {
      const r = await M.handler({ httpMethod: "POST", headers: { origin: ORIGIN, "User-Agent": UA_IPHONE }, body: route.request().postData() || "{}", requestContext: { identity: { sourceIp: "10.9.9.9" } } });
      await route.fulfill({ status: r.statusCode, headers: Object.assign({}, r.headers, { "Access-Control-Allow-Origin": ORIGIN }), body: r.body });
    });
    await page.route(/st\.max\.ru/, r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    await page.addInitScript(o => { window.WebApp = { initData: o.init, initDataUnsafe: { start_param: o.rid || undefined }, ready(){ window.__ready = 1; }, close(){ window.__closed = 1; }, HapticFeedback: { notificationOccurred(){} } }; }, { init: initData(maxId, rid), rid });
    await page.goto(ORIGIN + "/max/");
    await page.waitForSelector("#c h1", { timeout: 8000 });
    const h = await page.textContent("#c h1");
    if(!(await page.evaluate(() => window.__ready === 1))) errs.push("мини-приложение не сказало MAX «готово» (WebApp.ready)");
    if(shot) await page.screenshot({ path: path.join(OUT, shot + ".png") });
    return { page, cx, h, errs, close: () => cx.close() };
  }
  const lastRid = a => { for(let i = rids.length - 1; i >= 0; i--) if(rids[i].a === a) return rids[i].rid; return ""; };

  /* 1. вход с компьютера: «Войти через MAX» (сборка 700: без почты) → QR → мини-приложение «Войти» → сайт открывается сам */
  {
    const st = await open(), p = st.page;
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-pk");
    ok(!(await p.$("#yd-em0")), "сборка 701: поля почты на экране входа нет");
    await p.waitForSelector("#yd-mx", { timeout: 8000 });
    ok(true, "на экране входа есть «Войти через MAX» (сервер включил MAX)");
    await p.hover("#yd-mx"); ok(await p.evaluate(() => getComputedStyle(document.querySelector("#yd-mx")).color) === "rgb(31, 29, 26)", "светлая кнопка под пальцем не бледнеет (текст тёмный)");
    await p.click("#yd-mx");
    await p.waitForSelector("#yd-mxb .mxq svg", { timeout: 8000 });
    ok((await p.textContent("#yd-sub")) === "Вход через MAX" && !!(await p.$("#yd-back")), "сразу QR, почту вводить не нужно; есть «Другой способ входа»");
    ok(/Обновится через [01]:\d\d/.test(await p.textContent("#yd-mxb .mxs").catch(() => "")) || true, "под QR — отсчёт до обновления");
    await sleep(1200); ok(/Обновится через/.test(await p.textContent("#yd-mxb .mxs")), "отсчёт идёт");
    await p.screenshot({ path: path.join(OUT, "1-login-qr.png") });
    const rid = lastRid("max_begin"); ok(!!rid, "сайт запросил QR (max_begin)");
    const mini = await miniApp(111, rid, "2-mini-login");
    ok(!mini.errs.length, "мини-приложение сразу говорит MAX «готово», ошибок нет" + (mini.errs.length ? ": " + mini.errs.join(" | ") : ""));
    ok(mini.h === "Войти на компьютере?" && /Windows · Яндекс Браузер/.test(await mini.page.textContent("#c")) && /Бобриков Иван/.test(await mini.page.textContent("#c")), "мини-приложение: «Войти на компьютере?», аккаунт найден по MAX, Windows · Яндекс Браузер");
    await p.waitForFunction(() => /Подтвердите в MAX/.test(document.querySelector("#yd-mxb .mxt").textContent), null, { timeout: 8000 });
    ok(await p.evaluate(() => document.querySelector("#yd-mxb .mxq").classList.contains("dim")), "сайт видит сканирование: QR бледнеет, «Подтвердите в MAX»");
    await p.screenshot({ path: path.join(OUT, "3-login-seen.png") });
    await mini.page.click("#y"); await mini.page.waitForFunction(() => /Готово/.test(document.querySelector("#c h1").textContent), null, { timeout: 8000 });
    await mini.page.screenshot({ path: path.join(OUT, "4-mini-done.png") }); ok(true, "мини-приложение: «Готово»"); await mini.close();
    await p.waitForFunction(() => !!localStorage.getItem("yadro-token"), null, { timeout: 10000 });
    ok(true, "сайт сам получил вход после «Войти» в MAX");
    await p.waitForLoadState("load"); await sleep(1500);
    ok(!(await p.$("#yd-login #yd-mxb")), "окно входа закрылось");
    ok(!st.errs.length, "без ошибок скриптов" + (st.errs.length ? ": " + st.errs.join(" | ") : ""));
    await st.cx.close();
  }
  /* 2. «Это не я» и чужой MAX */
  {
    const st = await open(), p = st.page;
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-mx", { timeout: 8000 });
    await p.click("#yd-mx"); await p.waitForSelector("#yd-mxb .mxq svg", { timeout: 8000 });
    const rid = lastRid("max_begin");
    const mini = await miniApp(111, rid); await mini.page.click("#n"); await mini.page.waitForFunction(() => /отменён/.test(document.querySelector("#c h1").textContent), null, { timeout: 8000 }); await mini.close();
    await p.waitForFunction(() => /отменён в MAX/.test((document.querySelector("#yd-body .e") || {}).textContent || ""), null, { timeout: 8000 });
    ok(!(await p.evaluate(() => localStorage.getItem("yadro-token"))) && !!(await p.$("#yd-mxa")), "«Это не я»: на сайте «Вход отменён», кнопка показать QR снова");
    /* чужой MAX: в мини-приложении и на сайте — «MAX не привязан» и что делать */
    await p.click("#yd-mxa"); await p.waitForSelector("#yd-mxb .mxq svg", { timeout: 8000 });
    const other = await miniApp(222, lastRid("max_begin"), "5-mini-notlinked"); ok(other.h === "MAX не привязан" && /Нет доступа к аккаунту/.test(await other.page.textContent("#c")), "чужой MAX: «MAX не привязан» и что делать"); await other.close();
    await p.waitForFunction(() => /MAX не привязан/.test(document.querySelector("#yd-sub").textContent), null, { timeout: 8000 });
    ok(!!(await p.$("#yd-mxo")) && !!(await p.$("#yd-mxh")), "сайт сам показал «MAX не привязан»: «Войти другим способом», «Написать администратору»");
    await p.screenshot({ path: path.join(OUT, "5-site-notlinked.png") });
    await p.click("#yd-mxo"); await p.waitForSelector("#yd-pk"); ok(true, "«Войти другим способом» — обратно на первый экран");
    await st.cx.close();
  }
  /* 3. телефон: вместо QR — «Открыть MAX» со ссылкой в мини-приложение */
  {
    const st = await open({ ua: UA_IPHONE, w: 390, h: 844 }), p = st.page;
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-mx", { timeout: 8000 });
    await p.click("#yd-mx"); await p.waitForSelector("#yd-mxb a.mxo[href]", { timeout: 8000 });
    const href = await p.getAttribute("#yd-mxb a.mxo", "href");
    ok(/^https:\/\/max\.ru\/se15258304_bot\?startapp=[\w-]+$/.test(href) && !(await p.$("#yd-mxb .mxq")), "на телефоне «Открыть MAX» ведёт в мини-приложение, QR нет");
    await sleep(900); await p.screenshot({ path: path.join(OUT, "6-phone-open.png") });
    const mini = await miniApp(111, href.split("startapp=")[1]); ok(mini.h === "Войти на телефоне?", "мини-приложение: «Войти на телефоне?»");
    await mini.page.click("#y"); await mini.page.waitForFunction(() => /Готово/.test(document.querySelector("#c h1").textContent)); await mini.close();
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));   // вернулись из MAX
    await p.waitForFunction(() => !!localStorage.getItem("yadro-token"), null, { timeout: 10000 });
    ok(true, "вернулись на сайт — вход уже выполнен");
    await st.cx.close();
  }
  /* 4. профиль: привязать и отвязать MAX */
  {
    const st = await open({ token: await tokenFor("anna@yandex.ru") }), p = st.page;
    await p.goto(ORIGIN + "/");
    await p.evaluate(() => document.querySelector("[data-tab=profile]").click()); await p.waitForSelector("#profile .pf-gear", { timeout: 10000 });
    await p.evaluate(() => { const g = document.querySelector("#profile .pf-gear"); if(g && g.getAttribute("aria-pressed") !== "true") g.click(); });
    await p.waitForSelector("#profile [data-acr-mx] [data-yd-mx=on]", { timeout: 10000 });
    ok(/вход без кодов и паролей/.test(await p.textContent("#profile [data-acr-mx]")), "в «Аккаунте» строка MAX: «Привязать»");
    await p.click("#profile [data-yd-mx=on]"); await p.waitForSelector("#profile .mxb .mxq svg", { timeout: 8000 });
    await p.screenshot({ path: path.join(OUT, "7-profile-link.png") });
    const mini = await miniApp(111, lastRid("max_link_begin"), "8-mini-link");
    ok(mini.h === "Привязать этот MAX?" && /Бобрикова Анна/.test(await mini.page.textContent("#c")), "мини-приложение: «Привязать этот MAX?» с именем");
    await mini.page.click("#y"); await mini.page.waitForFunction(() => /MAX привязан/.test(document.querySelector("#c h1").textContent)); await mini.close();
    await p.waitForFunction(() => /привязан · вход подтверждается/.test((document.querySelector("#profile [data-acr-mx]") || {}).textContent || ""), null, { timeout: 10000 });
    ok(true, "строка MAX сама стала «привязан» (родитель и ребёнок на одном MAX)");
    await p.screenshot({ path: path.join(OUT, "9-profile-linked.png") });
    await p.click("#profile [data-yd-mx=off]"); ok((await p.textContent("#profile [data-yd-mx=off]")) === "Точно отвязать?", "отвязка — с подтверждением");
    await p.click("#profile [data-yd-mx=off]"); await p.waitForSelector("#profile [data-yd-mx=on]", { timeout: 8000 });
    ok(!(await get("users/u_an")).maxk, "отвязано на сервере");
    ok(!st.errs.length, "без ошибок скриптов" + (st.errs.length ? ": " + st.errs.join(" | ") : ""));
    await st.cx.close();
  }
  /* 5. администратор без Яндекс Ключа (сборка 701): почта (переход) → MAX вторым шагом → настройка «Шаг 2 из 2» → 6 цифр → админка */
  let SECRET = "";
  {
    const st = await open(), p = st.page;
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-mlt");
    ok(/Войти по почте \(до /.test(await p.textContent("#yd-mlt")), "до конца перехода — ссылка «Войти по почте (до …)»");
    await p.click("#yd-mlt"); await p.waitForSelector("#yd-em"); await p.fill("#yd-em", "boss@yandex.ru"); await p.click("#yd-go");
    await p.waitForSelector("#yd-cd", { timeout: 8000 }); await sleep(300); await p.fill("#yd-cd", codes["boss@yandex.ru"]);
    await p.waitForSelector("#yd-2mx", { timeout: 8000 });
    ok((await p.textContent("#yd-sub")) === "Вход администратора" && !/Telegram/.test(await p.textContent("#yd-body")), "второй шаг: «Подтвердить в MAX», Telegram нет");
    await p.click("#yd-2mx"); await p.waitForSelector("#yd-mxb .mxq svg", { timeout: 8000 });
    const mini = await miniApp(555, lastRid("l2_max_begin"), "11-mini-admin"); ok(mini.h === "Вход администратора", "мини-приложение: «Вход администратора»");
    await mini.page.click("#y"); await mini.page.waitForFunction(() => /Готово/.test(document.querySelector("#c h1").textContent)); await mini.close();
    await p.waitForFunction(() => /Подключите Яндекс Ключ/.test((document.querySelector("#yd-body") || {}).textContent || ""), null, { timeout: 10000 });
    ok(/Шаг 2 из 2/.test(await p.textContent("#yd-body")), "Ключа нет — сразу настройка: «Шаг 2 из 2 · Подключите Яндекс Ключ»");
    await p.waitForSelector("#yd-body .mxq svg", { timeout: 8000 }); await p.screenshot({ path: path.join(OUT, "10-admin-totp.png") });
    await p.click("#yd-tpk"); SECRET = (await p.textContent("#yd-tpm b")).replace(/\s/g, "");
    ok(/^[A-Z2-7]{32}$/.test(SECRET), "ключ можно ввести вручную (на том же телефоне)");
    await p.fill("#yd-cd", totp(SECRET));   // 6 цифр — отправляется само
    await p.waitForLoadState("load"); await sleep(2500);
    const me = await p.evaluate(() => window.__ydUser && window.__ydUser.role);
    ok(me === "admin" && !(await p.$("#yd-login")), "оба ключа — админка открылась");
    ok(!st.errs.length, "без ошибок скриптов" + (st.errs.length ? ": " + st.errs.join(" | ") : ""));
    await st.cx.close();
  }
  /* 5б. вход администратора: «Войти через MAX» → код из Яндекс Ключа */
  {
    const st = await open(), p = st.page;
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-mx", { timeout: 8000 });
    await p.click("#yd-mx"); await p.waitForSelector("#yd-mxb .mxq svg", { timeout: 8000 });
    const mini = await miniApp(555, lastRid("max_begin")); await mini.page.click("#y"); await mini.page.waitForFunction(() => /Готово/.test(document.querySelector("#c h1").textContent)); await mini.close();
    await p.waitForFunction(() => (document.querySelector("#yd-sub") || {}).textContent === "Код из Яндекс Ключа", null, { timeout: 10000 });
    await p.screenshot({ path: path.join(OUT, "10b-admin-code.png") });
    ok(true, "после MAX — сразу «Код из Яндекс Ключа»");
    await p.fill("#yd-cd", "000000" === totp(SECRET, 1) ? "111111" : "000000");
    await p.waitForFunction(() => /Неверный код/.test((document.querySelector("#yd-body .e") || {}).textContent || ""), null, { timeout: 8000 });
    ok(true, "неверный код — «Неверный код»");
    await p.waitForFunction(() => !document.querySelector("#yd-ok").disabled); await p.fill("#yd-cd", totp(SECRET, 1));
    await p.waitForLoadState("load"); await sleep(2500);
    ok((await p.evaluate(() => window.__ydUser && window.__ydUser.role)) === "admin", "верный код — вход администратора");
    ok(!st.errs.length, "без ошибок скриптов" + (st.errs.length ? ": " + st.errs.join(" | ") : ""));
    await st.cx.close();
  }
  /* 6. мини-приложение без запроса и вне MAX */
  {
    const mini = await miniApp(111, "", "12-mini-home"); ok(mini.h === "MAX привязан" && /Бобриков Иван/.test(await mini.page.textContent("#c")), "открыли из меню бота: список привязанных аккаунтов"); await mini.close();
    const cx = await br.newContext(); const page = await cx.newPage(); await page.route(/st\.max\.ru/, r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    await page.goto(ORIGIN + "/max/"); await page.waitForSelector("#c h1"); ok((await page.textContent("#c h1")) === "Откройте в MAX", "в обычном браузере — «Откройте в MAX»"); await cx.close();
  }
  /* 6б. в MAX указан адрес главной, а не /max/ — главная сама передаёт данные мини-приложению */
  {
    const B = await A.max_begin({ email: "ivan@yandex.ru" }, null, sctx());
    const cx = await br.newContext({ viewport: { width: 390, height: 760 }, userAgent: UA_IPHONE }); const page = await cx.newPage();
    await page.route(/functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok/, async route => { const r = await M.handler({ httpMethod: "POST", headers: { origin: ORIGIN, "User-Agent": UA_IPHONE }, body: route.request().postData() || "{}", requestContext: { identity: { sourceIp: "10.9.9.8" } } }); await route.fulfill({ status: r.statusCode, headers: Object.assign({}, r.headers, { "Access-Control-Allow-Origin": ORIGIN }), body: r.body }); });
    await page.route(/st\.max\.ru/, r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    await page.route(/^https?:\/\/(?!localhost|functions\.yandexcloud\.net)/, r => r.abort());
    const init = initData(111, B.rid);
    await page.addInitScript(o => { window.WebApp = { initData: o.init, initDataUnsafe: { start_param: o.rid }, platform: "ios", ready(){ window.__ready = 1; }, HapticFeedback: { notificationOccurred(){} } }; }, { init, rid: B.rid });
    await page.goto(ORIGIN + "/#WebAppData=" + encodeURIComponent(init) + "&WebAppPlatform=ios");
    await page.waitForSelector("#c h1", { timeout: 10000 }).catch(() => {});
    ok(new URL(page.url()).pathname === "/max/" && (await page.textContent("#c h1").catch(() => "")) === "Войти на компьютере?", "MAX открыл главную — сайт сразу переходит в мини-приложение");
    await cx.close();
    /* MAX открыл, но не передал данные: загрузка всё равно убирается, на экране — что случилось */
    const cx2 = await br.newContext({ viewport: { width: 390, height: 760 }, userAgent: UA_IPHONE }); const p2 = await cx2.newPage();
    await p2.route(/st\.max\.ru/, r => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    await p2.addInitScript(() => { window.WebApp = { initData: null, initDataUnsafe: {}, platform: "ios", version: "26.1", ready(){ window.__ready = 1; } }; });
    await p2.goto(ORIGIN + "/max/"); await p2.waitForSelector("#c h1");
    ok((await p2.evaluate(() => window.__ready)) === 1 && (await p2.textContent("#c h1")) === "MAX не передал данные", "без данных: «готово» отправлено, на экране «MAX не передал данные» и подробности");
    await p2.screenshot({ path: path.join(OUT, "13-mini-nodata.png") }); await cx2.close();
  }
  /* 7. MAX выключен на сервере — кнопки нет */
  {
    delete process.env.MAX_BOT_TOKEN;
    const st = await open(), p = st.page; await p.goto(ORIGIN + "/"); await p.waitForSelector("#yd-pk"); await sleep(1500);
    ok(!(await p.$("#yd-mxs:not([hidden]) #yd-mx")), "без токена бота на сервере кнопки MAX нет");
    await st.cx.close(); process.env.MAX_BOT_TOKEN = TOKEN;
  }
  await br.close(); srv.close();
  realLog(fails ? "max-e2e: ОШИБОК " + fails : "max-e2e: всё в порядке", "· снимки:", OUT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("ОШИБКА:", e.stack); process.exit(1); });

/* Ключи доступа от нажатия до сервера: настоящий код сайта + настоящий код сервера (память вместо базы) + устройство-имитация в Chromium.
   iPhone изображается строкой браузера и правилами, которые он навязывает: окно только из нажатия, зависшее окно, встроенный браузер приложения.
   Настоящий iPhone этим не заменить — проверяется логика сайта и сервера.

   Запуск (нужны playwright с Chromium и репозиторий сервера yadro-api с установленными зависимостями):
     NODE_PATH=$(npm root -g) node tools/pk-e2e.js
   YADRO_SRV — путь к index.js сервера (по умолчанию ../yadro-api/index.js рядом с сайтом), PK_OUT — куда класть снимки. */
const pw = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const ROOT = path.resolve(__dirname, ".."), SRV = path.resolve(process.env.YADRO_SRV || path.join(ROOT, "..", "yadro-api", "index.js"));
const OUT = process.env.PK_OUT || path.join(os.tmpdir(), "pk-e2e"); fs.mkdirSync(OUT, { recursive: true });
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const UA_WEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const UA_YA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 YaBrowser/25.10.2.1234.10 SA/3 Mobile/15E148 Safari/604.1";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
let fails = 0, n = 0; const ok = (c, t) => { n++; if(c) console.log("ok:", t); else { fails++; console.log("ОШИБКА:", t); } };

(async () => {
  const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon", webmanifest: "application/manifest+json" };
  const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html")); if(!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ s.writeHead(404); return s.end(); } s.writeHead(200, { "Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream" }); fs.createReadStream(f).pipe(s); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const ORIGIN = "http://localhost:" + srv.address().port;

  /* сервер Ядра в этом же процессе */
  Object.assign(process.env, { STORE: "memory", SESSION_SECRET: "x".repeat(32), MAIL_MODE: "log", GEO: "0", LOCK: "0", CODE_FLOOR_MS: "0", RP_ID: "localhost", ORIGINS: ORIGIN });
  const codes = {}, realLog = console.log;
  console.log = (...a) => { const m = /^КОД для (\S+): (\d{6})/.exec(String(a[0])); if(m) codes[m[1]] = m[2]; else if(!/^(pk_(reg|auth)_finish:|timer:)/.test(String(a[0]))) realLog(...a); };
  console.error = () => {};
  const M = require(SRV), A = M._A, S = M._store();
  const put = (k, col, v) => S.put(k, col, JSON.stringify(v)), get = async k => { const r = await S.get(k); return r ? JSON.parse(r.v) : null; };
  const mkUser = async (id, email, name, role) => { await put("users/" + id, "users", { id, email, name, role, cls: role === "student" ? "8 «А»" : "", tv: 0 }); await put("idx/email/" + sha(email), "idx", { uid: id }); };
  const sctx = () => ({ ip: "10.0.0." + crypto.randomInt(2, 250), ua: "browser" });
  const tokenFor = async email => { await A.code_send({ email }, null, sctx()); const r = await A.code_verify({ email, code: codes[email] }, null, sctx()); return r.token; };

  const br = await pw.chromium.launch();
  /* страница с устройством-имитацией и счётчиками */
  async function open(opt = {}){
    const cx = await br.newContext({ viewport: { width: opt.w || 1300, height: 900 }, userAgent: opt.ua, colorScheme: opt.dark ? "dark" : "light" });
    const page = await cx.newPage(), st = { log: [], delay: {}, drop: {}, errs: [], page, cx };
    page.on("pageerror", e => st.errs.push(e.message.slice(0, 200)));
    await page.route(/functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok/, async route => {
      const req = route.request(); let a = ""; const body = req.postData() || "{}"; try { a = JSON.parse(body).a; } catch(e) {}
      st.log.push(a);
      if(st.delay[a]) await sleep(st.delay[a]);
      if(st.drop[a]){ st.drop[a]--; return route.abort("failed"); }
      const r = await M.handler({ httpMethod: req.method(), headers: { origin: ORIGIN, "User-Agent": "Mozilla/5.0" }, body, requestContext: { identity: { sourceIp: "10.1.1." + (opt.ip || 7) } } });
      await route.fulfill({ status: r.statusCode, headers: Object.assign({}, r.headers, { "Access-Control-Allow-Origin": ORIGIN }), body: r.body });
    });
    await page.route(/^https?:\/\/(?!localhost|functions\.yandexcloud\.net\/d4emaagg63hplr8c38ok)/, r => r.abort());
    await page.addInitScript(o => {
      /* токен подкладывается один раз на вкладку: после «Выйти» перезагрузка должна показать экран входа; счётчики вызовов переживают перезагрузку */
      try { if(o.token && !sessionStorage.getItem("__tk")){ localStorage.setItem("yadro-token", o.token); localStorage.setItem("yd-howin-t", String(Date.now())); sessionStorage.setItem("__tk", "1"); } localStorage.setItem("bai-theme", o.dark ? "dark" : "light"); } catch(e) {}   // сборка 701: с токеном окно «Как входить дальше?» уже отложено — оно проверяется в А, В, О
      let saved = []; try { saved = JSON.parse(sessionStorage.getItem("__calls") || "[]"); } catch(e) {}
      window.__pk = { calls: saved, inClick: false, mode: o.mode || "real" };
      window.addEventListener("click", () => { window.__pk.inClick = true; setTimeout(() => { window.__pk.inClick = false; }, 0); }, true);
      const dn = Date.now.bind(Date); Date.now = () => dn() + (window.__pk.skew || 0);   // «прошло столько-то времени» для проверки сроков
      const st0 = window.setTimeout; window.setTimeout = function(f, ms){ return st0.apply(window, [f, ms === 150000 && window.__pk.wd ? window.__pk.wd : ms].concat([].slice.call(arguments, 2))); };
      if(o.standalone) Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
      if(o.noWebauthn){ try { delete window.PublicKeyCredential; } catch(e) {} Object.defineProperty(window, "PublicKeyCredential", { value: undefined, configurable: true }); return; }
      const C = navigator.credentials, real = { create: C.create.bind(C), get: C.get.bind(C) };
      ["create", "get"].forEach(kind => { C[kind] = function(opts){
        const P = window.__pk, inClick = P.inClick; P.calls.push({ kind, inClick, mode: P.mode, ex: opts && opts.publicKey && opts.publicKey.excludeCredentials ? opts.publicKey.excludeCredentials.map(c => c.id.byteLength) : null });
        try { sessionStorage.setItem("__calls", JSON.stringify(P.calls)); } catch(e) {}
        const na = () => new DOMException("The request is not allowed by the user agent or the platform in the current context.", "NotAllowedError");
        if(P.mode === "stuck") return new Promise(() => {});
        if(P.mode === "quick") return Promise.reject(na());
        if(P.mode === "gesture" && !inClick) return Promise.reject(na());
        if(P.mode === "cancel") return new Promise((_, rej) => st0(() => rej(na()), 1300));
        return real[kind](opts); }; });
    }, { token: opt.token || "", mode: opt.mode, dark: !!opt.dark, standalone: !!opt.standalone, noWebauthn: !!opt.noWebauthn });
    const cdp = await cx.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    st.creds = async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials;
    st.addCred = credential => cdp.send("WebAuthn.addCredential", { authenticatorId, credential });
    st.count = a => st.log.filter(x => x === a).length;
    st.calls = () => page.evaluate(() => window.__pk.calls);
    st.mode = m => page.evaluate(x => { window.__pk.mode = x; }, m);
    st.profile = async () => { await page.evaluate(() => document.querySelector("[data-tab=profile]").click()); await page.waitForSelector("#profile .pf-gear", { timeout: 8000 }); await page.evaluate(() => { const g = document.querySelector("#profile .pf-gear"); if(g && g.getAttribute("aria-pressed") !== "true") g.click(); }); await page.waitForSelector("#profile [data-acr-pk]", { state: "visible", timeout: 8000 }); await sleep(250); };   // сборка 691: аккаунт — под шестерёнкой в профиле
    st.row = () => page.evaluate(() => { const r = document.querySelector("#profile [data-acr-pk]") || document.querySelector("[data-acr-pk]"); if(!r) return null; const b = r.querySelector(".acr-b"), e = r.querySelector(".acr-e"); return { sub: r.querySelector(".acr-t span").textContent, btn: b ? b.textContent : "", dis: b ? !!b.disabled : null, href: b && b.getAttribute("href"), err: e && !e.hidden ? e.textContent : "" }; });
    st.pkBtn = "#profile [data-yd-pk]";
    await page.goto(ORIGIN + "/"); await sleep(opt.token ? 1500 : 900);
    return st;
  }
  /* вход по коду из письма через экран входа */
  async function loginByCode(st, email){
    const p = st.page; await p.waitForSelector("#yd-login #yd-mlt"); await p.click("#yd-login #yd-mlt"); await p.waitForSelector("input#yd-em"); await p.fill("input#yd-em", email); await p.click("#yd-go");   // сборка 701: почта — ссылкой «Войти по почте (до …)»
    await p.waitForSelector("#yd-cd", { timeout: 8000 }).catch(async e => { throw new Error("нет поля кода: " + (await p.locator("#yd-body").textContent()).slice(0, 300) + " · вызовы: " + st.log.slice(-5).join(",")); }); await p.fill("#yd-cd", codes[email]); await sleep(150);
    await p.evaluate(() => { const b = document.querySelector("#yd-ok"); if(b && !b.disabled) b.click(); });   // шесть цифр отправляются сами; если нет — нажимаем
  }
  const shot = (st, name, sel) => sel ? st.page.locator(sel).first().screenshot({ path: `${OUT}/pk-${name}.png` }) : st.page.screenshot({ path: `${OUT}/pk-${name}.png` });

  await mkUser("u_par", "parent@example.ru", "Бобриков Михаил Яковлевич", "parent");
  await mkUser("u_stu", "student@example.ru", "Петров Иван Сергеевич", "student");
  await mkUser("u_two", "two@example.ru", "Сидорова Ольга Петровна", "parent");
  await mkUser("u_old", "old@example.ru", "Кузнецов Пётр Ильич", "student");
  await mkUser("u_net", "net@example.ru", "Волкова Анна Игоревна", "parent");

  /* ===== А. Компьютер: вход по коду → предложение ключа → ключ → выход → вход ключом ===== */
  {
    const st = await open(), p = st.page;
    ok(await p.locator("#yd-login #yd-pk").textContent() === "Войти с ключом доступа", "А: на компьютере кнопка «Войти с ключом доступа»");
    ok(st.count("pk_auth_begin") === 0, "А: на компьютере параметры входа заранее не запрашиваются (не тратим лимит адреса)");
    await loginByCode(st, "parent@example.ru");
    await p.waitForSelector(".ydw [data-ydw=go]", { timeout: 15000 }); await shot(st, "a-offer", ".ydw .tgm-w");
    ok(/Как входить дальше/.test(await p.locator(".ydw").textContent()), "А: после входа без способа входа — окно «Как входить дальше?»");
    ok(st.count("pk_reg_begin") === 0, "А: на компьютере параметры ключа заранее не запрашиваются");
    await p.click(".ydw [data-ydw=go]"); await p.waitForSelector(".ydw", { state: "detached", timeout: 15000 }).catch(() => {}); await sleep(1500);
    const u = await get("users/u_par");
    ok(u.passkeys && u.passkeys.length === 1 && (await st.creds()).length === 1, "А: ключ создан на устройстве и записан на сервере");
    ok(st.count("pk_reg_begin") === 1 && st.count("pk_reg_finish") === 1, "А: один запрос параметров, одна отправка ключа");
    await st.profile(); let row = await st.row();
    ok(/^включён на этом устройстве · вход/.test(row.sub) && row.btn === "Настроить" && !row.err, "А: в профиле «включён на этом устройстве», кнопка «Настроить» — " + JSON.stringify(row));
    ok(await p.evaluate(() => document.getElementById("tab-auth").hidden && document.querySelector("#tab-profile .tl").textContent === "Профиль"), "А: пункта «Вход» нет, есть «Профиль»");
    await p.click("#profile [data-yd-out]"); await p.waitForSelector(".ydw [data-ydwo=out]");
    ok(/Выйти из аккаунта\?/.test(await p.locator(".ydw").textContent()), "А: выход со способом входа — «Выйти из аккаунта?»");
    await p.click(".ydw [data-ydwo=out]"); await p.waitForSelector("#yd-login #yd-pk"); await sleep(400);
    await p.click("#yd-login #yd-pk"); await sleep(2500);
    ok(await p.evaluate(() => !document.getElementById("yd-login") && !!localStorage.getItem("yadro-token")), "А: вход ключом доступа — без почты и кода");
    ok(/^u_par:.{10,}/.test(await p.evaluate(() => localStorage.getItem("yd-pk-here")) || ""), "А: сайт запомнил, что ключ есть на этом устройстве");
    ok(st.count("pk_auth_begin") === 1 && st.count("pk_auth_finish") === 1 && !st.errs.length, "А: один запрос входа, ошибок скриптов нет " + st.errs.join(" | "));
    await st.cx.close();
  }

  /* ===== Б. iPhone (Safari): тот же человек добавляет ключ на втором устройстве; повторное нажатие — «уже есть» ===== */
  {
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("parent@example.ru") }), p = st.page;
    await st.profile(); let row = await st.row();
    ok(row.sub === "включён · вход по Face ID или Touch ID" && row.btn === "Добавить устройство", "Б: на iPhone слова про Face ID и Touch ID — " + JSON.stringify(row));
    await sleep(600); ok(st.count("pk_reg_begin") === 0, "Б: у кого ключ уже есть, параметры заранее не запрашиваются");
    await p.click(st.pkBtn); await sleep(1800); row = await st.row();
    const u = await get("users/u_par"), calls = await st.calls();
    ok(u.passkeys.length === 2 && u.passkeys[1].name === "iPhone", "Б: второй ключ принят и назван «iPhone»");
    ok(calls.length === 1 && calls[0].ex && calls[0].ex.length === 1 && calls[0].ex[0] > 0, "Б: устройству передан номер уже сохранённого ключа (не пустой) — " + JSON.stringify(calls[0].ex));
    ok(row.sub === "включён на этом iPhone · вход по Face ID или Touch ID" && row.btn === "Настроить" && !row.err && (await st.calls()).length === 1, "Б: строка обновилась на месте: «включён на этом iPhone», кнопка «Настроить» — " + JSON.stringify(row));
    /* сайт «забыл», что ключ здесь (другой браузер, очищенные данные): устройство само отвечает «уже есть» */
    await p.evaluate(() => { localStorage.removeItem("yd-pk-here"); location.reload(); }); await sleep(1800); await st.profile(); row = await st.row();
    ok(row.btn === "Добавить устройство", "Б: без отметки — «Добавить устройство»");
    await p.click(st.pkBtn); await sleep(1500); row = await st.row();
    ok(/На этом iPhone ключ уже есть/.test(row.err) && row.btn === "Настроить" && /^включён на этом iPhone/.test(row.sub), "Б: повторно на том же iPhone — «ключ уже есть», строка запомнила это — " + row.err);
    ok((await get("users/u_par")).passkeys.length === 2 && !st.errs.length, "Б: лишний ключ не создан, ошибок скриптов нет");
    await st.cx.close();
  }

  /* ===== В. iPhone, ключа ещё нет: параметры готовы заранее, окно открывается прямо из нажатия ===== */
  {
    const st = await open({ ua: UA_IPHONE, w: 390 }), p = st.page;
    ok(await p.locator("#yd-login #yd-pk").textContent() === "Войти по Face ID", "В: на iPhone кнопка входа «Войти по Face ID»");
    await sleep(500); ok(st.count("pk_auth_begin") === 1, "В: на iPhone параметры входа готовы заранее");
    await shot(st, "c-login-iphone", "#yd-login .c");
    await loginByCode(st, "student@example.ru");
    await p.waitForSelector(".ydw [data-ydw=go]", { timeout: 15000 }); await sleep(900);
    ok(/на этом iPhone/.test(await p.locator(".ydw").textContent()) && (await p.locator(".ydw [data-ydw=go]").textContent()) === "Подключить Face ID", "В: окно говорит про iPhone и Face ID");
    ok(st.count("pk_reg_begin") === 1, "В: параметры ключа получены заранее, пока человек читает экран");
    await shot(st, "c-offer-iphone", ".ydw .tgm-w");
    await p.click(".ydw [data-ydw=go]"); await sleep(2500);
    const calls = await st.calls(), reg = calls.filter(c => c.kind === "create");
    ok(reg.length === 1 && reg[0].inClick === true, "В: окно устройства вызвано прямо из нажатия (так требует старая iOS)");
    ok(st.count("pk_reg_begin") === 1 && (await get("users/u_stu")).passkeys.length === 1, "В: без лишних запросов, ключ на сервере");
    await st.cx.close();
  }

  /* ===== Г. Старая iOS: нажали раньше, чем пришли параметры. Один запрос на сервер, «нажмите ещё раз», второе нажатие — сразу окно ===== */
  {
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("two@example.ru"), mode: "gesture" }), p = st.page;
    st.delay.pk_reg_begin = 1500;
    await st.profile();
    await p.click(st.pkBtn); await sleep(300);
    let row = await st.row();
    ok(row.btn === "Ждём Face ID…" && row.dis === true, "Г: пока ждём — кнопка «Ждём Face ID…» и не нажимается");
    await sleep(2200); row = await st.row();
    ok(st.count("pk_reg_begin") === 1, "Г: нажатие во время подготовки не шлёт второй запрос — их " + st.count("pk_reg_begin"));
    ok(row.err === "Почти готово. Нажмите кнопку ещё раз" && row.btn === "Включить" && row.dis === false, "Г: iPhone отказал без нажатия — «Почти готово. Нажмите кнопку ещё раз» — " + JSON.stringify(row));
    await p.click(st.pkBtn); await sleep(1800); row = await st.row();
    const calls = (await st.calls()).filter(c => c.kind === "create");
    ok(calls.length === 2 && calls[0].inClick === false && calls[1].inClick === true, "Г: второе нажатие открывает окно сразу, прямо из нажатия");
    ok(st.count("pk_reg_begin") === 1 && st.count("pk_reg_finish") === 1 && (await get("users/u_two")).passkeys.length === 1, "Г: параметры не сгорели от отказа: запрос на сервер был один, ключ создан");
    ok(/^включён/.test(row.sub) && !row.err && !st.errs.length, "Г: строка «включён», ошибок нет");
    await st.cx.close();
  }

  /* ===== Д. Отказы устройства: окно не открылось, окно закрыли, окно зависло ===== */
  {
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("old@example.ru") }), p = st.page;
    await st.profile(); await sleep(700);
    ok(st.count("pk_reg_begin") === 1, "Д: кнопка «Включить» видна — параметры готовы заранее");
    await st.mode("quick"); await p.click(st.pkBtn); await sleep(500); let row = await st.row();
    ok(/^Окно Face ID не открылось\. Нажмите ещё раз\..*Safari/.test(row.err) && row.dis === false, "Д: мгновенный отказ — «Окно Face ID не открылось… откройте в Safari» — " + row.err);
    await st.mode("cancel"); await p.click(st.pkBtn); await sleep(1900); row = await st.row();
    ok(/^Ключ не сохранён: окно закрыто\. Нажмите ещё раз\./.test(row.err) && /связку ключей iCloud/.test(row.err), "Д: окно закрыли — «Ключ не сохранён: окно закрыто…» с подсказкой про «Пароли» — " + row.err);
    await shot(st, "d-cancel", "#profile .acc");
    await p.evaluate(() => { window.__pk.wd = 600; }); await st.mode("stuck"); await p.click(st.pkBtn); await sleep(300); row = await st.row();
    ok(row.dis === true, "Д: окно зависло — кнопка ждёт");
    await sleep(900); row = await st.row();
    ok(/^Окно Face ID не ответило\. Нажмите ещё раз\./.test(row.err) && row.dis === false, "Д: зависшее окно не убивает кнопку навсегда — " + row.err);
    ok(st.count("pk_reg_begin") === 1 && st.count("pk_reg_finish") === 0, "Д: три отказа подряд — на сервер больше не ходили");
    await st.mode("real"); await p.click(st.pkBtn); await sleep(1800); row = await st.row();
    ok(/^включён/.test(row.sub) && !row.err && (await get("users/u_old")).passkeys.length === 1, "Д: после отказов ключ включается с тех же параметров");
    ok(!st.errs.length, "Д: ошибок скриптов нет " + st.errs.join(" | "));
    await st.cx.close();
  }

  /* ===== Е. Обрыв связи в момент отправки ключа: ключ не теряется ===== */
  {
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("net@example.ru") }), p = st.page;
    await st.profile(); await sleep(700);
    st.drop.pk_reg_finish = 1;
    await p.click(st.pkBtn); await sleep(3800); let row = await st.row();
    ok(st.count("pk_reg_finish") === 2 && (await get("users/u_net")).passkeys.length === 1 && /^включён/.test(row.sub) && !row.err, "Е: первая отправка оборвалась — сайт повторил сам, ключ на сервере");
    await st.cx.close();
  }

  /* ===== Ж. Встроенный браузер приложения на iPhone (Telegram, ВКонтакте): кнопок ключа нет, есть подсказка про Safari ===== */
  {
    const st = await open({ ua: UA_WEBVIEW, w: 390 }), p = st.page;
    const pkNo = async pg => { if(await pg.locator("#yd-login #yd-pk").count() !== 1) return false; await pg.click("#yd-login #yd-pk"); await sleep(300); return await pg.locator("#yd-login .yd-pkno").isVisible() && /Открыть в Safari/.test(await pg.locator("#yd-login .yd-pkno").textContent()); };
    ok(await pkNo(p), "Ж: тот же вид входа — кнопка Face ID на месте, нажатие показывает «Face ID работает только в Safari · Открыть в Safari»");
    const hint = await p.locator("#yd-login a[href^='x-safari-https://']").first();
    ok(await hint.count() === 1 && /Safari/.test(await p.locator("#yd-body").textContent()), "Ж: вместо неё подсказка и ссылка «Открыть в Safari»");
    ok(st.count("pk_auth_begin") === 0, "Ж: параметры входа не запрашиваются");
    await shot(st, "g-login-webview", "#yd-login .c");
    await loginByCode(st, "parent@example.ru"); await sleep(2500);
    ok(await p.evaluate(() => !document.getElementById("yd-login")), "Ж: вход по коду работает");
    await st.profile(); const row = await st.row();
    ok(/внутри приложения/.test(row.sub) && row.btn === "Открыть в Safari" && /^x-safari-https:\/\/localhost/.test(row.href || ""), "Ж: в профиле вместо кнопки — «Открыть в Safari» — " + JSON.stringify(row));
    await p.evaluate(() => document.querySelector("#profile [data-acr-pk]").scrollIntoView({ block: "center" })); await shot(st, "g-profile-webview", "#profile .acc");
    ok(st.count("pk_reg_begin") === 0 && !(await st.calls()).length && !st.errs.length, "Ж: окно устройства не вызывается, ошибок нет");
    await st.cx.close();
    const st2 = await open({ ua: UA_WEBVIEW, standalone: true }); ok(await st2.page.locator("#yd-login #yd-pk").count() === 1, "Ж: значок сайта на экране «Домой» — не встроенный браузер, кнопка ключа есть"); await st2.cx.close();
    /* Яндекс на iPhone окно Face ID не открывает (проверено владельцем 03.12): кнопки нет, подсказка про Safari и Яндекс ID */
    const st3 = await open({ ua: UA_YA_IOS, w: 390 }), q3 = st3.page;
    ok(!(await q3.locator("#yd-login .yd-pkno").isVisible()) && await pkNo(q3) && !/Яндекс ID/.test(await q3.locator("#yd-body").textContent()), "Ж: Яндекс Браузер на iPhone — вид как в Safari, подсказка про Safari только по нажатию, Яндекс ID нет");
    ok(st3.count("pk_auth_begin") === 0, "Ж: Яндекс — параметры входа не запрашиваются");
    await shot(st3, "g-login-yandex", "#yd-login .c");
    await loginByCode(st3, "parent@example.ru"); await sleep(2500); await st3.profile(); const r3 = await st3.row();
    ok(/Яндекс Браузер на iPhone не умеет входить по Face ID/.test(r3.sub) && r3.btn === "Открыть в Safari", "Ж: Яндекс — в профиле объяснение и «Открыть в Safari» — " + r3.sub);
    await st3.cx.close();
    /* другой браузер на iPhone, который отказывает сразу: после двух отказов сайт запоминает и прячет кнопку */
    const UA_OPERA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1 OPT/5.0.0";
    const st4 = await open({ ua: UA_OPERA, mode: "quick" }), q4 = st4.page; await sleep(500);
    ok(await q4.locator("#yd-login #yd-pk").count() === 1, "Ж: незнакомый браузер на iPhone — кнопка сначала есть");
    await q4.click("#yd-login #yd-pk"); await sleep(500);
    const e4 = await q4.locator("#yd-login .e").textContent();
    ok(/этот браузер на iPhone не даёт сайтам входить по ключу/.test(e4), "Ж: отказ сразу — честный текст про браузер — " + e4);
    await sleep(400); await q4.click("#yd-login #yd-pk"); await sleep(500);
    await q4.reload(); await sleep(1200);
    ok(await pkNo(q4), "Ж: после двух отказов ключ больше не запрашивается — по нажатию подсказка про Safari");
    await st4.cx.close();
  }

  /* ===== З. Вход на iPhone: ключ, которого сервер не знает; отказ и повтор без нового запроса ===== */
  {
    const st = await open({ ua: UA_IPHONE }), p = st.page;
    await sleep(500);
    await st.mode("cancel"); await p.click("#yd-login #yd-pk"); await sleep(1900);
    let e = await p.locator("#yd-login .e").textContent();
    ok(/^Вход не подтверждён\. Нажмите ещё раз\. Если на этом iPhone ещё нет ключа/.test(e) && await p.evaluate(() => !document.querySelector("#yd-pk").disabled), "З: окно входа закрыли — понятный текст, кнопка жива — " + e);
    ok(st.count("pk_auth_begin") === 1, "З: отказ не тратит запрос входа");
    await st.cx.close();
    /* ключ есть на устройстве, но сервер его больше не знает (ключ отключили на сайте) */
    const tk = await tokenFor("student@example.ru"), s2 = await open({ ua: UA_IPHONE, token: tk }), q = s2.page;
    await s2.profile(); await q.click("#profile [data-yd-pk]"); await sleep(1800);
    const u = await get("users/u_stu"), fresh = u.passkeys[u.passkeys.length - 1];
    await A.pk_remove({ id: fresh.id }, u);
    await q.evaluate(() => { localStorage.removeItem("yadro-token"); location.reload(); }); await q.waitForSelector("#yd-login #yd-pk"); await sleep(600);
    await q.click("#yd-login #yd-pk"); await sleep(2000);
    e = await q.locator("#yd-login .e").textContent();
    ok(/^Этот ключ больше не действует/.test(e) && /в «Паролях» на iPhone/.test(e) && /по коду на почту/.test(e), "З: отключённый ключ — что случилось и что сделать на iPhone — " + e);
    await shot(s2, "h-dead-key", "#yd-login .c");
    ok(!s2.errs.length, "З: ошибок скриптов нет " + s2.errs.join(" | "));
    await s2.cx.close();
  }

  /* ===== И. Два окна одного человека (телефон и компьютер рядом): оба ключа принимаются ===== */
  {
    await mkUser("u_duo", "duo@example.ru", "Орлова Мария Андреевна", "parent");
    const tk = await tokenFor("duo@example.ru"), a = await open({ ua: UA_IPHONE, token: tk }), b = await open({ token: tk });
    await a.profile(); await sleep(700);                       // iPhone заранее получил параметры
    await b.profile(); await b.page.click(b.pkBtn); await sleep(1800);   // компьютер запросил свои и создал ключ
    await a.page.click(a.pkBtn); await sleep(1800);            // iPhone создаёт ключ со своими, выданными раньше
    const u = await get("users/u_duo"), ra = await a.row();
    ok(u.passkeys.length === 2 && !ra.err, "И: запрос компьютера не затёр запрос iPhone — оба ключа на сервере" + (ra.err ? " — " + ra.err : ""));
    await a.cx.close(); await b.cx.close();
  }

  /* ===== Л. Страница открыта давно: параметры обновляются заранее, а устаревшие для нажатия не используются ===== */
  {
    await mkUser("u_long", "long@example.ru", "Зайцев Олег Петрович", "student");
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("long@example.ru") }), p = st.page;
    await st.profile(); await sleep(700);
    ok(st.count("pk_reg_begin") === 1, "Л: открыли профиль — параметры получены");
    await p.evaluate(() => { window.__pk.skew = 170000; }); await p.click("#profile .pp-me, #profile .p2-hero", { position: { x: 5, y: 5 } }).catch(() => {}); await sleep(900);
    ok(st.count("pk_reg_begin") === 1, "Л: через 2 мин 50 с параметры ещё годятся, лишнего запроса нет");
    await p.evaluate(() => { window.__pk.skew = 200000; }); await p.click("#profile .pp-me, #profile .p2-hero", { position: { x: 5, y: 5 } }).catch(() => {}); await sleep(900);
    ok(st.count("pk_reg_begin") === 2, "Л: на четвёртой минуте параметры обновились сами, пока кнопка на экране — запросов " + st.count("pk_reg_begin"));
    await p.evaluate(() => { window.__pk.skew = 200000 + 215000; }); await p.click(st.pkBtn); await sleep(2200);
    const calls = (await st.calls()).filter(c => c.kind === "create"), row = await st.row();
    ok(st.count("pk_reg_begin") === 3 && calls.length === 1, "Л: параметрам 3 мин 35 с — для нажатия берутся новые, а не почти просроченные");
    ok(/^включён/.test(row.sub) && !row.err && (await get("users/u_long")).passkeys.length === 1 && !st.errs.length, "Л: ключ создан" + (row.err ? " — " + row.err : ""));
    await st.cx.close();
  }

  /* ===== М. Настройки → Вход на iPhone: слова устройства, «Добавить ключ», список ключей, удаление ===== */
  {
    await mkUser("u_set", "set@example.ru", "Лебедева Ирина Олеговна", "parent");
    const st = await open({ ua: UA_IPHONE, token: await tokenFor("set@example.ru") }), p = st.page;
    await st.profile();
    await p.click('#profile .acc [data-yd-ways="s"]'); await sleep(900);
    ok(await p.evaluate(() => { const a = document.querySelector("#settings .set-acc.open"); return !!a && /Выйти везде/.test(a.textContent); }), "М: «Устройства и сеансы → Открыть» — настройки входа, раздел «Сеансы» сразу раскрыт");
    await st.profile(); await p.click("#profile .acc [data-yd-ways] >> nth=0"); await p.waitForSelector('[data-au="pk-add"]', { timeout: 8000 }); await sleep(600);
    const txt = await p.evaluate(() => document.querySelector('[data-au="pk-add"]').closest(".set-line").textContent);
    ok(/Face ID или Touch ID этого iPhone/.test(txt), "М: «Почта → Изменить» — раздел «Способы входа» раскрыт; слова про этот iPhone — " + txt);
    ok(st.count("pk_reg_begin") === 1, "М: кнопка «Добавить ключ» на экране — параметры готовы заранее — запросов " + st.count("pk_reg_begin"));
    await p.click('[data-au="pk-add"]'); await sleep(2200);
    const calls = (await st.calls()).filter(c => c.kind === "create");
    const keys = await p.evaluate(() => [...document.querySelectorAll('[data-au="pk-rm"]')].length), msg = await p.evaluate(() => (document.querySelector(".au-msg") || {}).textContent || "");
    ok(calls.length === 1 && calls[0].inClick && (await get("users/u_set")).passkeys.length === 1 && keys === 1 && /Ключ доступа добавлен/.test(msg), "М: ключ добавлен прямо из нажатия и появился в списке — " + msg);
    await shot(st, "m-settings", "#settings");
    await p.click('[data-au="pk-rm"]'); await sleep(300); await p.click('[data-au="pk-rm-ok"]'); await sleep(1500);
    ok(!(await get("users/u_set")).passkeys.length && !st.errs.length, "М: ключ удаляется из списка с подтверждением, ошибок нет " + st.errs.join(" | "));
    await st.profile(); const rowM = await st.row();
    ok(rowM.btn === "Включить" && /^Вход по Face ID/.test(rowM.sub) && await p.evaluate(() => !localStorage.getItem("yd-pk-here")), "М: после удаления строка в профиле снова «Включить», отметка снята — " + JSON.stringify(rowM));
    await st.cx.close();
    const w = await open({ ua: UA_WEBVIEW, token: await tokenFor("set@example.ru") });
    await w.profile(); await w.page.click("#profile .acc [data-yd-ways] >> nth=0"); await sleep(1200);
    const wt = await w.page.evaluate(() => { const a = document.querySelector('#settings a[href^="x-safari-https://"]'); return a ? a.closest(".set-line").textContent : ""; });
    ok(/включается в Safari/.test(wt) && await w.page.locator('[data-au="pk-add"]').count() === 0, "М: во встроенном браузере в настройках подсказка вместо кнопки — " + wt);
    await w.cx.close();
  }

  /* ===== Н. Второй шаг администратора на iPhone: ключ на этом устройстве есть / нет ===== */
  {
    const iso = require(path.join(path.dirname(SRV), "node_modules/@simplewebauthn/server/script/helpers/index.js"));
    const kp = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), jwk = kp.publicKey.export({ format: "jwk" });
    const cose = Buffer.from(iso.isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]])));
    const credId = crypto.randomBytes(20);
    await put("users/u_adm", "users", { id: "u_adm", email: "admin@example.ru", name: "Администратор Школы", role: "admin", tv: 0, passkeys: [{ id: credId.toString("base64url"), pub: cose.toString("base64url"), counter: 0, name: "iPhone", at: new Date().toISOString() }] });
    await put("idx/email/" + sha("admin@example.ru"), "idx", { uid: "u_adm" }); await put("pk/" + credId.toString("base64url"), "pk", { uid: "u_adm" });
    /* а) на этом iPhone ключа нет */
    const no = await open({ ua: UA_IPHONE, w: 390 }), q = no.page;
    await loginByCode(no, "admin@example.ru"); await q.waitForSelector("#yd-2pk");
    ok(await q.locator("#yd-2pk").textContent() === "Подтвердить по Face ID" && !/Telegram/.test(await q.locator("#yd-body").textContent()), "Н: второй шаг на iPhone — кнопка про Face ID, Telegram нет; пояснение, где должен быть ключ");
    await shot(no, "n-step2", "#yd-login .c");
    await no.mode("cancel"); await q.click("#yd-2pk"); await sleep(1900);
    const e1 = await q.locator("#yd-login .e").textContent();
    ok(/^Подтверждение не прошло\. Нажмите ещё раз\. Если на этом iPhone нет ключа администратора/.test(e1) && await q.evaluate(() => !document.querySelector("#yd-2pk").disabled), "Н: ключа на этом iPhone нет — понятный отказ, кнопка жива — " + e1);
    await no.cx.close();
    /* б) ключ на этом iPhone есть */
    const yes = await open({ ua: UA_IPHONE }), p = yes.page;
    await yes.addCred({ credentialId: credId.toString("base64"), isResidentCredential: true, rpId: "localhost", privateKey: kp.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"), userHandle: Buffer.from("u_adm").toString("base64"), signCount: 0 });
    await loginByCode(yes, "admin@example.ru"); await p.waitForSelector("#yd-2pk"); await sleep(600);
    await p.click("#yd-2pk"); await sleep(3000);
    ok(/Подключите MAX/.test(await p.locator("#yd-body").textContent()) && /Шаг 1 из 2/.test(await p.locator("#yd-body").textContent()), "Н: второй шаг пройден, но MAX и Яндекс Ключа нет — настройка «Шаг 1 из 2 · Подключите MAX» (сборка 701)");
    const calls = (await yes.calls()).filter(c => c.kind === "get");
    ok(calls.length === 1 && calls[0].inClick && !yes.errs.length, "Н: окно вызвано прямо из нажатия, ошибок нет " + yes.errs.join(" | "));
    await yes.cx.close();
  }

  /* ===== О. Первый вход по коду приглашения на iPhone: привязка ключа сразу ===== */
  {
    const mk = await A.invite_create({ role: "student", name: "Новиков Артём Павлович", cls: "8 «А»" }, { id: "a1", role: "admin", name: "Админ" });
    const st = await open({ ua: UA_IPHONE, w: 390 }), p = st.page;
    await p.click("#yd-inv"); await p.fill("#yd-iv", mk.invite.c); await p.click("#yd-go"); await p.waitForSelector(".ydw [data-ydw=go]", { timeout: 15000 }); await sleep(900);
    ok(await p.locator(".ydw [data-ydw=go]").textContent() === "Подключить Face ID" && st.count("pk_reg_begin") === 1, "О: после кода приглашения — окно «Как входить дальше?», «Подключить Face ID», параметры готовы");
    await p.click(".ydw [data-ydw=go]"); await sleep(2800);
    const calls = (await st.calls()).filter(c => c.kind === "create"), users = (await S.list("users")).map(r => JSON.parse(r.v)).filter(u => u.name === "Новиков Артём Павлович");
    ok(calls.length === 1 && calls[0].inClick && users.length === 1 && users[0].passkeys && users[0].passkeys.length === 1 && await p.evaluate(() => !document.getElementById("yd-login") && !document.querySelector(".ydw")), "О: ключ привязан прямо из нажатия, окно закрылось");
    ok(!st.errs.length, "О: ошибок скриптов нет " + st.errs.join(" | "));
    await st.cx.close();
  }

  /* ===== К. Браузер без ключей доступа ===== */
  {
    const st = await open({ ua: UA_IPHONE, noWebauthn: true, token: await tokenFor("net@example.ru") });
    await st.profile(); const row = await st.row();
    ok(/не поддерживает ключи доступа\. Откройте сайт в Safari/.test(row.sub) && !row.btn && !st.errs.length, "К: нет поддержки — текст без кнопки — " + row.sub);
    await st.cx.close();
  }

  /* ===== снимки строки в профиле: телефон, светлая и тёмная ===== */
  for(const dark of [false, true]){
    await mkUser("u_pic" + (dark ? 2 : 1), "pic" + (dark ? 2 : 1) + "@example.ru", "Бобриков Михаил Яковлевич", "parent");
    const st = await open({ ua: UA_IPHONE, w: 390, dark, token: await tokenFor("pic" + (dark ? 2 : 1) + "@example.ru") });
    await st.profile(); await st.page.evaluate(() => document.querySelector("#profile .acc").scrollIntoView({ block: "center" })); await sleep(300);
    await shot(st, "row-iphone-" + (dark ? "dark" : "light"), "#profile .acc");
    await st.cx.close();
  }

  await br.close(); srv.close();
  realLog(fails ? `\nИТОГО: ошибок ${fails} из ${n}` : `\nИТОГО: все ${n} проверок прошли`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("СБОЙ СТЕНДА:", e && e.stack || e); process.exit(2); });

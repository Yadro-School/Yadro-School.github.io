/* Legacy bundled site compatibility only. The new site owns the versioned snapshot contract and notification choices.
   No pupil/teacher names, roles other than student, or credentials are sent here. */
(function () {
  if (window.yadroNativeIntegration === true) return;
  var h;
  try { h = window.webkit.messageHandlers.yadroNative; } catch (_) {}
  if (!h) return;
  var DAYS = 21, ready = false, previous = "", lastAt = 0, cleared = false;
  function send(type, extra) { try { h.postMessage(Object.assign({type: type}, extra || {})); } catch (_) {} }
  function signed() { try { return !!localStorage.getItem("yadro-token"); } catch (_) { return false; } }
  function ownStudent() {
    try { return signed() && ME_ROLE === "student" && !VA.role && !stfOn(); }
    catch (_) { return false; }
  }
  function clear() {
    if (!cleared) { cleared = true; ready = false; previous = ""; send("clearSession"); }
  }
  function time(day, raw) {
    var m = /^\s*(\d{1,2})[:.](\d{2})/.exec(raw || "");
    if (!m) return 0;
    var d = new Date(day); d.setHours(+m[1], +m[2], 0, 0); return d.getTime();
  }
  function snapshot() {
    var now = Date.now(), all = [], today = [], tomorrow = [], d0 = sod(new Date());
    for (var i = 0; i < DAYS; i++) {
      var d = addDays(d0, i);
      if (holidayOf(d)) continue;
      var L = lessonsFor(d).filter(function (x) { return !x.off; }).map(function (x) {
        return {subject: String(x.sub.name || ""), start: time(d, x.time[0]), end: time(d, x.time[1]), room: roomShort(x.room) || ""};
      }).filter(function (x) { return x.subject && x.start && x.end > x.start; });
      if (i === 0) today = L;
      if (i === 1) tomorrow = L;
      all = all.concat(L);
    }
    all.sort(function (a,b) { return a.start - b.start; });
    return {schemaVersion: 1, role: "student",
      currentLesson: all.find(function (x) { return x.start <= now && now < x.end; }) || null,
      nextLesson: all.find(function (x) { return x.start > now; }) || null,
      schedule: all, homework: [], tests: [], grades: [], changes: [], showGrades: false, liveActivity: false,
      day: {totalLessons: today.length, completedLessons: today.filter(function(x){return x.end <= now;}).length,
        end: today.length ? today[today.length-1].end : null, tomorrowFirst: tomorrow[0] || null}};
  }
  function tick() {
    if (!ownStudent()) { clear(); return; }
    cleared = false;
    if (!ready) return;
    try {
      var data = snapshot(), sig = JSON.stringify(data), now = Date.now();
      if (sig === previous && now - lastAt < 15 * 60 * 1000) return;
      previous = sig; lastAt = now; data.generatedAt = now;
      send("widgetSnapshot", {snapshot:data});
    } catch (_) {}
  }
  var orig = window.schForStudent;
  if (typeof orig === "function") window.schForStudent = async function () {
    ready = false;
    var result = await orig.apply(this, arguments);
    if (ownStudent()) ready = Object.keys(DATA.timetable || {}).length > 0 || Object.keys(DATA.weeks || {}).length > 0;
    setTimeout(tick, 50); return result;
  };
  try { if (ownStudent() && SCH_LIVE && typeof orig === "function") window.schForStudent(SCH_LIVE[0], SCH_LIVE[1]); } catch (_) {}
  window.addEventListener("yadro-native", function(e) {
    if (!e.detail || e.detail.type !== "openRoute") return;
    var route = {schedule:"schedule", homework:"homework", grades:"grades", home:"overview", notifications:"overview", chats:"chats"}[e.detail.route];
    if (!route) return;
    var n = 0; (function go() {
      if (document.documentElement.classList.contains("yd-boot") && n++ < 60) { setTimeout(go, 150); return; }
      try { if (signed()) showTab(route, true); } catch (_) {}
    })();
  });
  // Clearing doesn't need network: do it on role/sign-in change even when no schedule refresh occurs.
  setInterval(function(){ if (!ownStudent()) clear(); }, 750);
  setTimeout(tick, 4000); setInterval(function(){if (!document.hidden) tick();}, 30000);
  document.addEventListener("visibilitychange", tick);
  send("ready");
})();

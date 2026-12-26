/* Приложение «Ядро»: расписание для виджета iPhone.
   Берём уроки на три недели вперёд ровно теми же функциями, что рисуют экран «Расписание», и отдаём приложению
   (WidgetBridge.swift, канал yadroWidget). Сами оценки и домашка в виджет не уходят. Вышли из аккаунта — виджет пустеет. */
(function () {
  var h; try { h = window.webkit.messageHandlers.yadroWidget; } catch (e) {}
  if (!h) return;
  var DAYS = 21, last = "", ready = false;
  function send(o) { var s = o ? JSON.stringify(o) : ""; if (s === last) return; last = s; h.postMessage(s); }
  function signed() { try { return !!localStorage.getItem("yadro-token"); } catch (e) { return true; } }
  if (!signed()) { last = "?"; send(null); }

  /* настоящее расписание класса пришло с сервера: до этого на странице может быть пример или пусто */
  var orig = window.schForStudent;
  if (typeof orig === "function") window.schForStudent = async function () {
    ready = false;
    var r = await orig.apply(this, arguments);
    ready = Object.keys(DATA.timetable || {}).length > 0 || Object.keys(DATA.weeks || {}).length > 0;
    setTimeout(tick, 50);
    return r;
  };
  /* данные успели загрузиться раньше, чем браузер дочитал страницу до этого места: спрашиваем ещё раз */
  try { if (SCH_LIVE) window.schForStudent(SCH_LIVE[0], SCH_LIVE[1]); } catch (e) {}

  function two(n) { return (n < 10 ? "0" : "") + n; }
  function time(t) { var m = /^\s*(\d{1,2})[:.](\d{2})/.exec(t || ""); return m ? two(+m[1]) + ":" + m[2] : ""; }
  function short(n) { try { return subjShort(n); } catch (e) { return n; } }

  function snapshot() {
    if (VA.role) return null;                       // «Смотреть как»: чужое расписание в виджет не ставим
    var staff = stfOn(), own = staff && stfRole() === "teacher";
    if (staff && (!own || T5X.loading())) return null;
    if (own) T5X.load(); else if (!ready) return null;
    var days = [], any = 0, d0 = sod(new Date());
    for (var i = 0; i < DAYS; i++) {
      var d = addDays(d0, i), hol = holidayOf(d), L = [];
      if (own) L = T5X.day(d).filter(function (x) { return !x.win; }).map(function (x) {
        var r = T5X.range(x.t); return { n: x.num, s: short(x.name), a: time(r[0]), b: time(r[1]), r: x.room || "", t: x.cls || "" }; });
      else if (!hol) L = lessonsFor(d).map(function (x) {
        var o = { n: +x.num || 0, s: short(x.sub.name), a: time(x.time[0]), b: time(x.time[1]), r: roomShort(x.room), t: x.teacher || "" };
        if (x.off) o.x = 1; else if (x.ch) o.c = 1;
        return o; });
      any += L.length;
      var day = { d: isoDate(d), l: L }; if (hol) day.h = hol.name || "Каникулы";
      days.push(day);
    }
    var who = ME_ROLE === "parent" ? String(DATA.studentName || "") : "";
    return { any: any, o: { v: 1, who: who, days: days } };
  }

  var had = "";
  function tick() {
    if (!signed()) { send(null); return; }
    var s; try { s = snapshot(); } catch (e) { return; }
    if (!s) return;
    if (!s.any && had === s.o.who + "|1") return;    // связь пропала и уроки не загрузились: прежний виджет лучше пустого
    if (s.any) had = s.o.who + "|1";
    send(s.o);
  }
  setTimeout(tick, 4000); setInterval(function () { if (!document.hidden) tick(); }, 30000);
  document.addEventListener("visibilitychange", tick);

  /* нажали на виджет: открыть «Расписание», когда данные человека уже на экране */
  window.yadroOpenTab = function (t) {
    var n = 0; (function go() {
      var c = document.documentElement.classList;
      if (c.contains("yd-boot") && n++ < 60) { setTimeout(go, 150); return; }
      try { if (signed()) showTab(t, true); } catch (e) {}
    })();
  };
})();

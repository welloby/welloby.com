/* Welloby game chat: the server's public chat, live on the site. Runs on the home page (the window on the first screen,
   [data-gamechat="hero"], with a write box; the box further down, [data-gamechat="box"], shows the same lines over the same
   connection) and on chat.html ([data-gamechat="page"], with the write box). It needs community-core.js (window.WC) for the API
   address and the sign-in. Nothing shows until the site API says the chat is on (health: gamechat), and nothing runs
   in the phone apps (html.in-app). Every line is put on the page as text, never as markup.

   The live connection only listens: the room pushes {"t":"hist"}, {"t":"add"}, {"t":"on"}, and tells the writer of a
   website line {"t":"sent"} or {"t":"no"}. A line is written with POST /gamechat/say. The plan: chat-plan.md. */
(function () {
  "use strict";
  var d = document, root = d.querySelector('[data-gamechat="hero"]') || d.querySelector("[data-gamechat]"), WC = window.WC;
  if (!root) return;
  var PAGE = root.getAttribute("data-gamechat") === "page", HERO = root.getAttribute("data-gamechat") === "hero", WRITE = PAGE || HERO;
  var low = HERO ? d.querySelector('[data-gamechat="box"]') : null;   // the lower box: fed from here, no connection of its own
  var lowLog = low && low.querySelector("[data-gc-log]"), lowState = low && low.querySelector("[data-gc-state]"), lowKeep = low ? Number(low.getAttribute("data-max")) || 8 : 0;
  var $ = function (s) { return root.querySelector(s); };
  var log = $("[data-gc-log]"), state = $("[data-gc-state]"), offNote = d.querySelector("[data-gc-off]"), panel = $("[data-gc-panel]") || root;
  var form = $("[data-gc-form]"), input = form && form.querySelector("input"), sendBtn = form && form.querySelector("button");
  var signin = $("[data-gc-signin]"), asLine = $("[data-gc-as]"), note = $("[data-gc-note]"), fresh = $("[data-gc-new]");
  var KEEP = PAGE ? 200 : Number(root.getAttribute("data-max")) || 8;

  function off() {   // the chat is not open here: the page says so, the home box stays hidden
    if (PAGE) { panel.hidden = true; if (offNote) offNote.classList.add("is-on"); }
  }
  if (!WC || d.documentElement.classList.contains("in-app") || !("WebSocket" in window)) { off(); return; }

  var ws = null, sid = "", lastId = 0, gameOn = false, tries = 0, timer = 0, steady = 0, alive = 0, started = false, seen = PAGE;
  var pending = {};   // website lines this page sent that the game has not answered yet
  var early = {};     // answers that came over the live connection before the sending request itself returned

  /* ---------- the lines ---------- */
  var two = function (n) { return (n < 10 ? "0" : "") + n; };
  var clock = function (ts) { var t = new Date(ts); return two(t.getHours()) + ":" + two(t.getMinutes()); };
  var el = function (tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function row(l) {
    var said = l.k === "chat" || l.k === "web" || l.k === "disc";   // a line somebody wrote; a death is shown smaller
    var li = el("li", "gc-l" + (said ? "" : " gc-sys"));
    var t = el("time", "", clock(l.ts));
    t.dateTime = new Date(l.ts).toISOString();
    li.appendChild(t);
    var body = el("span", "gc-t");
    if (said) {
      var n = el("b", "gc-n", l.n);
      n.setAttribute("translate", "no");
      body.appendChild(n);
      // a tag says where a line was written, so nobody on the website or on Discord can pose as a player
      if (l.k !== "chat") { body.appendChild(d.createTextNode(" ")); var w = el("span", "gc-w", l.k === "web" ? "web" : "discord"); w.title = l.k === "web" ? "Written on welloby.com" : "Written in our Discord"; body.appendChild(w); }
      body.appendChild(d.createTextNode(" " + l.m));
    } else body.textContent = l.m;
    li.appendChild(body);
    return li;
  }
  var atEnd = function () { return log.scrollHeight - log.scrollTop - log.clientHeight < 60; };
  function add(lines, all) {
    var stick = all || atEnd(), n = 0;
    if (all) {
      // the history is not read out line by line; on the chat page new lines are, afterwards
      log.setAttribute("aria-live", "off");
      log.textContent = ""; lastId = 0;
      if (PAGE) setTimeout(function () { log.setAttribute("aria-live", "polite"); }, 500);
    }
    (lines || []).forEach(function (l) {
      if (!l || typeof l.id !== "number" || l.id <= lastId) return;
      lastId = l.id;
      if (l.k !== "chat" && l.k !== "web" && l.k !== "disc" && l.k !== "death") return;   // a kind this page does not know is not shown
      log.appendChild(row(l));
      n++;
    });
    while (log.children.length > KEEP) log.removeChild(log.firstChild);
    if (!log.children.length) log.appendChild(el("li", "gc-l gc-sys gc-none", "Nobody has said anything yet today."));
    else if (n) { var none = log.querySelector(".gc-none"); if (none) none.remove(); }
    if (lowLog) {   // the same newest lines in the lower box
      lowLog.textContent = "";
      [].slice.call(log.children, -lowKeep).forEach(function (li) { lowLog.appendChild(li.cloneNode(true)); });
    }
    if (stick) log.scrollTop = log.scrollHeight;
    else if (n && fresh) fresh.hidden = false;
  }
  if (fresh) {
    fresh.addEventListener("click", function () { log.scrollTop = log.scrollHeight; fresh.hidden = true; });
    log.addEventListener("scroll", function () { if (atEnd()) fresh.hidden = true; }, { passive: true });
  }

  /* ---------- what the page says about the connection ---------- */
  function say(s, text) { [state, lowState].forEach(function (e) { if (e) { e.setAttribute("data-s", s); e.textContent = text; } }); }
  function show() {
    if (!ws || ws.readyState !== 1) return;
    if (gameOn) say("live", "Live");
    else say("wait", "The game server is not connected right now");
    box();
  }

  /* ---------- the live connection ---------- */
  function address() {
    var u = new URL(WC.API + "/gamechat/live", location.href);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    return u.href;
  }
  function slow() {   // no live connection: the newest lines the slow way, so the page is not empty
    WC.api("/gamechat").then(function (r) { if (!ws || ws.readyState !== 1) { gameOn = !!r.on; add(r.lines, true); } }).catch(function () { /* resting */ });
  }
  function connect() {
    clearTimeout(timer);
    if (ws || d.hidden || !seen) return;
    var s;
    try { s = new WebSocket(address()); } catch (e) { retry(); return; }
    ws = s;
    if (!started) say("wait", "Connecting");
    // a connection counts as good once it has held for 30 seconds; one that is accepted and dropped keeps backing off
    s.onopen = function () { alive = Date.now(); clearTimeout(steady); steady = setTimeout(function () { if (ws === s) tries = 0; }, 30000); };
    s.onmessage = function (e) {
      alive = Date.now();
      if (e.data === "pong") return;
      var o = null;
      try { o = JSON.parse(e.data); } catch (x) { return; }
      if (!o) return;
      if (o.t === "hist") { started = true; sid = o.sid || ""; gameOn = !!o.on; add(o.lines, true); show(); }
      else if (o.t === "add") add(o.lines);
      else if (o.t === "on") { gameOn = !!o.on; show(); }
      else if (o.t === "sent" || o.t === "no") answered(o);
    };
    s.onclose = function () {
      if (ws !== s) return;
      ws = null; sid = "";
      clearTimeout(steady);
      say("wait", started ? "Connecting again" : "The chat is resting. Back soon.");
      box();
      if (!started) slow();
      retry();
    };
    s.onerror = function () { /* onclose follows */ };
  }
  function retry() {
    if (d.hidden) return;
    tries++;
    timer = setTimeout(connect, Math.min(60000, 2000 * Math.pow(2, Math.min(tries, 5) - 1)) + Math.random() * 1500);
  }
  /* lets go of a connection without waiting for it to close (after a laptop's sleep a close can hang for minutes) */
  function drop() {
    var s = ws;
    if (!s) return;
    ws = null; sid = "";
    clearTimeout(steady);
    s.onopen = s.onmessage = s.onclose = s.onerror = null;
    try { s.close(); } catch (e) { /* closed */ }
  }
  /* a keep-alive every 50 seconds; a connection that does not answer is let go and opened again */
  setInterval(function () {
    if (!ws || ws.readyState !== 1) return;
    if (Date.now() - alive > 75000) { drop(); say("wait", "Connecting again"); box(); connect(); return; }
    try { ws.send("ping"); } catch (e) { /* closing */ }
  }, 50000);
  d.addEventListener("visibilitychange", function () { if (!d.hidden && !ws) { tries = 0; connect(); } });
  addEventListener("online", function () { if (!ws) { tries = 0; connect(); } });

  /* ---------- writing (the chat page) ---------- */
  var cool = 0;
  function tell(text) { if (!note) return; note.textContent = text || ""; note.hidden = !text; }
  function box() {
    if (!WRITE || !form) return;
    var me = WC.me(), live = !!ws && ws.readyState === 1;
    form.hidden = !me;
    signin.hidden = !!me;
    asLine.hidden = !me;
    if (me) asLine.textContent = PAGE ? "You write as " + me.name + ". In the game and in our Discord it shows as [Web] " + me.name + "." : "Shows in the game as [Web] " + me.name;
    var can = !!me && live && gameOn && Date.now() >= cool;
    input.disabled = !me || !live || !gameOn;
    sendBtn.disabled = !can;
    input.placeholder = !live ? "Connecting" : !gameOn ? "The game server is not connected right now" : "Write into the game";
  }
  var WHY = { filter: "The game's chat filter stopped that line.", off: "Website chat is switched off in the game right now.", muted: "The staff muted you in the game chat." };
  function answered(o) {
    if (!pending[o.id]) { early[o.id] = o; setTimeout(function () { delete early[o.id]; }, 15000); return; }
    clearTimeout(pending[o.id]);
    delete pending[o.id];
    tell(o.t === "no" ? (WHY[o.why] || WHY.filter) : "");
  }
  if (WRITE && form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = input.value.replace(/\s+/g, " ").trim();
      if (!text || sendBtn.disabled) return;
      cool = Date.now() + 3000;
      box();
      setTimeout(box, 3050);
      tell("");
      WC.api("/gamechat/say", { body: { text: text, sid: sid } }).then(function (r) {
        if (input.value.replace(/\s+/g, " ").trim() === text) input.value = "";
        if (r && r.id) {
          pending[r.id] = setTimeout(function () { delete pending[r.id]; tell("The game did not answer. Your line may not have shown."); }, 15000);
          if (early[r.id]) answered(early[r.id]);
        }
        input.focus();
      }).catch(function (err) {
        tell((err && err.message) || "That line could not be sent. Try again.");
        input.focus();
      });
    });
    WC.onAuth(box);
  }

  /* ---------- start ---------- */
  WC.ready.then(function () {
    var h = WC.health();
    if (!h || !h.gamechat) { off(); return; }
    root.hidden = false;
    if (low) low.hidden = false;
    if (WRITE) box();
    if (PAGE) { connect(); return; }
    // Kevzy's bubble waits while the window is in the bottom part of a small screen (look.css)
    if (HERO && "IntersectionObserver" in window) new IntersectionObserver(function (es) {
      d.documentElement.classList.toggle("gch-under", es[es.length - 1].isIntersecting);
    }, { rootMargin: "-70% 0px 0px 0px" }).observe(root);
    // the home box opens its connection when it comes into view, so a visit that never scrolls there costs nothing
    if (!("IntersectionObserver" in window)) { seen = true; connect(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); seen = true; connect(); }
    }, { rootMargin: "300px 0px" });
    io.observe(root);
  });
})();

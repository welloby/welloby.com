/* Welloby, December 2026 look: the small things the inner pages can do. Each part runs only where its markup is.
   No part hides or moves anything until it runs (html.js is set in the head), and a page works without this file. */
(function () {
  "use strict";
  var d = document;

  /* FAQ: type a word and only the matching questions stay. [data-find] holds the selector of the rows. */
  var box = d.querySelector("[data-find]");
  if (box) {
    var input = box.querySelector("input");
    var rows = [].slice.call(d.querySelectorAll(box.getAttribute("data-find")));
    var count = d.querySelector("[data-find-n]"), none = d.querySelector("[data-find-none]");
    var groups = [].slice.call(d.querySelectorAll("[data-find-group]"));
    var text = rows.map(function (r) { return r.textContent.toLowerCase(); });
    var opened = [];
    var run = function () {
      var words = input.value.toLowerCase().split(/\s+/).filter(Boolean), shown = 0, hits = [];
      rows.forEach(function (r, i) {
        var ok = words.every(function (w) { return text[i].indexOf(w) >= 0; });
        r.hidden = !ok;
        if (ok) { shown++; hits.push(r); }
      });
      /* rows this search opened close again; a few matches open by themselves */
      opened.forEach(function (r) { r.open = false; });
      opened = [];
      if (words.length && shown <= 3) hits.forEach(function (r) { if (!r.open) { r.open = true; opened.push(r); } });
      groups.forEach(function (g) { g.hidden = !g.querySelector("details:not([hidden])"); });
      if (count) count.textContent = words.length ? shown + " of " + rows.length : rows.length + " questions";
      if (none) none.hidden = shown > 0;
    };
    input.addEventListener("input", run);
    box.addEventListener("submit", function (e) { e.preventDefault(); });
    run();
  }

  /* Rules: a tap turns a card to its answer; "Turn all cards" turns every one, and back. */
  var deck = d.querySelector("[data-cards]");
  if (deck) {
    var cards = [].slice.call(deck.querySelectorAll(".rc-card"));
    var left = d.querySelector("[data-cards-n]"), all = d.querySelector("[data-cards-all]");
    var tell = function () {
      var n = cards.filter(function (c) { return c.getAttribute("aria-pressed") === "true"; }).length;
      if (left) left.textContent = n + " of " + cards.length + " turned";
      if (all) all.textContent = n === cards.length ? "Turn them back" : "Turn all cards";
      /* a screen reader hears the side that shows */
      cards.forEach(function (c) {
        var on = c.getAttribute("aria-pressed") === "true";
        c.querySelector(".rc-q").setAttribute("aria-hidden", on ? "true" : "false");
        c.querySelector(".rc-a").setAttribute("aria-hidden", on ? "false" : "true");
      });
    };
    deck.addEventListener("click", function (e) {
      var c = e.target.closest ? e.target.closest(".rc-card") : null;
      if (!c) return;
      c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") === "true" ? "false" : "true");
      tell();
    });
    if (all) all.addEventListener("click", function () {
      var on = cards.some(function (c) { return c.getAttribute("aria-pressed") !== "true"; });
      cards.forEach(function (c, i) { setTimeout(function () { c.setAttribute("aria-pressed", on ? "true" : "false"); if (i === cards.length - 1) tell(); }, i * 35); });
    });
    tell();
  }

  /* Updates: All, Game or Website */
  var upList = d.querySelector("[data-up-list]");
  if (upList) {
    var upBtns = [].slice.call(d.querySelectorAll("[data-up]")), upNone = d.querySelector("[data-up-none]");
    upBtns.forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.getAttribute("data-up"), n = 0;
        upBtns.forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        [].forEach.call(upList.children, function (li) { var on = !kind || li.getAttribute("data-kind") === kind; li.hidden = !on; if (on) n++; });
        if (upNone) upNone.hidden = n > 0;
      });
    });
  }

  /* Watch: a clip plays while the mouse is on it; a tap or a click starts and stops it. Nothing loads before that. */
  var clips = [].slice.call(d.querySelectorAll("[data-clip]"));
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  clips.forEach(function (fig) {
    var v = fig.querySelector("video"), b = fig.querySelector(".cl-b");
    if (!v || !b) return;
    v.removeAttribute("controls");
    v.muted = true;
    var held = false;
    var stop = function () { v.pause(); fig.classList.remove("is-on"); b.setAttribute("aria-pressed", "false"); };
    var play = function () {
      clips.forEach(function (o) { if (o !== fig && o._stop) o._stop(); });
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      fig.classList.add("is-on");
      b.setAttribute("aria-pressed", "true");
    };
    fig._stop = function () { held = false; stop(); };
    if (!still) {
      fig.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && !held) play(); });
      fig.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && !held) stop(); });
    }
    b.addEventListener("click", function () {
      if (held) { held = false; stop(); }
      else { held = true; play(); }
    });
  });
})();

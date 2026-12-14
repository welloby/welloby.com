/* Plays the rules' two boxes in the first time they come into view. Without this file they simply stand there. */
(() => {
  "use strict";
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const home = document.querySelector(".rl-home");
  if (home && home.getBoundingClientRect().top > innerHeight * .8) {
    home.classList.add("rl-hold");
    const ob = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { ob.disconnect(); home.classList.remove("rl-hold"); } }, { rootMargin: "0px 0px -20% 0px" });
    ob.observe(home);
  }
  for (const el of document.querySelectorAll("[data-rl]")) {
    if (el.getBoundingClientRect().top < innerHeight * .6) continue;      // already being read: leave it alone
    for (const box of el.children) box.querySelectorAll("li").forEach((li, i) => li.style.setProperty("--t", (.35 + i * .045).toFixed(3) + "s"));
    el.classList.add("rl-wait");
    const ob = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      ob.disconnect();
      el.classList.add("rl-play");
      el.classList.remove("rl-wait");
      setTimeout(() => el.classList.remove("rl-play"), 2200);              // hover gets its own quick move back
    }, { rootMargin: "0px 0px -15% 0px" });
    ob.observe(el);
  }
})();

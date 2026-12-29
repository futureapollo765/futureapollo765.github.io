// At the end of Home, another swipe or a few wheel steps open the map.
// Use the same real link for a completed pull, a tap and keyboard access.
const wheelDistance = 300;
const wheelIdle = 380;
const touchSlop = 6;
const fields = "input, textarea, select, [contenteditable], iframe";

export function mountProjectPull(home, contact) {
  const link = home.querySelector("#project-pull");
  const arc = link.querySelector(".pull-progress");
  const root = document.scrollingElement;
  let touch = null;
  let progress = 0;
  let timer;
  let listeners;
  let lastWheel = 0, lastDelta = 0, slowing = false;

  function atEnd() {
    return !home.hidden && root.scrollHeight - root.clientHeight - scrollY <= 1;
  }

  function available() {
    return atEnd() && !document.hidden && !location.hash.startsWith("#projects") &&
      !document.querySelector(".studio-route-cover, dialog[open]") &&
      contact.dataset.state !== "sending" && !document.activeElement?.matches(fields) &&
      (window.visualViewport?.scale ?? 1) === 1;
  }

  function paint(amount) {
    progress = Math.max(0, Math.min(1, amount));
    // Travel beyond the threshold meets resistance. The arc itself always
    // follows the finger, including a reversal from a completely full ring.
    const lift = progress + .18 * Math.tanh(Math.max(0, amount - 1));
    contact.style.setProperty("--contact-lift", -62 * lift + "px");
    link.style.setProperty("--pull-lift", -38 * lift + "px");
    link.style.setProperty("--pull-scale", 1 + .12 * progress);
    arc.style.strokeDashoffset = 100 * (1 - progress);
    link.classList.toggle("ready", progress === 1);
  }

  function reset(event) {
    // Keep the filled button in place until the route cover has crossed it.
    if (progress === 1 && (event?.type === "click" && link.contains(event.target) ||
        event?.type === "hashchange" && location.hash === link.hash)) return;
    clearTimeout(timer);
    touch = null;
    home.classList.remove("pull-wheel", "pull-touch");
    if (progress) paint(0);
  }

  function finishPull() {
    if (progress === 1 && available()) link.click();
    else reset();
  }

  // At the page edge the document doesn't move, so there's no scrollend.
  // Every wheel sample extends the gesture, even after the ring is full.
  function awaitWheelRelease() {
    clearTimeout(timer);
    timer = setTimeout(finishPull, wheelIdle);
  }

  function wheel(event) {
    if (touch || (!progress && !home.contains(event.target))) return;
    if (event.defaultPrevented || event.buttons || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || event.target.closest?.(fields)) { reset(); return; }
    if (event.deltaY < 0) {
      lastWheel = 0;
      reset();
      return;
    }
    if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      if (progress) awaitWheelRelease();
      return;
    }

    const now = performance.now();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1;
    const delta = event.deltaY * unit;
    // Trackpad momentum gets rounded into repeated deltas near the end.
    // Keep ignoring that tail until fresh input accelerates or pauses.
    if (now - lastWheel >= 120 || delta > lastDelta + 1) slowing = false;
    else if (delta < lastDelta) slowing = true;
    lastWheel = now;
    lastDelta = delta;
    if (!available()) { reset(); return; }
    if (event.cancelable) event.preventDefault();
    if (!progress && slowing) return;

    if (progress < 1) {
      home.classList.add("pull-wheel");
      paint(progress + Math.min(120, delta) / wheelDistance);
    }
    awaitWheelRelease();
  }

  function start(event) {
    reset();
    if (event.touches.length !== 1 || !available() || event.defaultPrevented ||
        event.target.closest(fields + ", button, label")) return;
    const { clientX, clientY, identifier } = event.touches[0];
    touch = { clientX, clientY, identifier, dragging:false,
      distance:Math.max(96, Math.min(138, root.clientHeight * .16)) };
  }

  function move(event) {
    if (!touch) return;
    const point = event.touches[0];
    if (event.touches.length !== 1 || point.identifier !== touch.identifier ||
        !event.cancelable || event.defaultPrevented || !available()) { reset(); return; }
    const up = touch.clientY - point.clientY;
    if (!touch.dragging) {
      const sideways = Math.abs(point.clientX - touch.clientX);
      if (Math.max(Math.abs(up), sideways) < touchSlop) return;
      if (up <= sideways) { reset(); return; }
      touch.dragging = true;
      home.classList.add("pull-touch");
    }
    event.preventDefault();
    paint((up - touchSlop) / touch.distance);
  }

  function release(event) {
    if (!touch?.dragging) { reset(); return; }
    if (event.cancelable) event.preventDefault(); // A short pull on the link isn't a tap.
    touch = null;
    if (!event.touches.length) finishPull();
    else reset();
  }

  // Keep non-passive handlers off the rest of the page. A swipe which
  // started above the end is always an ordinary native document scroll.
  function observe(entries) {
    const entry = entries.at(-1);
    link.classList.toggle("is-clipped", entry.intersectionRatio < .9);
    if (!entry.isIntersecting) {
      listeners?.abort();
      listeners = null;
      reset();
      return;
    }
    if (listeners) return;
    listeners = new AbortController();
    const signal = listeners.signal;
    const active = { passive:false, signal };
    const passive = { passive:true, signal };
    // A pointer can cross the sticky header during a two-finger scroll.
    document.addEventListener("wheel", wheel, active);
    home.addEventListener("touchstart", start, passive);
    home.addEventListener("touchmove", move, active);
    home.addEventListener("touchend", release, active);
    home.addEventListener("touchcancel", reset, passive);
    window.addEventListener("scroll", () => { if ((progress || touch) && !atEnd()) reset(); }, passive);
    window.addEventListener("blur", reset, passive);
    for (const name of ["pagehide", "hashchange", "keydown", "click", "studio-motion"]) {
      window.addEventListener(name, reset, { capture:true, signal });
    }
    document.addEventListener("visibilitychange", reset, passive);
  }
  new IntersectionObserver(observe, { threshold:[0, .9] }).observe(link);
}

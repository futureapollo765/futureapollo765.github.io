// One extra gesture at the end of Home opens the same link as a tap or Enter.
const wheelDistance = 480;
const maxWheelStep = wheelDistance / 5; // One large sample can fill at most one fifth.
const wheelIdle = 380;
const swipeFillTime = 500;
const swipeAverageTime = 28;
const swipePeakTime = 1200;
const touchSlop = 6;
const edgeDrift = 20;
const fields = "input, textarea, select, [contenteditable], iframe";

export function mountProjectPull(home, contact) {
  const link = home.querySelector("#project-pull");
  const slot = link.parentElement;
  const arc = link.querySelector(".pull-progress");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let touch = null;
  let approach = null;
  let lastWheel = null;
  let wheelTravel = 0;
  let target = 0, shown = 0;
  let frame = 0, lastFrame = 0;
  let waitingForFill = false;
  let timer;
  let nearby = false;
  let listeners;

  // Measure the stationary footer, never the moving link. Allow small WebKit
  // viewport corrections during a pull without starting one above the edge.
  function atEnd(tolerance = 3) {
    return !home.hidden && slot.getBoundingClientRect().bottom - innerHeight <= tolerance;
  }

  function available() {
    return !home.hidden && !document.hidden && !location.hash.startsWith("#projects") &&
      !document.querySelector(".studio-route-cover, dialog[open]") &&
      contact.dataset.state !== "sending" && !document.activeElement?.matches(fields) &&
      Math.abs((window.visualViewport?.scale ?? 1) - 1) < .01;
  }

  function ownsScroll(target) {
    const field = target.closest?.(fields);
    if (!field) return false;
    // Empty fields occupy much of the phone screen. An ordinary swipe over
    // one is a page gesture. Leave editing and actual nested scrolling alone.
    return !field.matches("input, textarea") ||
      (field.matches("textarea") && field.scrollHeight > field.clientHeight + 1);
  }

  function paint(lift) {
    shown = lift;
    const progress = Math.min(1, shown);
    contact.style.setProperty("--contact-lift", -62 * lift + "px");
    link.style.setProperty("--pull-lift", -38 * lift + "px");
    link.style.setProperty("--pull-scale", 1 + .12 * progress);
    arc.style.strokeDashoffset = 100 * (1 - progress);
    link.classList.toggle("ready", progress === 1 && target >= 1);
  }

  // Safari can batch a whole trackpad flick into a few milliseconds. Follow
  // small movements exactly and limit how much of the arc a frame can skip.
  // The lift, stroke and solid state all use this same displayed distance.
  function update(now) {
    frame = 0;
    const dt = Math.max(0, Math.min(32, now - lastFrame));
    lastFrame = now;
    const remaining = target - shown;
    const fillTime = wheelTravel ? 240 : 170;
    const step = dt / (remaining < 0 ? 105 : fillTime);
    if (!target && !touch) {
      const returning = shown * Math.exp(-dt / 72);
      paint(returning < .002 ? 0 : returning);
    } else {
      paint(Math.abs(remaining) <= step ? target : shown + Math.sign(remaining) * step);
    }
    if (shown !== target) frame = requestAnimationFrame(update);
    if (waitingForFill && shown >= 1) finishPull();
  }

  function follow(amount) {
    target = Math.max(0, Math.min(1, amount)) + .18 * Math.tanh(Math.max(0, amount - 1));
    if (target < 1) link.classList.remove("ready");
    if (reduce.matches || document.documentElement.classList.contains("motion-paused") ||
        home.hidden || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      paint(target);
    } else if (!frame && target !== shown) {
      lastFrame = performance.now();
      frame = requestAnimationFrame(update);
    }
  }

  function reset(event) {
    // Leave the filled ring under the wipe until Home is hidden.
    if (shown >= 1 && (event?.type === "click" && link.contains(event.target) ||
        event?.type === "hashchange" && location.hash === link.hash)) return;
    clearTimeout(timer);
    approach = lastWheel = touch = null;
    waitingForFill = false;
    wheelTravel = 0;
    if (target || shown) follow(0);
    if (!nearby) {
      listeners?.abort();
      listeners = null;
    }
  }

  function finishPull() {
    clearTimeout(timer);
    if (target < 1 || !available() || !atEnd(edgeDrift)) { reset(); return; }
    // A very fast swipe may finish before the last frames have been drawn.
    waitingForFill = shown < 1;
    if (!waitingForFill) link.click();
  }

  // A stationary document at its limit emits no scrollend. Each additional
  // trackpad sample postpones release even when the ring is already full.
  function awaitWheelRelease() {
    clearTimeout(timer);
    timer = setTimeout(finishPull, wheelIdle);
  }

  // Trackpads and wheels share the same DOM event. Closely spaced pixel
  // samples share a travel limit based on elapsed time. A batch in one frame
  // cannot spend a full wheel tick per sample or leave queued travel behind.
  function wheelStep(delta, mode, now) {
    const previous = lastWheel;
    const elapsed = previous ? now - previous.time : Infinity;
    const swipe = mode === 0 && elapsed < (previous?.swipe ? 80 : 42);
    if (!swipe) {
      lastWheel = { time:now, swipe, strength:delta, peak:delta };
      return Math.min(maxWheelStep, delta);
    }
    // WebKit can batch momentum into alternating large and small deltas.
    // Compare recent movement with a peak that outlasts a slow momentum tail.
    // A fresh acceleration out of the trough resumes the pull immediately.
    const strength = delta + previous.strength * Math.exp(-elapsed / swipeAverageTime);
    const renewed = previous.trough != null && strength > previous.trough * 1.5;
    const peak = renewed ? strength : Math.max(strength, previous.peak * Math.exp(-elapsed / swipePeakTime));
    const coasting = strength * 1.5 < peak;
    const trough = coasting ? Math.min(strength, previous.trough ?? strength) : null;
    lastWheel = { time:now, swipe, strength, peak, trough };
    if (coasting) return 0;
    const limit = Math.min(40, elapsed) * wheelDistance / swipeFillTime;
    return Math.min(delta, Math.max(limit, 16 - wheelTravel));
  }

  function wheel(event) {
    if (touch) return;
    if (waitingForFill) reset();
    // Always pass a reversal through to the document scroller on this event.
    if (event.deltaY < 0 || event.defaultPrevented || event.buttons || event.ctrlKey ||
        event.metaKey || event.altKey || event.shiftKey || !available() ||
        ownsScroll(event.target)) { reset(); return; }
    if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      if (wheelTravel) awaitWheelRelease();
      return;
    }

    const now = performance.now();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const delta = event.deltaY * unit;
    const edge = atEnd(wheelTravel ? edgeDrift : 1);
    if (edge && event.cancelable) event.preventDefault();

    // Filter only a decelerating arrival from above. Rounded momentum can
    // repeat the same value a few times. Steady wheel steps work immediately.
    let tail = 0;
    if (approach && now - approach.time < 120) {
      if (delta < approach.delta) tail = 4;
      else if (delta === approach.delta) tail = Math.max(0, approach.tail - 1);
    }
    if (!edge || tail) {
      if (wheelTravel) reset();
      approach = { time:now, delta, tail };
      return;
    }
    approach = null;
    if (wheelTravel < wheelDistance) {
      wheelTravel += wheelStep(delta, event.deltaMode, now);
      follow(wheelTravel / wheelDistance);
    }
    awaitWheelRelease();
  }

  function start(event) {
    reset();
    if (event.touches.length !== 1 || event.defaultPrevented || !available() ||
        !atEnd() || ownsScroll(event.target)) return;
    const { clientX, clientY, identifier } = event.touches[0];
    touch = { clientX, clientY, identifier, dragging:false,
      distance:Math.max(112, Math.min(164, innerHeight * .22)) };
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
      if (up <= sideways || !atEnd(edgeDrift)) { reset(); return; }
      touch.dragging = true;
    }
    event.preventDefault();
    // After claiming the touch, use the same origin in both directions.
    // Below it the page scrolls. Above it the remaining drag fills the ring.
    // Re-measure the edge because Safari can resize its toolbar mid-gesture.
    if (up < -touchSlop || touch.panning) {
      const bottom = scrollY + slot.getBoundingClientRect().bottom - innerHeight;
      touch.panning = up < 0;
      window.scrollTo({ top:bottom + Math.min(0, up), behavior:"instant" });
    }
    follow((up - touchSlop) / touch.distance);
  }

  function release(event) {
    if (!touch?.dragging || event.defaultPrevented) { reset(); return; }
    if (event.cancelable) event.preventDefault(); // A short pull on the link isn't a tap.
    touch = null;
    if (!event.touches.length) finishPull();
    else reset();
  }

  function scrolled() {
    if ((wheelTravel || touch || waitingForFill) && !touch?.panning && !atEnd(edgeDrift)) reset();
  }

  // Install the boundary behavior ahead of arrival so Safari doesn't start
  // a native bounce first. Neither the ring nor the form moves this observer.
  function observe(entries) {
    nearby = entries.at(-1).isIntersecting;
    document.documentElement.classList.toggle("near-project-pull", nearby);
    if (!nearby) {
      // On tall screens the same touch can move the footer out of the
      // observer's margin and back. Keep it until release or cancellation.
      if (!touch?.panning || home.hidden) reset();
      return;
    }
    if (listeners) return;
    listeners = new AbortController();
    const signal = listeners.signal;
    const active = { passive:false, signal };
    const passive = { passive:true, signal };
    document.addEventListener("wheel", wheel, active);
    home.addEventListener("touchstart", start, passive);
    home.addEventListener("touchmove", move, active);
    home.addEventListener("touchend", release, active);
    home.addEventListener("touchcancel", reset, passive);
    window.addEventListener("scroll", scrolled, passive);
    window.addEventListener("blur", reset, passive);
    for (const name of ["pagehide", "hashchange", "pointerdown", "keydown", "click", "studio-motion"]) {
      window.addEventListener(name, reset, { capture:true, signal });
    }
    document.addEventListener("visibilitychange", reset, passive);
  }
  new IntersectionObserver(observe, { rootMargin:"0px 0px 640px" }).observe(slot);
}

// One animation owns wheel smoothing and writes the real document position.
// Never mix a native smooth-scroll tail with competing instant frame updates.
// A trackpad can alternate between large and tiny samples in one gesture.
// Keep the distance and damping independent of how the browser batches them.
const wheelScale = .72;
const rate = 10;
const dragThreshold = 7;
let controller = null;

// Mobile toolbars change innerHeight in the middle of a native swipe. Use
// the same 100svh as the stages, including when measuring an unpinned stage.
const rootStyle = getComputedStyle(document.documentElement);
export function layoutHeight() {
  return parseFloat(rootStyle.minHeight) || document.documentElement.clientHeight;
}

export function onLayoutResize(callback) {
  let width = innerWidth, height = layoutHeight();
  window.addEventListener("resize", () => {
    const nextHeight = layoutHeight();
    if (width === innerWidth && height === nextHeight) return;
    width = innerWidth;
    height = nextHeight;
    callback();
  });
}

export function interruptScrollMotion() {
  controller?.interrupt();
}

// A shortcut uses the same spring as the wheel. Its direction stays unset
// so the first physical input can take over from the current visible position.
export function scrollHomeTo(top, animate = true) {
  interruptScrollMotion();
  if (animate && controller?.available()) controller.glide(top);
  else window.scrollTo({ top, behavior: "instant" });
}

export function mountScrollMotion() {
  const home = document.querySelector("#home-view");
  const root = document.scrollingElement;
  if (controller) return controller.interrupt;
  if (!home || !root) return () => {};

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let direction = 0;
  let position = 0;
  let target = 0;
  let velocity = 0;
  let observed = 0;
  let previousTime = 0;
  let previousFrame = 0;
  let frame = 0;
  let drift = 0;

  function interrupt() {
    cancelAnimationFrame(frame);
    frame = 0;
    direction = velocity = drift = 0;
    position = target = observed = window.scrollY;
  }

  function available() {
    return !home.hidden && !document.hidden && !reduce.matches &&
      !document.documentElement.classList.contains("motion-paused") &&
      location.hash.split("/")[0] !== "#projects";
  }

  function glide(top) {
    target = top;
    previousFrame = previousTime = performance.now();
    frame = requestAnimationFrame(animate);
  }

  function ownsVerticalScroll(event) {
    for (const node of event.composedPath()) {
      if (node === root || node === document.body) break;
      if (!(node instanceof Element)) continue;
      if (node.matches("input, select, textarea, iframe, video[controls], audio[controls], dialog, .projects-map") || node.isContentEditable) return true;
      // Selected work and the timeline handle horizontal swipes only. Passing
      // a vertical gesture over either strip must not switch to native scrolling.
      const { overflowY } = getComputedStyle(node);
      if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1) return true;
    }
    return false;
  }

  function animate(now) {
    // Readback identifies our own asynchronous scroll events; it never feeds
    // browser rounding back into the floating-point spring on the next frame.
    if (!available() || document.querySelector("dialog[open]") || Math.abs(window.scrollY-observed)>1) {
      interrupt();
      return;
    }
    const limit=Math.max(0,root.scrollHeight-root.clientHeight);
    target=Math.max(0,Math.min(limit,target));
    position=Math.max(0,Math.min(limit,position));
    const dt=Math.max(0,(now-previousFrame)/1000);
    previousFrame=now;
    const offset=position-target, slope=velocity+rate*offset, decay=Math.exp(-rate*dt);
    const next=target+(offset+slope*dt)*decay;
    velocity=(velocity-rate*slope*dt)*decay;
    // Browser edge rounding must never move against input.
    const bounded=Math.max(Math.min(position,target),Math.min(Math.max(position,target),next));
    if (bounded!==next) velocity=0;
    position=bounded;
    // Keep fractional trackpad samples accumulating throughout a gesture,
    // including samples too small to change a rounded scrollY individually.
    const settled=Math.abs(target-position)<.1 && Math.abs(velocity)<1 && now-previousTime>=100;
    if (settled) position=target;
    window.scrollTo({top:position,behavior:"instant"});
    observed=window.scrollY;
    if (settled) { frame=0; direction=velocity=0; }
    else frame=requestAnimationFrame(animate);
  }

  function wheel(event) {
    if (!available() || document.querySelector("dialog[open]")) { interrupt(); return; }
    if (event.deltaX === 0 && event.deltaY === 0) return;
    if (event.buttons || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      interrupt();
      return;
    }
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      // WebKit may restore an older document position on a stray sideways
      // sample. Accumulate small deltas so even a slow deliberate swipe can
      // take over, using the same threshold as dragging a project row.
      if (!direction || event.deltaMode !== 0 || !event.cancelable || event.defaultPrevented) return;
      drift += event.deltaX;
      if (Math.abs(drift) < dragThreshold && !ownsVerticalScroll(event)) event.preventDefault();
      return;
    }
    if (event.defaultPrevented || !event.cancelable || ownsVerticalScroll(event)) {
      interrupt();
      return;
    }
    drift = 0;
    const now = performance.now();
    const actual = window.scrollY;
    const limit = Math.max(0, root.scrollHeight - root.clientHeight);
    if (actual < 0 || actual > limit || !limit) { interrupt(); return; }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1;
    const delta = event.deltaY * unit * wheelScale;
    if (!Number.isFinite(delta)) return;

    const sign = Math.sign(delta);
    const fresh = !frame || sign !== direction || Math.abs(actual-observed)>1;
    if (fresh) {
      // Cancel any one-shot native glide (for example a section link) once,
      // then let this RAF be the sole owner. Reversal drops the old impulse.
      window.scrollTo({top:actual,behavior:"instant"});
      position = target = observed = window.scrollY;
      velocity = 0;
      previousFrame=now;
    }

    // Document position selects the index station. Presentation animations
    // must never clamp wheel travel or build a queue of skipped stages.
    const destination = Math.max(0, Math.min(limit, target + delta));
    if ((destination === 0 && actual === 0) || (destination === limit && actual === limit)) {
      // Natural document edges retain their ordinary browser behavior.
      interrupt();
      return;
    }

    event.preventDefault();
    previousTime = now;
    direction = sign;
    target = destination;
    if (!frame) frame=requestAnimationFrame(animate);
  }

  // Keep the document-level nonpassive wheel listener off the map and off
  // motion-disabled pages. Other input only relinquishes a live wheel gesture.
  function configure() {
    window.removeEventListener("wheel", wheel);
    if (available()) {
      window.addEventListener("wheel", wheel, {passive:false});
    } else interrupt();
  }
  window.addEventListener("scroll", () => {
    if (frame && Math.abs(window.scrollY-observed)>1) interrupt();
  }, {passive:true});
  // Physical input takes ownership before controls and native navigation.
  // A reading scene may hand off focus with preventScroll as its old note
  // fades; that programmatic focus change must not cancel the wheel glide.
  for (const event of ["pointerdown", "touchstart", "keydown", "click"]) {
    window.addEventListener(event, interrupt, {capture:true, passive:true});
  }
  function settingsChanged() {
    interrupt();
    configure();
  }
  for (const event of ["hashchange", "popstate", "pagehide", "studio-motion"]) {
    window.addEventListener(event, settingsChanged);
  }
  // The first pageshow can arrive after a visitor has started scrolling
  // while images load. Only a return from the back/forward cache needs a reset.
  window.addEventListener("pageshow", event => {
    if (event.persisted) settingsChanged();
  });
  onLayoutResize(interrupt);
  document.addEventListener("visibilitychange", settingsChanged);
  reduce.addEventListener("change", settingsChanged);
  new MutationObserver(configure).observe(home, {attributes:true, attributeFilter:["hidden"]});
  configure();
  controller = { interrupt, available, glide };
  return interrupt;
}

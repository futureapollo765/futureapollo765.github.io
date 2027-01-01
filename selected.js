import { t, translate, versionCount } from "./language.js";
import { favorites, projects, findProject } from "./project-data.js";
import { addVersionBadge } from "./project-versions.js?v=2";
import { redirectIcon } from "./icons.js";

const svg = path => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${path}"/></svg>`;
const modulo = (value, limit) => ((value % limit) + limit) % limit;

function labelCard(link, project) {
  const versions = project.group ? " · " + versionCount(project.group.versions.length) : "";
  link.setAttribute("aria-label", t(project.author ? "openBy" : "openTitle", project) + versions);
  const author = link.querySelector(".sf-author");
  if (author) author.textContent = t("by", project);
}

function projectCard(project, large) {
  const link = document.createElement("a");
  link.className = large ? "sf-poster" : "sf-tile";
  link.href = `#projects/${project.id}`;
  link.draggable = false;
  const art = document.createElement("span");
  art.className = "sf-art";
  const image = new Image(480, 360);
  // Set loading before src so offscreen catalog cards and their loop copies
  // do not eagerly download the entire archive when this section mounts.
  image.loading = "lazy";
  image.src = new URL(project.thumbnail, import.meta.url);
  image.alt = "";
  image.decoding = "async";
  image.draggable = false;
  art.append(image);
  addVersionBadge(art, project);
  link.append(art);

  const caption = document.createElement("span");
  caption.className = "sf-caption";
  const title = document.createElement("span");
  title.className = "sf-title";
  title.dir = "auto";
  title.textContent = project.title;
  caption.append(title);
  if (large && project.author) {
    const author = document.createElement("span");
    author.className = "sf-author";
    caption.append(author);
  }
  const action = document.createElement("span");
  action.className = "sf-open";
  action.innerHTML = `<span data-i18n="openProject"></span>${redirectIcon}`;
  link.append(caption, action);
  labelCard(link, project);
  return link;
}

function repeatedGroup(original) {
  const copy = original.cloneNode(true);
  copy.setAttribute("aria-hidden", "true");
  for (const link of copy.querySelectorAll("a")) {
    link.removeAttribute("id");
    link.tabIndex = -1;
  }
  return copy;
}

function makeLane(viewport, projects, large, speed, key) {
  const track = document.createElement("div");
  track.className = "sf-runner";
  const original = document.createElement("div");
  original.className = "sf-group";
  original.append(...projects.map(project => {
    const card = projectCard(project, large);
    card.id = `selected-${key}-${project.id}`;
    // Every visual loop copy points back to the one keyboard-accessible card.
    card.dataset.returnFocus = card.id;
    return card;
  }));
  track.append(original);
  viewport.append(track);
  viewport.classList.toggle("sf-static", projects.length < 2);

  let width = 0;
  let position = 0;
  let keyboardFocused = false;
  let hovered = null;
  let running = false;
  let carry = 0;
  let down = null;
  let suppressClickUntil = 0;

  function paint() {
    // Keep fractional pixels in the animation. WebKit rounds scrollLeft and
    // may report a previous position while its scrolling thread catches up.
    track.style.transform = `translate3d(${-position}px, 0, 0)`;
  }

  function measure() {
    const nextWidth = original.getBoundingClientRect().width;
    if (!viewport.clientWidth || !nextWidth || projects.length < 2) return;
    const phase = width ? modulo(position, width) / width : 0;
    width = nextWidth;
    // One period on the left and enough copies on the right cover the viewport
    // at both ends of the wrap, including when only two projects are available.
    const copies = 2 + Math.ceil(viewport.clientWidth / width);
    if (track.children.length !== copies) {
      if (track.firstElementChild === original) track.prepend(repeatedGroup(original));
      while (track.children.length < copies) track.append(repeatedGroup(original));
      while (track.children.length > copies) track.lastElementChild.remove();
    }
    position = width * (1 + phase);
    paint();
    if (keyboardFocused && original.contains(document.activeElement)) reveal(document.activeElement);
  }

  function advance(distance) {
    position = width + modulo(position + distance - width, width);
    paint();
  }

  function reveal(link) {
    if (!width) return;
    const card = link.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    // The original group has an extra copy on both sides. Keep the actual
    // focused anchor on screen, including when wrapping from End to Home.
    position += card.left + card.width / 2 - frame.left - frame.width / 2;
    paint();
  }

  function move(deltaSeconds) {
    if (!width || down || keyboardFocused || hovered) return;
    // A released drag gradually settles back into this row's own direction.
    const decay = Math.exp(-deltaSeconds / .19);
    advance(speed * deltaSeconds + carry * .19 * (1 - decay));
    carry *= decay;
    if (Math.abs(carry) < 1) carry = 0;
  }

  function setRunning(enabled) {
    running = enabled;
    if (!enabled) carry = 0;
  }

  function setHover(project) {
    if (hovered === project) return;
    hovered?.classList.remove("is-hovered");
    hovered = project;
    hovered?.classList.add("is-hovered");
    if (hovered) carry = 0;
  }

  function updateHover(event, target) {
    // Touch-generated pointer events must not leave a row stuck on hover.
    if (event.pointerType === "touch") return;
    const project = target instanceof Element ? target.closest("a") : null;
    setHover(project && viewport.contains(project) ? project : null);
  }
  function hover(event) {
    if (!down && viewport.contains(event.target)) updateHover(event, event.target);
  }
  viewport.addEventListener("pointerleave", () => setHover(null));
  viewport.addEventListener("pointerout", event => {
    if (hovered && !hovered.contains(event.relatedTarget)) setHover(null);
  });
  window.addEventListener("blur", () => setHover(null));
  viewport.addEventListener("wheel", event => {
    if (!width || down || event.ctrlKey || event.metaKey || event.altKey) return;
    const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
    if (!dx || (!event.shiftKey && Math.abs(dx) <= Math.abs(event.deltaY))) return;
    if (event.cancelable) event.preventDefault();
    carry = 0;
    advance(dx * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientWidth : 1));
  }, { passive: false });

  viewport.addEventListener("focusin", event => {
    keyboardFocused = event.target.matches(":focus-visible");
    if (keyboardFocused) {
      carry = 0;
      reveal(event.target);
    }
  });
  viewport.addEventListener("focusout", event => {
    if (!viewport.contains(event.relatedTarget)) keyboardFocused = false;
  });
  viewport.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const link = event.target.closest("a");
    if (!link || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    keyboardFocused = true;
    carry = 0;
    const index = Array.from(link.parentElement.children).indexOf(link);
    let next = modulo(index + (event.key === "ArrowLeft" ? -1 : 1), projects.length);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = projects.length - 1;
    const target = original.children[next];
    target.focus({ preventScroll: true });
  });

  viewport.addEventListener("pointerdown", event => {
    if (!width || down || !event.isPrimary || event.button !== 0) return;
    keyboardFocused = false;
    if (event.pointerType === "touch") setHover(null);
    carry = 0;
    suppressClickUntil = 0;
    down = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      lastX: event.clientX, time: event.timeStamp, velocity: 0, dragging: false, vertical: false,
    };
  });
  window.addEventListener("pointermove", event => {
    if (down?.id !== event.pointerId || down.vertical) return;
    if (!down.dragging) {
      const dx = Math.abs(event.clientX - down.x);
      const dy = Math.abs(event.clientY - down.y);
      if (Math.max(dx, dy) < 7) return;
      if (dy > dx) {
        down.vertical = true;
        return;
      }
      down.dragging = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("is-scrubbing");
    }
    const distance = down.lastX - event.clientX;
    const seconds = Math.max(.008, (event.timeStamp - down.time) / 1000);
    const blend = 1 - Math.exp(-seconds / .04);
    down.velocity += (distance / seconds - down.velocity) * blend;
    down.time = event.timeStamp;
    down.lastX = event.clientX;
    advance(distance);
  });

  function release(event) {
    if (down?.id !== event.pointerId) return;
    const gesture = down;
    down = null;
    // Pointer capture retargets hover events while dragging. Use the real
    // release position so a card under the pointer stays still afterward.
    updateHover(event, event.type === "pointerup"
      ? document.elementFromPoint(event.clientX, event.clientY) : null);
    if (gesture.vertical || gesture.dragging) suppressClickUntil = performance.now() + 600;
    if (gesture.dragging) {
      viewport.classList.remove("is-scrubbing");
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
      if (running && !hovered && event.type === "pointerup") {
        const limit = Math.min(1400, viewport.clientWidth * 2.2);
        const velocity = event.timeStamp - gesture.time < 95 ? gesture.velocity : 0;
        carry = Math.max(-limit, Math.min(limit, velocity)) - speed;
      }
    }
  }
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  viewport.addEventListener("lostpointercapture", event => {
    if (event.target === viewport) release(event);
  });
  viewport.addEventListener("click", event => {
    if (event.detail && performance.now() < suppressClickUntil) event.preventDefault();
  });
  viewport.addEventListener("dragstart", event => event.preventDefault());
  new ResizeObserver(measure).observe(viewport);
  measure();
  return { move, setRunning, hover };
}

export function mountSelectedWork() {
  const mount = document.querySelector("[data-selected-work]");
  if (!mount || mount.childElementCount) return;
  if (!favorites.length && !projects.length) {
    mount.closest("section").hidden = true;
    return;
  }

  mount.innerHTML = `
    <div class="sf-heading">
      <div><p class="sf-collection" data-i18n="${favorites.length ? "favorites" : "scratchProjects"}"></p><h2 id="featured-title" data-i18n="selected"></h2></div>
      <div class="sf-controls">
        <span class="sf-scrub-hint" aria-hidden="true" data-i18n="drag"></span>
        <button type="button" class="sf-pause"></button>
      </div>
    </div>
    <span class="sf-key-help" id="sf-key-help" data-i18n="rowHelp"></span>
    <div class="sf-stage sf-lane" role="group" data-label="publicFavorites" aria-describedby="sf-key-help" aria-keyshortcuts="ArrowLeft ArrowRight Home End"></div>
    <div class="sf-ribbon sf-lane" role="group" data-label="firstRow" aria-describedby="sf-key-help" aria-keyshortcuts="ArrowLeft ArrowRight Home End"></div>
    <div class="sf-ribbon sf-lane" role="group" data-label="secondRow" aria-describedby="sf-key-help" aria-keyshortcuts="ArrowLeft ArrowRight Home End"></div>`;

  const start = Math.max(0, favorites.findIndex(project => project.id === 1406787990));
  const featured = [...favorites.slice(start), ...favorites.slice(0, start)];
  // Interleave the source catalog between the compact rows. Every public
  // project appears once across these two original groups, in source order.
  const catalogRows = [projects.filter((_, i) => i % 2 === 0), projects.filter((_, i) => i % 2 === 1)];
  const pause = mount.querySelector(".sf-pause");
  const upper = mount.querySelector(".sf-stage");
  const lower = [...mount.querySelectorAll(".sf-ribbon")];
  const lanes = [];
  if (featured.length) lanes.push(makeLane(upper, featured, true, 24, "favorites"));
  else upper.hidden = true;
  // Pixels per second. Both ribbons travel right, with a slower last row.
  catalogRows.forEach((row, i) => {
    if (row.length) lanes.push(makeLane(lower[i], row, false, i ? -22 : -30, `projects-${i + 1}`));
    else lower[i].hidden = true;
  });
  // WebKit fires pointermove when scrolling brings a card under a stationary
  // mouse. Compare window coordinates even outside this section. movementX/Y
  // alone can be zero for genuine trackpad movement in WebKit.
  let pointerX, pointerY;
  function rememberPointer(event) {
    pointerX = event.clientX;
    pointerY = event.clientY;
  }
  window.addEventListener("wheel", rememberPointer, { capture: true, passive: true });
  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return;
    const moved = pointerX === undefined ? event.movementX || event.movementY
      : pointerX !== event.clientX || pointerY !== event.clientY;
    rememberPointer(event);
    if (moved && mount.contains(event.target)) lanes.forEach(lane => lane.hover(event));
  }, { capture: true, passive: true });
  if (![featured, ...catalogRows].some(row => row.length > 1)) {
    mount.classList.add("sf-static-collection");
    return;
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let inView = false;
  let paused = false;
  let frame = 0;
  let lastTime = 0;

  function animate(time) {
    const delta = Math.min(100, Math.max(0, time - lastTime)) / 1000;
    lastTime = time;
    for (const lane of lanes) lane.move(delta);
    frame = requestAnimationFrame(animate);
  }

  function sync() {
    const globalPause = document.documentElement.classList.contains("motion-paused") || reduced.matches;
    const label = t(globalPause ? "rowsPaused" : paused ? "resumeRows" : "pauseRows");
    if (pause.title !== label) {
      pause.title = label;
      pause.setAttribute("aria-label", label);
      pause.innerHTML = svg(paused || globalPause ? "m8 5 11 7-11 7z" : "M9 5v14m6-14v14");
    }
    pause.disabled = globalPause;
    const running = inView && !document.hidden && !paused && !globalPause;
    lanes.forEach(lane => lane.setRunning(running));
    if (!running) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  translate(mount);
  window.addEventListener("studio-language", () => {
    // Include the repeated groups used for seamless wrapping.
    for (const link of mount.querySelectorAll(".sf-lane a")) {
      labelCard(link, findProject(link.hash.slice("#projects/".length)));
    }
    sync();
  });
  pause.addEventListener("click", () => { paused = !paused; sync(); });
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }).observe(mount);
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
}

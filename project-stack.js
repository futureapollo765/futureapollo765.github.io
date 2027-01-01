import { t, language, dateLabel, numberLabel, versionCount, translate } from "./language.js";
import { latestProject } from "./project-data.js";
import { stackIcon, versionName } from "./project-versions.js?v=2";
import { redirectIcon } from "./icons.js";
import { clamp, cardSpread, spacing, stackPose, settleCard, dragPosition, releaseCard, releaseWheel } from "./stack-motion.js";

const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="${path}"/></svg>`;
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const normalize = text => text.toLocaleLowerCase(language.locale).normalize("NFKC").trim();

function describe(project, versions) {
  const latest = versions && project === latestProject(project);
  const version = versions ? versionName(project) ?? "" : "";
  const time = Date.parse(project.sharedAt);
  const date = Number.isFinite(time) ? dateLabel(time) : "";
  const count = !versions && project.group?.versions.length;
  const label = [project.title, latest && t("latest"), version, date, count && versionCount(count)].filter(Boolean).join(", ");
  const query = versions ? [version, project.uploadTitle, latest && t("latest")].filter(Boolean).join(" ") : project.title;
  return { project, latest, version, date, count, label, query: normalize(query) };
}

function createCard(entry) {
  const {project, latest, version, date, count, label} = entry;
  const card = document.createElement("div");
  card.className = "stack-card";
  card.id = "stack-card-" + project.id;
  card.setAttribute("role", "option");
  card.setAttribute("aria-label", label);
  card.innerHTML = `
    <div class="stack-caption">
      <div class="stack-heading"><b dir="auto"></b><span></span></div>
      <div class="stack-edition"></div>
    </div>`;
  // Each upload owns its artwork. Even identical-looking releases have
  // separate Scratch IDs, cache revisions, labels and share dates.
  const image = new Image(480, 360);
  image.alt = "";
  image.draggable = false;
  image.src = project.thumbnail;
  card.prepend(image);
  card.querySelector("b").textContent = project.title;
  if (project.title.length > 24) card.classList.add("long-title");
  card.querySelector(".stack-heading span").textContent = date;
  const edition = card.querySelector(".stack-edition");
  if (count) {
    edition.innerHTML = stackIcon;
    edition.append(numberLabel(count));
  } else {
    const [number, editionName] = version.split(" · ");
    if (latest || editionName) {
      const mark = document.createElement("span");
      mark.textContent = latest ? t("latest") : editionName;
      edition.append(mark);
    }
    if (number) {
      const value = document.createElement("bdi");
      value.textContent = number;
      edition.append(value);
    }
  }
  return card;
}

// The same top-layer picker works over both the map and an open player.
// Browsing never changes a route or reloads an iframe. Only choose() commits.
export function openProjectStack({trigger, origin, items, current, versions = false, canMove, choose, closed}) {
  const all = items.map(project => describe(project, versions));
  const dir = language.dir === "rtl" ? -1 : 1;
  const panel = document.createElement("dialog");
  panel.className = "project-stack";
  panel.setAttribute("aria-labelledby", "stack-title");
  panel.innerHTML = `
    <div class="stack-shade"></div>
    <header class="stack-header">
      <h2 id="stack-title">${stackIcon}<span data-i18n="${versions ? "version" : "find"}"></span></h2>
      ${versions ? '<button type="button" class="stack-latest" data-i18n="latest"></button>' : ""}
      <label class="stack-search">
        ${icon("M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5")}
        <input type="search" dir="auto" autocomplete="off" spellcheck="false" enterkeyhint="search">
      </label>
      <button type="button" class="stack-round stack-close" data-label="closeStack">${icon("M5 5l14 14M19 5 5 19")}</button>
    </header>
    <div class="stack-stage" role="listbox" aria-labelledby="stack-title" aria-describedby="stack-help" tabindex="0" autofocus></div>
    <p class="stack-empty" role="status" data-i18n="noMatches" hidden></p>
    <footer class="stack-footer">
      <div class="stack-controls">
        <button type="button" class="stack-round stack-prev" data-label="previousCard">${icon("M20 12H4m7-7-7 7 7 7")}</button>
        <span class="stack-count" dir="ltr"></span>
        <button type="button" class="stack-round stack-next" data-label="nextCard">${icon("M4 12h16m-7-7 7 7-7 7")}</button>
      </div>
      <label class="stack-ruler">
        <span class="stack-ticks" aria-hidden="true"></span>
        <input type="range" min="1" step="1" aria-labelledby="stack-title">
      </label>
      <div class="stack-actions">
        <button type="button" class="stack-confirm">
          <span data-i18n="${versions ? "useVersion" : "openProject"}"></span>
          ${versions ? icon("M4 12l5 5L20 6") : redirectIcon}
        </button>
      </div>
      <p id="stack-help"><span data-i18n="stackBrowse"></span><span data-i18n="swipe"></span></p>
    </footer>`;
  translate(panel);
  const get = name => panel.querySelector(".stack-" + name);
  const stage = get("stage"), search = get("search").querySelector("input");
  const slider = get("ruler").querySelector("input"), ticks = get("ticks");
  const previous = get("prev"), next = get("next"), confirm = get("confirm");
  const latest = get("latest"), counter = get("count"), empty = get("empty");
  const bars = [get("header"), get("footer")], shade = get("shade");
  search.placeholder = t(versions ? "searchVersions" : "searchTitles");
  search.setAttribute("aria-label", search.placeholder);
  const nodes = new Map();
  let entries = all;
  let position = Math.max(0, items.indexOf(current)), target = position, speed = 0;
  let active = -1, frame = 0, lastTime = 0, drag = null;
  let wheelTimer = 0, wheelStart = 0;
  let progress = canMove() ? 0 : 1, closing = false, choosing = false;
  let source = origin, focusAfter = trigger;
  let box, stageBox, width, caption, vertical;
  const last = () => entries.length - 1;
  const nearest = n => clamp(Math.round(n), 0, last());
  const events = new AbortController();
  const { signal } = events;
  trigger.setAttribute("aria-expanded", "true");
  trigger.closest(".projects-view").append(panel);
  panel.showModal();

  // On phones the keyboard can cover a fixed 100dvh dialog. Follow only
  // the unobscured viewport, leaving pinch zoom under browser control.
  function fitViewport() {
    const view = window.visualViewport;
    if (!view || view.scale !== 1) return;
    panel.style.top = view.offsetTop + "px";
    panel.style.height = view.height + "px";
  }

  function measure() {
    stageBox = stage.getBoundingClientRect();
    const {width: available, height: room} = stageBox;
    vertical = available < room * 1.07 || (available < 560 && room >= 308);
    width = Math.max(1, Math.min(556, available * (vertical ? .84 : available < 560 ? .51 : .331),
      room * (vertical ? .66 : .8), (room - 64) / .85));
    caption = clamp(width * .15, clamp(width * .25, 50, 60), 90);
    stage.style.setProperty("--card-width", width + "px");
    stage.style.setProperty("--caption", caption + "px");
    stage.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
    // The player has a controls row above the 4:3 stage.
    const rect = source.getBoundingClientRect();
    const height = Math.min(rect.height, rect.width * .75);
    box = { x: rect.left + rect.width / 2 - stageBox.left, y: rect.bottom - height / 2 - stageBox.top, width: rect.width, height };
  }

  function updateControls(index) {
    if (active === index) return;
    active = index;
    const entry = entries[index];
    previous.disabled = index <= 0;
    next.disabled = index >= last();
    confirm.disabled = !entry;
    slider.value = index + 1;
    slider.setAttribute("aria-valuetext", entry?.label ?? t("noMatches"));
    if (entry) stage.setAttribute("aria-activedescendant", "stack-card-" + entry.project.id);
    else stage.removeAttribute("aria-activedescendant");
    counter.textContent = numberLabel(index + 1) + " / " + numberLabel(entries.length);
    if (latest) latest.disabled = entry === all[0] && !search.value;
  }

  function paint() {
    const index = entries.length ? nearest(position) : -1;
    const changed = active !== index;
    updateControls(index);
    const open = ease(clamp(progress * 1.7, 0, 1));
    shade.style.opacity = open;
    for (const bar of bars) bar.style.opacity = ease(clamp((progress - .35) / .65, 0, 1));
    ticks.style.setProperty("--at", (last() > 0 ? clamp(position / last(), 0, 1) * 100 : 0) + "%");
    // Keep only nearby sheets in the document. Large archives don't have
    // to decode all their covers before the first card can be used.
    const before = clamp(position / 2, 0, 1), after = clamp((last() - position) / 3, 0, 1);
    const offset = width * (vertical ? -.025 * after : .62 * before - .58 * after);
    const cx = stageBox.width / 2 + dir * offset;
    // Reserve the caption and the corners of the rotated image, especially
    // in landscape and above a phone keyboard.
    const center = (stageBox.height - caption) / 2;
    const cy = center - Math.min(width * (vertical ? .17 : .09) * after,
      Math.max(0, center - width * .425 - 12));
    const previousCards = 1 + Math.ceil((stageBox.width / 2 + offset) / (width * spacing));
    const start = Math.max(0, Math.floor(position) - previousCards);
    const end = Math.min(last(), Math.ceil(position) + 7);
    for (const [i, node] of nodes) {
      if (i < start || i > end) { node.remove(); nodes.delete(i); }
    }
    for (let i = start; i <= end; i++) {
      let node = nodes.get(i);
      if (!node) {
        node = createCard(entries[i]);
        nodes.set(i, node);
        node.dataset.index = i;
        node.setAttribute("aria-setsize", entries.length);
        node.setAttribute("aria-posinset", i + 1);
        stage.append(node);
      }
      if (changed || !node.hasAttribute("aria-selected")) node.setAttribute("aria-selected", i === index);
      const d = i - position;
      const pose = stackPose(d, vertical);
      // The chosen sheet stays in front as the others fan out beneath it.
      node.style.zIndex = i === index && progress < .9 ? entries.length + 1 : entries.length - i;
      const spread = cardSpread(progress, d);
      const lift = 4 * spread * (1 - spread) * Math.min(24, width * .06);
      const x = mix(box.x, cx + dir * width * pose.x, spread) - width / 2;
      const y = mix(box.y, cy + width * pose.y, spread) - width * .375 - lift;
      // Project distance separately so WebKit doesn't reverse the tilt
      // as a cover crosses the viewport.
      const depth = 1 / (1 - pose.z * spread / 3);
      const sx = mix(box.width / width, depth, spread);
      const sy = mix(box.height / (width * .75), depth, spread);
      node.style.transform = `translate3d(${x}px,${y}px,0)
        rotateZ(${dir * pose.rz * spread}deg)
        rotateY(${pose.ry * spread}deg) rotateX(${pose.rx * spread}deg) scale(${sx},${sy})`;
      const edge = clamp(((vertical ? 4.5 : 7) - d) / 1.75, 0, 1);
      const lead = i === index && source.tagName === "IMG" && source.src === node.firstElementChild.src;
      node.style.opacity = edge * (lead ? 1 : ease(clamp(spread * 1.9, 0, 1)));
      node.style.pointerEvents = edge > .12 ? "" : "none";
      node.style.setProperty("--shade", clamp(d * .14, 0, .77) * spread);
      node.style.setProperty("--reveal", ease(clamp((spread - .12) * 1.65, 0, 1)));
    }
  }

  function queue() {
    if (frame || signal.aborted) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(animate);
  }

  function animate(time) {
    frame = 0;
    const dt = clamp(time - lastTime, 0, 48);
    lastTime = time;
    if (!canMove()) {
      progress = closing ? 0 : 1;
      if (!drag) position = target;
      speed = 0;
    } else {
      progress = clamp(progress + dt / (closing ? -650 : 840), 0, 1);
      if (!drag) ({position, velocity: speed} = settleCard(position, speed, target, dt / 1000));
    }
    paint();
    if (closing && !progress) { destroy(); return; }
    if (closing || progress < 1 || (!drag && position !== target)) frame = requestAnimationFrame(animate);
  }

  function stopWheel() {
    clearTimeout(wheelTimer);
    wheelTimer = 0;
  }

  function moveTo(n, direct = false) {
    if (closing || choosing || !entries.length) return;
    stopWheel();
    target = clamp(n, 0, last());
    if (direct || !canMove()) {
      speed = 0;
      position = target;
      paint();
    } else queue();
  }

  function filter(query) {
    if (closing || choosing) return;
    const prior = entries[nearest(position)];
    const needle = normalize(query);
    entries = all.filter(entry => entry.query.includes(needle));
    position = Math.max(0, entries.indexOf(prior));
    target = position;
    speed = 0;
    stopInput();
    active = -2;
    nodes.clear();
    stage.replaceChildren();
    empty.hidden = entries.length > 0;
    slider.max = Math.max(1, entries.length);
    slider.disabled = entries.length < 2;
    ticks.replaceChildren(...entries.map(() => document.createElement("i")));
    paint();
  }

  function stopInput() {
    stopWheel();
    drag = null;
    stage.classList.remove("is-dragging");
  }

  function land(destination = origin, focus = trigger) {
    if (closing || signal.aborted) return;
    stopInput();
    closing = true;
    if (!choosing) target = nearest(position);
    source = destination;
    focusAfter = focus;
    measure();
    // Cancelling from a different result reveals the original behind the
    // returning cards. Only hide it when a matching cover will land there.
    source.classList.toggle("stack-source", source.tagName === "IMG" &&
      source.getAttribute("src") === entries[target]?.project.thumbnail);
    if (!canMove()) destroy();
    else queue();
  }

  function destroy() {
    if (signal.aborted) return;
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    stopInput();
    origin.classList.remove("stack-source");
    source.classList.remove("stack-source");
    trigger.setAttribute("aria-expanded", "false");
    panel.close();
    panel.remove();
    closed();
    if (focusAfter.isConnected) focusAfter.focus({preventScroll:true});
  }

  function commit(index = nearest(target)) {
    if (closing || choosing || !entries[index]) return;
    choosing = true;
    stopInput();
    // If Enter follows an arrow immediately, let the card finish turning
    // as the stack returns to the cover. Never snap to an unseen frame.
    target = index;
    choose(entries[index].project);
  }

  function step(distance) {
    moveTo(nearest(target) + distance);
  }

  function wheel(event) {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (drag || closing || choosing || !entries.length) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? dir * event.deltaX : event.deltaY;
    if (!delta) return;
    if (!wheelTimer) wheelStart = nearest(target);
    const steps = event.deltaMode === 1 ? Math.sign(delta) * Math.max(1, Math.abs(delta) / 3)
      : event.deltaMode === 2 ? Math.sign(delta) * 3 : delta / 110;
    moveTo(target + clamp(steps, -3, 3));
    wheelTimer = setTimeout(() => moveTo(releaseWheel(wheelStart, target)), 115);
  }

  function keydown(event) {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const typing = event.target === search;
    if (key === "Escape") {
      event.preventDefault();
      if (search.value) { search.value = ""; filter(""); }
      else land();
      return;
    }
    if (closing || choosing || drag) return;
    if (typing && ["ArrowLeft","ArrowRight","Home","End"," "].includes(key)) return;
    if (key === "ArrowLeft") step(-dir);
    else if (key === "ArrowRight") step(dir);
    else if (key === "ArrowUp") step(-1);
    else if (key === "ArrowDown") step(1);
    else if (key === "PageUp") step(-5);
    else if (key === "PageDown") step(5);
    else if (key === "Home") moveTo(0);
    else if (key === "End") moveTo(last());
    else if (["Enter"," "].includes(key) && !event.target.closest("button")) commit();
    else if (!typing && key.length === 1 && key !== " ") {
      search.focus({preventScroll:true});
      search.value += key;
      filter(search.value);
    } else return;
    event.preventDefault();
  }

  function down(event) {
    if (closing || choosing || !event.isPrimary || event.button !== 0) return;
    stopWheel();
    stage.focus({preventScroll:true});
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, start:position, time:event.timeStamp};
    target = position;
    speed = 0;
    stage.setPointerCapture(event.pointerId);
    drag.card = event.target.closest(".stack-card");
  }

  function move(event) {
    if (event.pointerId !== drag?.id) return;
    const x = drag.x - event.clientX, y = drag.y - event.clientY;
    if (!drag.axis) {
      if (Math.hypot(x, y) < 6 || !entries.length) return;
      drag.axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
      stage.classList.add("is-dragging");
    }
    const travel = drag.axis === "x" ? x * dir : y;
    const distance = clamp(width * (vertical ? .48 : .4), 96, 230);
    const newPosition = dragPosition(drag.start + travel / distance, last());
    const dt = Math.max(6, event.timeStamp - drag.time);
    speed = speed * .35 + (newPosition - position) * 650 / dt;
    drag.time = event.timeStamp;
    position = newPosition;
    paint();
  }

  function up(event) {
    if (event.pointerId !== drag?.id) return;
    const {axis, time, card, start} = drag;
    stopInput();
    if (event.type !== "pointerup") {
      speed = 0;
      moveTo(nearest(start));
    } else if (axis) {
      if (event.timeStamp - time > 65) speed = 0;
      speed = clamp(speed, -18, 18);
      moveTo(releaseCard(position, speed, last()));
    } else if (card) {
      const index = Number(card.dataset.index);
      if (index === active) commit(index);
      else moveTo(index);
    } else land();
  }

  const observer = new ResizeObserver(() => { measure(); paint(); });
  observer.observe(stage);
  window.visualViewport?.addEventListener("resize", fitViewport, {signal});
  window.visualViewport?.addEventListener("scroll", fitViewport, {signal});
  get("close").addEventListener("click", () => land());
  panel.addEventListener("cancel", event => { event.preventDefault(); land(); });
  panel.addEventListener("keydown", event => {
    panel.classList.add("using-keys");
    keydown(event);
  });
  panel.addEventListener("pointerdown", () => panel.classList.remove("using-keys"));
  panel.addEventListener("wheel", wheel, {passive:false});
  search.addEventListener("input", () => filter(search.value));
  slider.addEventListener("input", () => moveTo(Number(slider.value) - 1, true));
  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  latest?.addEventListener("click", () => {
    if (search.value) { search.value = ""; filter(""); }
    moveTo(0);
  });
  confirm.addEventListener("click", () => commit());
  stage.addEventListener("pointerdown", down);
  stage.addEventListener("pointermove", move);
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) stage.addEventListener(type, up);
  stage.addEventListener("click", event => {
    if (!event.detail && event.target.closest(".stack-card")) commit(Number(event.target.closest(".stack-card").dataset.index));
  });
  window.addEventListener("studio-motion", queue, {signal});
  window.addEventListener("pagehide", destroy, {signal});
  fitViewport();
  measure();
  filter("");
  origin.classList.add("stack-source");
  queue();
  return { land, destroy };
}

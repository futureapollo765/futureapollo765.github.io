import { t, translate, numberLabel, dateLabel } from "./language.js";
import { favorites, projects } from "./project-data.js";
import { redirectIcon } from "./icons.js";
import catalog from "./scratch-studios.js";
import { studioCover } from "./studios.js";
import { interruptScrollMotion, layoutHeight, onLayoutResize, scrollHomeTo } from "./scroll-motion.js";

const arrow = direction => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${direction < 0 ? "M20 12H4m7-7-7 7 7 7" : "M4 12h16m-7-7 7 7-7 7"}"/></svg>`;
const clamp = (value, max) => Math.max(0, Math.min(value, max));

function archive() {
  const dated = [];
  const undated = [];
  for (const project of projects) {
    const timestamp = typeof project.sharedAt === "string" ? Date.parse(project.sharedAt) : NaN;
    if (Number.isFinite(timestamp)) dated.push({ project, timestamp, year: new Date(timestamp).getUTCFullYear() });
    else undated.push(project);
  }
  dated.sort((a, b) => a.timestamp - b.timestamp || a.project.id - b.project.id);
  const years = new Map();
  for (const entry of dated) {
    if (!years.has(entry.year)) years.set(entry.year, []);
    years.get(entry.year).push(entry);
  }
  return { dated, undated, years };
}

// Use public favorites as editorial selections while always including both
// chronological endpoints. Years without a favorite get an actual shared work.
function highlights(dated, years) {
  const favoriteIds = new Set(favorites.map(project => project.id));
  const chosen = new Set([dated[0], dated.at(-1)]);
  const futureOS = dated.find(entry => entry.project.id === 953460273);
  if (futureOS) chosen.add(futureOS);
  for (const entries of years.values()) {
    const picks = entries.filter(entry => favoriteIds.has(entry.project.id));
    if (picks.length) {
      chosen.add(picks[0]);
      chosen.add(picks.at(-1));
    } else chosen.add(entries[Math.floor((entries.length - 1) / 2)]);
  }
  // Add studio creation dates after project selection, so a new studio
  // never displaces a featured project or appears in the project picker.
  const nodes = dated.filter(entry => chosen.has(entry));
  for (const studio of catalog.items) {
    const timestamp = Date.parse(studio.createdAt);
    if (Number.isFinite(timestamp)) nodes.push({ studio, timestamp, year: new Date(timestamp).getUTCFullYear() });
  }
  return nodes.sort((a, b) => a.timestamp - b.timestamp);
}

function releaseCard(entry, startsYear) {
  const { project, studio, year, timestamp } = entry;
  const item = document.createElement("li");
  item.className = "tl-milestone";
  const yearMark = document.createElement("span");
  yearMark.className = "tl-year-mark";
  yearMark.setAttribute("aria-hidden", "true");
  if (startsYear) yearMark.textContent = numberLabel(year);
  const link = document.createElement("a");
  link.className = studio ? "tl-link tl-studio" : "tl-link tl-project";
  const image = studio ? studioCover(studio) : new Image(480, 360);
  if (studio) {
    link.href = `https://scratch.mit.edu/studios/${studio.id}/`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  } else {
    link.href = `#projects/${project.id}`;
    image.src = new URL(project.thumbnail, import.meta.url);
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = "";
  }
  image.draggable = false;
  const art = document.createElement("span");
  art.className = "tl-art";
  art.append(image);
  const time = document.createElement("time");
  time.dateTime = studio ? studio.createdAt : project.sharedAt;
  time.textContent = dateLabel(timestamp);
  const kind = document.createElement("span");
  kind.className = "tl-kind";
  kind.dataset.i18n = studio ? "studio" : "project";
  const title = document.createElement("span");
  title.className = "tl-title";
  title.dir = "auto";
  title.textContent = (project ?? studio).title;
  const icon = document.createElement("span");
  icon.className = "tl-open";
  icon.innerHTML = redirectIcon;
  link.append(time, kind, art, title, icon);
  item.append(yearMark, link);
  return item;
}

export function mountTimeline() {
  const section = document.querySelector("#project-timeline");
  if (!section || section.childElementCount) return;
  const { dated, undated, years } = archive();
  const nodes = highlights(dated, years);
  if (!nodes.length && !undated.length) { section.hidden = true; return; }
  section.innerHTML = `
    <div class="tl-stage">
      <div class="tl-header">
        <div><p class="tl-kicker" data-i18n="shared"></p><h2 data-i18n="timeline"></h2></div>
        <nav class="tl-years" data-label="jumpYear"></nav>
      </div>
      <div class="tl-window" tabindex="0" role="region" data-label="milestones" data-description="timelineHelp">
        <ol class="tl-track"></ol>
      </div>
      <div class="tl-footer">
        <div class="tl-controls">
          <button type="button" data-tl-prev data-label="previousMilestone">${arrow(-1)}</button>
          <button type="button" data-tl-next data-label="nextMilestone">${arrow(1)}</button>
        </div>
        <label class="tl-archive"><select data-label="archiveLabel"><option value="" data-i18n="browse"></option></select>${redirectIcon}</label>
      </div>
    </div>`;
  const stage = section.querySelector(".tl-stage");
  const viewport = section.querySelector(".tl-window");
  const list = section.querySelector(".tl-track");
  const yearNav = section.querySelector(".tl-years");
  const previous = section.querySelector("[data-tl-prev]");
  const next = section.querySelector("[data-tl-next]");
  const picker = section.querySelector(".tl-archive select");

  function updateArchive() {
    picker.replaceChildren(picker.firstElementChild);
    for (const [year, entries] of years) {
      const group = document.createElement("optgroup");
      group.label = numberLabel(year);
      for (const {project, timestamp} of entries) {
        group.append(new Option(`${dateLabel(timestamp)} · ${project.title}`, String(project.id)));
      }
      picker.append(group);
    }
    if (undated.length) {
      const group = document.createElement("optgroup");
      group.label = t("undated");
      for (const project of undated) group.append(new Option(project.title, String(project.id)));
      picker.append(group);
    }
  }
  updateArchive();
  window.addEventListener("studio-language", updateArchive);
  picker.addEventListener("change", () => {
    if (!picker.value) return;
    // Use a real hash link to preserve Home's existing navigation/history flow.
    const link = document.createElement("a");
    link.href = `#projects/${picker.value}`;
    link.hidden = true;
    section.append(link);
    link.dataset.returnFocus = picker.id = "timeline-archive-picker";
    picker.selectedIndex = 0;
    link.click();
    link.remove();
  });
  picker.parentElement.hidden = !projects.length;
  if (!nodes.length) {
    viewport.remove();
    yearNav.remove();
    section.querySelector(".tl-controls").remove();
    const message = document.createElement("p");
    message.className = "tl-empty";
    message.dataset.i18n = "noDates";
    stage.querySelector(".tl-header").after(message);
    translate(section);
    return;
  }

  const cards = nodes.map((entry, i) => {
    const card = releaseCard(entry, i === 0 || nodes[i - 1].year !== entry.year);
    list.append(card);
    return card;
  });
  const yearButtons = [...new Set(nodes.map(node => node.year))].map(year => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.year = year;
    button.textContent = numberLabel(year);
    button.addEventListener("click", () => goTo(nodes.findIndex(node => node.year === year), true));
    yearNav.append(button);
    return button;
  });
  const yearIndicator = document.createElement("span");
  yearIndicator.className = "tl-year-indicator";
  yearIndicator.setAttribute("aria-hidden", "true");
  yearNav.append(yearIndicator);

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let pinned = false, controlledX = 0, axis = 1;
  let maxScroll = 0;
  let fraction = 0;
  let resumeAt = null;
  let travel = 0;
  let header = 0;
  let active = -1;
  let frame = 0;
  let indicatedButton = null;

  function indicateYear() {
    const button = yearButtons.find(button => Number(button.dataset.year) === nodes[active]?.year);
    if (!button || button === indicatedButton) return;
    // Scale a fixed one-pixel line from its left edge, even across wrapped rows.
    const x = button.offsetLeft;
    const y = button.offsetTop + button.offsetHeight - 1;
    const width = button.offsetWidth;
    yearIndicator.style.transition = indicatedButton ? "" : "none";
    yearIndicator.style.transform = `translate(${x}px, ${y}px) scaleX(${width})`;
    yearIndicator.style.opacity = "1";
    indicatedButton = button;
  }

  function position(i) {
    return cards.length > 1 ? maxScroll * i / (cards.length - 1) : 0;
  }
  function stripDistance() {
    // Safari reports positions past either end during elastic overscroll.
    // That bounce must stay in the strip, or it can push the page off the pin.
    return clamp(axis * viewport.scrollLeft, maxScroll);
  }
  function display() {
    if (!section.offsetWidth) return;
    const distance = stripDistance();
    // All milestones share one width. Map the normalized position directly
    // without reading every card's layout on every scroll frame.
    fraction = maxScroll ? distance / maxScroll : 0;
    const i = Math.round(fraction * (cards.length - 1));
    if (i !== active) {
      active = i;
      cards.forEach((card,n) => card.classList.toggle("tl-current", n === i));
      yearButtons.forEach(button => {
        if (Number(button.dataset.year) === nodes[i].year) button.setAttribute("aria-current", "date");
        else button.removeAttribute("aria-current");
      });
    }
    previous.disabled = distance <= 1;
    next.disabled = distance >= maxScroll - 1;
    indicateYear();
  }
  function paint() {
    frame = 0;
    if (!section.offsetWidth) return;
    if (pinned && travel) {
      // WebKit rounds document scroll coordinates. Snap the subpixel
      // remainder so End reaches the last card and disables Next reliably.
      const offset = header - section.getBoundingClientRect().top;
      let progress = offset <= 1 ? 0 : offset >= travel - 1 ? 1 : offset / travel;
      // The document's resize/motion handlers have restored the visible
      // section. Resume the independent strip's last position only if the
      // reader is still here, never pull them back from a later section.
      if (resumeAt !== null && offset >= -2 && offset <= travel + 2) {
        progress = resumeAt;
        window.scrollTo({ top: scrollY - offset + travel * progress, behavior: "instant" });
      }
      viewport.scrollLeft = axis * progress * maxScroll;
      controlledX = stripDistance();
    }
    resumeAt = null;
    display();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function measure() {
    if (!section.offsetWidth) return;
    const wasPinned = pinned;
    const oldAxis = axis;
    axis = getComputedStyle(viewport).direction === "rtl" ? -1 : 1;
    header = parseFloat(getComputedStyle(section).getPropertyValue("--header")) || 0;
    indicatedButton = null;
    // Read height in the same resize pass as the other sections. WebKit can
    // deliver a height media-query change after the page has restored its spot.
    pinned = layoutHeight() >= 680 && !reduce.matches && !document.documentElement.classList.contains("motion-paused");
    section.classList.toggle("tl-pinned", pinned);
    // Pinned artwork scales with available height. Measure after applying
    // that layout so horizontal scrolling still reaches the last milestone.
    if (pinned && (stage.scrollHeight > stage.clientHeight + 2 || viewport.scrollWidth <= viewport.clientWidth + 1)) {
      pinned = false;
      section.classList.remove("tl-pinned");
    }
    const width = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    if (pinned && !wasPinned && maxScroll) resumeAt = fraction;
    if (!pinned && (wasPinned || oldAxis !== axis || width !== maxScroll)) {
      viewport.scrollLeft = axis * width * fraction;
    }
    maxScroll = width;
    controlledX = stripDistance();
    travel = pinned ? Math.ceil(maxScroll * .62) : 0;
    section.style.setProperty("--tl-travel", `${travel}px`);
    queue();
  }
  function goTo(i, animate = false) {
    const x = position(clamp(i, cards.length - 1));
    if (pinned && maxScroll) {
      // Move the document itself, so the next gesture resumes at the
      // visible milestone. The shared spring also cancels a previous jump.
      const top = window.scrollY + section.getBoundingClientRect().top - header;
      scrollHomeTo(top + travel * x / maxScroll, animate);
      if (animate) return;
    } else {
      interruptScrollMotion();
      if (animate && !reduce.matches && !document.documentElement.classList.contains("motion-paused")) {
        viewport.scrollTo({left: axis * x, behavior: "smooth"});
        return;
      }
    }
    viewport.scrollLeft = axis * x;
    controlledX = stripDistance();
    display();
  }

  previous.addEventListener("click", () => goTo(active - 1, true));
  next.addEventListener("click", () => goTo(active + 1, true));
  viewport.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const focused = cards.indexOf(event.target.closest(".tl-milestone"));
    const from = focused >= 0 ? focused : Math.max(0, active);
    const to = {ArrowLeft:from - axis, ArrowRight:from + axis, Home:0, End:cards.length - 1}[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const index = clamp(to, cards.length - 1);
    cards[index].querySelector("a").focus({preventScroll:true});
    if (active !== index) goTo(index);
  });
  viewport.addEventListener("focusin", event => {
    const i = cards.indexOf(event.target.closest(".tl-milestone"));
    if (i >= 0 && event.target.matches(":focus-visible")) goTo(i);
  });
  viewport.addEventListener("scroll", () => {
    // A native horizontal swipe and a vertical scroll both traverse the same
    // track. Keep their positions in sync without cancelling page gestures.
    const top = section.getBoundingClientRect().top;
    const distance = stripDistance();
    if (pinned && Math.abs(distance - controlledX) > 1 && top <= header + 2 && top >= header - travel - 2) {
      controlledX = distance;
      window.scrollTo({top:window.scrollY + top - header + travel * distance / maxScroll, behavior:"instant"});
    }
    display();
  }, {passive:true});
  window.addEventListener("scroll", queue, {passive:true});
  onLayoutResize(measure);
  window.addEventListener("studio-motion", measure);
  translate(section);
  window.addEventListener("studio-language", () => {
    cards.forEach((card, i) => {
      card.querySelector("time").textContent = dateLabel(nodes[i].timestamp);
      const mark = card.querySelector(".tl-year-mark");
      if (mark.textContent) mark.textContent = numberLabel(nodes[i].year);
    });
    yearButtons.forEach(button => { button.textContent = numberLabel(button.dataset.year); });
    measure();
  });
  reduce.addEventListener("change", measure);
  // ResizeObserver is also notified when pinning changes the card geometry.
  // Never mutate the observed box in the middle of that notification.
  let measureFrame;
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(measure);
  });
  resize.observe(viewport);
  resize.observe(yearNav);
  measure();

  return function restoreTimeline() {
    // Reconcile the horizontal scroll origin before a queued native scroll
    // can overwrite the restored page position, e.g. after changing direction
    // in Projects while Home was hidden.
    measure();
    cancelAnimationFrame(frame);
    paint();
  };
}

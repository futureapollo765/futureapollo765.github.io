import { mountLanguagePicker, t } from "./language.js";
import { enterHome, rememberHome, restoreHome } from "./home-motion.js";
import { mountSelectedWork } from "./selected.js?v=2";
import { mountStudios } from "./studios.js";
import { mountSites } from "./sites.js";
import { mountContact } from "./contact.js?v=3";
import { mountProjectPull } from "./project-pull.js?v=4";
import { showProjectView, hideProjectView, hasMapPhotoFlight } from "./projects.js?v=2";
import { presentRoute } from "./transition.js?v=2";
import { captureIndexFlight } from "./index-flight.js";
import { findProject, latestProject } from "./project-data.js";
import { mountStudies } from "./studies.js";
import { mountTimeline } from "./timeline.js";
import { layoutHeight, mountScrollMotion, onLayoutResize } from "./scroll-motion.js";

const home = document.querySelector("#home-view");
const gallery = document.querySelector("#projects-view");
const content = document.querySelector("#main-content");
const nav = document.querySelectorAll("[data-nav]");
const studios = document.getElementById("studios");
const sites = document.getElementById("sites");
const contact = document.getElementById("contact");
const header = document.querySelector(".site-header");
let currentView;
let activeTab;
let pendingHomeProject = null;
let pendingMedia = null;

mountSelectedWork();
mountStudios(studios);
mountSites(sites);
mountContact(contact);
if (!contact.hidden) document.querySelector('[data-nav="contact"]')?.removeAttribute("hidden");
const restoreStudy = mountStudies();
const restoreTimeline = mountTimeline();
const interruptScroll = mountScrollMotion();
mountProjectPull(home, contact);

// A change in zoom or orientation can add thousands of pixels to the
// pinned sequences above the reader. Remember the section under the header,
// with separate fractions for its pinned animation and its ordinary content.
// On narrow screens the Studios title moves above the list. Track each
// group separately so this extra height cannot switch the active heading.
const sections = [...home.querySelectorAll(":scope > *, .studios-groups > section")].reverse().map(node => ({
  node,
  stage: node.querySelector(":scope > :is(.home-stage, .studies-stage, .tl-stage)"),
}));
let readingSpot;
let viewportWidth = innerWidth, viewportHeight = layoutHeight();
let restoredY;

function sectionSize({ node, stage }) {
  const { top, height } = node.getBoundingClientRect();
  const body = stage ? stage.getBoundingClientRect().height : height;
  return { top: top - header.offsetHeight, travel: Math.max(0, height - body), body };
}

function rememberPosition() {
  if (home.hidden || innerWidth !== viewportWidth || layoutHeight() !== viewportHeight || scrollY === restoredY) return;
  restoredY = undefined;
  const edge = header.offsetHeight;
  // Contact is part of Home. Follow the visible section without rewriting
  // the URL or adding history entries during an ordinary swipe.
  const inContact = !contact.hidden && contact.getBoundingClientRect().top <= (innerHeight + edge) / 2;
  setActiveTab(inContact ? "contact" : "home");
  const section = sections.find(({ node }) => !node.hidden && node.getBoundingClientRect().top <= edge + 1);
  if (!section) return;
  const { top, travel, body } = sectionSize(section);
  if (!body) return;
  const offset = Math.max(0, -top);
  const progress = travel ? Math.min(1, offset / travel) : 0;
  const content = Math.max(0, offset - travel) / body;
  readingSpot = { section, progress, content };
}

window.addEventListener("scroll", rememberPosition, { passive: true });
function restorePosition() {
  viewportWidth = innerWidth;
  viewportHeight = layoutHeight();
  if (!home.hidden && readingSpot) {
    const { section, progress, content } = readingSpot;
    const { top, travel, body } = sectionSize(section);
    const target = scrollY + top + (content ? travel : travel * progress) + body * content;
    if (Math.abs(scrollY - target) > 1) window.scrollTo({ top:target, behavior:"instant" });
    // Keep the original fractions through successive resize events, even
    // when a short window temporarily has no pinned scroll distance.
    restoredY = scrollY;
  }
}
onLayoutResize(restorePosition);

function updateTitle() {
  document.title = "FutureApollo765 — " + t(activeTab || "home");
}

function setActiveTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;
  nav.forEach(link => {
    if (link.dataset.nav === tab) link.setAttribute("aria-current", tab === "contact" ? "location" : "page");
    else link.removeAttribute("aria-current");
  });
  updateTitle();
}
mountLanguagePicker(() => {
  interruptScroll();
  rememberPosition();
}, () => {
  updateTitle();
  restorePosition();
});

function renderRoute(fromTab) {
  const [page, id, action] = location.hash.slice(1).split("/");
  const view = page === "projects" ? "projects" : "home";
  const changed = currentView !== view;
  const fromOtherView = changed && currentView !== undefined;
  currentView = view;
  if (changed) {
    readingSpot = restoredY = undefined;
    if (view === "home") requestAnimationFrame(rememberPosition);
  }

  home.hidden = view !== "home";
  gallery.hidden = view !== "projects";
  setActiveTab(page === "contact" && !contact.hidden ? "contact" : view);
  if (changed && view === "projects") window.scrollTo(0, 0);
  if (fromOtherView || fromTab) content.focus({ preventScroll: true });
  if (view === "projects") showProjectView(id, action === "play");
  else {
    hideProjectView();
    const state = changed && !fromTab ? history.state?.studioHome : null;
    if (changed || (fromTab && page === "home")) {
      restoreHome(state);
      restoreStudy?.();
      restoreTimeline?.();
      if (state?.restoreFocus) {
        const link = document.getElementById(state.sourceId);
        link?.focus({ preventScroll:true });
      }
    }
    enterHome();
    if (["project-studies","project-timeline","selected-work","studios","sites","contact"].includes(page) && !state) {
      const section = document.getElementById(page);
      if (section.hidden) location.replace(section === contact ? "#home" : "#projects");
      else requestAnimationFrame(() => {
        if (location.hash !== "#" + page) return;
        if (section === sites || section === studios || section === contact) section.focus({ preventScroll: true });
        section.scrollIntoView({ block: "start", behavior: "instant" });
      });
    }
  }
}

// Save the scene on the entry we are *leaving*, before the native hash link
// creates the next entry. Browser Back can then restore its exact project.
home.addEventListener("click", event => {
  const target = event.target.closest("a[href^='#projects']");
  if (target && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    const projectId = /^#projects\/(\d+)$/.exec(target.hash);
    pendingHomeProject = projectId ? Number(projectId[1]) : null;
    pendingMedia = target.closest(".index-panel") ? "index" :
      target.closest("#project-studies") ? "study" : target.closest(".tl-project") ? "timeline" : null;
    if (!target.id) target.id = "home-origin-" + [...home.querySelectorAll("a")].indexOf(target);
    history.replaceState({ ...history.state, studioHome:{...rememberHome(pendingMedia === "index" ? pendingHomeProject : null), media:pendingMedia, projectId:pendingHomeProject, sourceId:target.dataset.returnFocus || target.id, restoreFocus:event.detail === 0} }, "", location.href);
  }
});
document.querySelector(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  content.focus();
});
// A native #contact navigation scrolls to the fragment before hashchange.
// Change the address now, but move the page only when the wipe is opaque.
header.addEventListener("click", event => {
  const link = event.target.closest("a[data-nav], a.brand");
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, "", link.hash);
  navigate(true);
});
for (const link of sites.querySelectorAll("[href='#home']")) {
  link.addEventListener("click", event => {
    if (currentView === "home" && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      // A native hash change would cancel the return glide immediately.
      // Keep a real history entry for Back without routing the same view twice.
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, "", link.hash);
      restoreHome(null, true);
      content.focus({ preventScroll: true });
    }
  });
}
function navigate(fromTab = false) {
  interruptScroll?.();
  const [page, id] = location.hash.slice(1).split("/");
  if (currentView === "home" && page === "projects" && Number(id) === pendingHomeProject) {
    history.replaceState({ ...history.state, studioHomeFrom:pendingHomeProject, studioHomeMedia:pendingMedia }, "", location.href);
  }
  pendingHomeProject = pendingMedia = null;
  let viewKey = "home";
  if (page === "projects") {
    const project = latestProject(findProject(id));
    viewKey = project ? "project/" + project.id : "projects";
  }
  const unfold = !fromTab && captureIndexFlight(viewKey);
  const sharedPhoto = !fromTab && (Boolean(unfold) || hasMapPhotoFlight(viewKey));
  presentRoute(viewKey, () => {
    renderRoute(fromTab);
    if (unfold) unfold();
  }, { fromTab, sharedPhoto });
}

window.addEventListener("hashchange", () => navigate());
navigate();

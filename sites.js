import { language, translate } from "./language.js";
import { redirectIcon } from "./icons.js";

export function mountSites(section) {
  const links = [...section.querySelectorAll(".site-link")];
  const controls = section.querySelector(".sites-controls");
  const position = controls.querySelector(".sites-position");
  const count = value => String(value).padStart(2, "0");
  let current = 0;

  function updatePosition() {
    position.textContent = count(current + 1) + " / " + count(links.length);
    position.setAttribute("aria-label", links[current].querySelector("h3").textContent);
  }

  // Keep a single composite of the visible image under the incoming wipe.
  // On interruption only the revealed strip joins it. Even A → B → A never
  // promotes a half-visible screenshot to a full frame or queues a stale turn.
  const backdrop = document.createElement("canvas");
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.className = "site-backdrop";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let wipe = null;
  let reverse = false;

  function settle() {
    wipe?.cancel();
    wipe = null;
    backdrop.remove();
  }

  function preserve(image) {
    if (!image.naturalWidth) return Boolean(wipe);
    if (!wipe) {
      backdrop.width = image.naturalWidth;
      backdrop.height = image.naturalHeight;
    }
    const context = backdrop.getContext("2d");
    if (!context) return false;
    const progress = wipe ? wipe.effect.getComputedTiming().progress ?? 0 : 1;
    const width = Math.round(progress * backdrop.width);
    const x = reverse ? backdrop.width - width : 0;
    if (width) context.drawImage(image, x, 0, width, backdrop.height, x, 0, width, backdrop.height);
    return true;
  }

  function preview(index, direction = index - current) {
    const next = (index + links.length) % links.length;
    if (current === next) return;
    const incoming = links[next].querySelector(".site-preview img");
    const moving = controls.offsetWidth && !reduced.matches && incoming.animate &&
      !document.documentElement.classList.contains("motion-paused") &&
      preserve(links[current].querySelector(".site-preview img"));
    settle();
    links[current].classList.remove("is-current");
    current = next;
    links[current].classList.add("is-current");
    updatePosition();
    if (!moving) return;

    incoming.before(backdrop);
    reverse = (direction < 0) !== (language.dir === "rtl");
    const start = reverse ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";
    const animation = incoming.animate([{ clipPath: start }, { clipPath: "inset(0)" }], {
      duration: 580, easing: getComputedStyle(section).getPropertyValue("--ease").trim(), fill: "both",
    });
    wipe = animation;
    if (!incoming.complete) {
      animation.pause();
      incoming.decode().catch(() => {}).then(() => { if (wipe === animation) animation.play(); });
    }
    animation.onfinish = () => { if (wipe === animation) settle(); };
  }

  window.addEventListener("studio-motion", settle);
  window.addEventListener("studio-language", settle);
  reduced.addEventListener("change", settle);
  new ResizeObserver(() => { if (!controls.offsetWidth) settle(); }).observe(controls);

  links.forEach((link, i) => {
    const copy = link.querySelector(".site-copy");
    copy.insertAdjacentHTML("beforeend", redirectIcon);
    const caption = document.createElement("div");
    caption.className = "site-caption";
    caption.setAttribute("aria-hidden", "true");
    const address = document.createElement("span");
    address.dir = "ltr";
    address.textContent = link.host + link.pathname;
    // Keep a normal destination in the markup and use the existing Home
    // transition when the interactive portfolio is available.
    const home = link.relList.contains("home");
    if (home) link.href = "#home";
    const action = document.createElement("span");
    action.innerHTML = `<span data-i18n="${home ? "backTop" : "visit"}"></span>` + redirectIcon;
    caption.append(address, action);
    link.querySelector(".site-preview").append(caption);

    // Scrolling a row under a stationary pointer must not change the preview.
    copy.addEventListener("pointermove", event => {
      if (event.pointerType === "mouse") preview(i);
    });
    link.addEventListener("focus", () => preview(i));
    link.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const dx = language.dir === "rtl" ? -1 : 1;
      const step = { ArrowLeft: -dx, ArrowUp: -1, ArrowRight: dx, ArrowDown: 1 }[event.key];
      if (!step || !controls.offsetWidth) return;
      event.preventDefault();
      preview(i + step, step);
      links[current].focus({ preventScroll: true });
      links[current].scrollIntoView({ block: "nearest" });
    });
  });

  for (const button of controls.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      const step = Number(button.dataset.step);
      preview(current + step, step);
    });
  }
  links[current].classList.add("is-current");
  updatePosition();
  translate(section);
  controls.hidden = false;
  section.classList.add("sites-ready");
}

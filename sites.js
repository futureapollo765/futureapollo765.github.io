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

  // Each visit gets its own layer, including a return to an image still wiping.
  // The real links underneath always point to the latest selection.
  const images = links.map(link => link.querySelector(".site-preview img"));
  const layers = document.createElement("div");
  layers.className = "site-wipes";
  layers.setAttribute("aria-hidden", "true");
  section.querySelector(".sites-gallery").append(layers);
  const running = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function settle() {
    for (const animation of running.values()) animation.cancel();
    running.clear();
    layers.replaceChildren();
  }

  function addLayer(image) {
    const layer = new Image();
    layer.alt = "";
    layer.src = image.currentSrc || image.src;
    layers.append(layer);
    return layer;
  }

  function wipe(incoming, direction) {
    if (!layers.childElementCount) addLayer(images[current]);
    const layer = addLayer(incoming);
    const reverse = (direction < 0) !== (language.dir === "rtl");
    const start = reverse ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";
    const animation = layer.animate([{ clipPath: start }, { clipPath: "inset(0)" }], {
      duration: 580, easing: getComputedStyle(section).getPropertyValue("--ease").trim(),
    });
    running.set(layer, animation);
    if (!incoming.complete) {
      animation.pause();
      layer.decode().catch(() => {}).then(() => { if (running.has(layer)) animation.play(); });
    }
    animation.onfinish = () => {
      if (!running.delete(layer)) return;
      if (!running.size) {
        layers.replaceChildren();
        return;
      }
      // Keep all moving layers and just the newest fully revealed image.
      // Slow downloads can put finish events in a different order from hovers.
      let covered = false;
      for (const frame of [...layers.children].reverse()) {
        if (running.has(frame)) continue;
        if (covered) frame.remove();
        covered = true;
      }
    };
  }

  function preview(index, direction = index - current) {
    const next = (index + links.length) % links.length;
    if (current === next) return;
    if (controls.offsetWidth && !reduced.matches && images[next].animate &&
        !document.documentElement.classList.contains("motion-paused")) {
      wipe(images[next], direction);
    }
    links[current].classList.remove("is-current");
    current = next;
    links[current].classList.add("is-current");
    updatePosition();
  }

  window.addEventListener("studio-motion", settle);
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

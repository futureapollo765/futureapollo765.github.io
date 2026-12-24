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

  function preview(index, direction = index - current) {
    const next = (index + links.length) % links.length;
    if (current === next) return;
    const moving = controls.offsetWidth && !document.documentElement.classList.contains("motion-paused");
    // Keep only the outgoing screenshot behind the wipe during a quick reversal.
    links.forEach((link, i) => link.classList.toggle("was-current", moving && i === current));
    links[current].classList.remove("is-current");
    section.classList.toggle("sites-reverse", direction < 0);
    current = next;
    links[current].classList.add("is-current");
    updatePosition();
  }

  function finishWipe(event) {
    if (event.animationName === "reveal-site" && links[current].contains(event.target)) {
      section.querySelector(".was-current")?.classList.remove("was-current");
    }
  }
  section.addEventListener("animationend", finishWipe);
  section.addEventListener("animationcancel", finishWipe);

  links.forEach((link, i) => {
    const copy = link.querySelector(".site-copy");
    copy.insertAdjacentHTML("beforeend", redirectIcon);
    const caption = document.createElement("div");
    caption.className = "site-caption";
    caption.setAttribute("aria-hidden", "true");
    const address = document.createElement("span");
    address.textContent = link.host + link.pathname;
    // Keep a normal destination in the markup and use the existing Home
    // transition when the interactive portfolio is available.
    const home = link.relList.contains("home");
    if (home) link.href = "#home";
    const action = document.createElement("span");
    action.innerHTML = (home ? "Back to top" : "Visit site") + redirectIcon;
    caption.append(address, action);
    link.querySelector(".site-preview").append(caption);

    // Scrolling a row under a stationary pointer must not change the preview.
    copy.addEventListener("pointermove", event => {
      if (event.pointerType === "mouse") preview(i);
    });
    link.addEventListener("focus", () => preview(i));
    link.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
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
  controls.hidden = false;
  section.classList.add("sites-ready");
}

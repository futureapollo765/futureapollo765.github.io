import { t } from "./language.js";
import catalog from "./scratch-studios.js";
import { redirectIcon } from "./icons.js";
import { scrollHomeTo } from "./scroll-motion.js";

export function studioCover(studio) {
  const image = new Image();
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  const url = new URL(studio.thumbnail, import.meta.url);
  // Scratch also serves animated avatars. Display a still so the directory
  // never autoplays looping GIFs, including when motion is paused.
  if (url.pathname.endsWith(".gif")) {
    image.style.visibility = "hidden";
    image.addEventListener("load", () => {
      const still = document.createElement("canvas");
      still.width = image.naturalWidth;
      still.height = image.naturalHeight;
      still.getContext("2d").drawImage(image, 0, 0);
      image.replaceWith(still);
    }, { once: true });
  }
  image.src = url;
  return image;
}

function studioLink(studio) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = `https://scratch.mit.edu/studios/${studio.id}/`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const art = document.createElement("span");
  art.className = "studios-art";
  art.setAttribute("aria-hidden", "true");
  art.append(studioCover(studio));
  const title = document.createElement("span");
  title.dir = "auto";
  title.textContent = studio.title;
  link.append(art, title);
  link.insertAdjacentHTML("beforeend", redirectIcon);
  item.append(link);
  return item;
}

export function mountStudios(section) {
  const header = document.querySelector(".site-header");
  const byId = new Map(catalog.items.map(studio => [studio.id, studio]));
  const buttons = [...section.querySelectorAll(".studios-jumps button")];
  const groups = buttons.map(button => {
    const group = document.getElementById(button.getAttribute("aria-controls"));
    const ids = catalog[group.id.slice("studios-".length)];
    button.querySelector("span").textContent = String(ids.length).padStart(2, "0");
    const heading = group.querySelector("h3");
    const line = document.createElement("span");
    line.className = "studios-progress";
    line.setAttribute("aria-hidden", "true");
    heading.append(line);
    if (ids.length) {
      const list = document.createElement("ul");
      list.className = "studios-list";
      list.append(...ids.map(id => studioLink(byId.get(id))));
      group.append(list);
    } else {
      const message = document.createElement("p");
      message.className = "studios-empty";
      message.dataset.i18n = "noStudios";
      message.textContent = t("noStudios");
      group.append(message);
    }
    button.addEventListener("click", event => {
      group.focus({ preventScroll: true });
      scrollHomeTo(scrollY + group.getBoundingClientRect().top - header.offsetHeight, event.detail > 0);
    });
    return { group, heading, line, progress: -1 };
  });

  // Firefox can leave a focused link behind a sticky heading, especially
  // when tabbing backwards. Honor the link's scroll margins in both directions.
  section.addEventListener("focusin", event => {
    if (event.target.matches(".studios-list a:focus-visible")) {
      event.target.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  });

  // Let sticky positioning do the scrolling. Only the current group and
  // its reading line need to be derived from the document position.
  let current = 0;
  function update() {
    const edge = header.offsetHeight;
    const bounds = section.getBoundingClientRect();
    if (bounds.bottom <= edge || bounds.top >= innerHeight) return;
    const boxes = groups.map(({ group }) => group.getBoundingClientRect());
    const height = groups[0].heading.offsetHeight;
    const next = boxes.findLastIndex(box => box.top <= edge + height / 2);
    const active = Math.max(0, next);
    if (current !== active) {
      buttons[current].removeAttribute("aria-current");
      buttons[active].setAttribute("aria-current", "location");
      current = active;
    }
    groups.forEach((entry, i) => {
      const box = boxes[i];
      const progress = Math.max(0, Math.min(1, (edge - box.top) / Math.max(1, box.height - height)));
      if (entry.progress === progress) return;
      entry.progress = progress;
      entry.line.style.transform = `scaleX(${progress})`;
    });
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  window.addEventListener("studio-language", update);
  new ResizeObserver(update).observe(section);
  update();
}

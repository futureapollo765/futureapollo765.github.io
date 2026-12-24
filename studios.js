import catalog from "./scratch-studios.js";
import { redirectIcon } from "./icons.js";

function studioLink(studio) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = `https://scratch.mit.edu/studios/${studio.id}/`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const art = document.createElement("span");
  art.className = "studios-art";
  art.setAttribute("aria-hidden", "true");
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
  art.append(image);
  const title = document.createElement("span");
  title.textContent = studio.title;
  link.append(art, title);
  link.insertAdjacentHTML("beforeend", redirectIcon);
  item.append(link);
  return item;
}

export function mountStudios(section) {
  const tabs = [...section.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));
  const lists = [catalog.following, catalog.curating];
  const byId = new Map(catalog.items.map(studio => [studio.id, studio]));

  function select(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
  }

  tabs.forEach((tab, index) => {
    const ids = lists[index];
    tab.querySelector("span").textContent = String(ids.length).padStart(2, "0");
    if (ids.length) {
      const list = document.createElement("ul");
      list.className = "studios-list";
      list.append(...ids.map(id => studioLink(byId.get(id))));
      panels[index].append(list);
    } else {
      panels[index].textContent = "No studios in this list yet.";
      panels[index].tabIndex = 0;
    }
    tab.addEventListener("click", () => select(index));
    tab.addEventListener("keydown", event => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const next = { Home: 0, End: tabs.length - 1, ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(next);
      tabs[next].focus({ preventScroll: true });
    });
  });
  if (!catalog.following.length && catalog.curating.length) select(1);
}

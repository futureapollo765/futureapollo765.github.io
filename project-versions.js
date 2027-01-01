import { t, versionCount, numberLabel } from "./language.js";
import { latestProject } from "./project-data.js";

export const stackIcon = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="m1 5 7-3.5L15 5 8 8.5zM1 8l7 3.5L15 8M1 11l7 3.5 7-3.5"/></svg>';
export const versionName = project => project.version === "Original" ? t("original") : project.version;

export function addVersionBadge(frame, project) {
  if (!project.group) return;
  const badge = document.createElement("span");
  badge.className = "project-versions-badge";
  badge.setAttribute("aria-hidden", "true");
  badge.innerHTML = stackIcon;
  const count = document.createElement("span");
  count.dataset.number = project.group.versions.length;
  count.textContent = numberLabel(count.dataset.number);
  badge.append(count);
  frame.append(badge);
}

// Keep the trigger mounted so focus returns to it after choosing a build.
export function updateVersionPicker(parent, project, open) {
  let picker = parent.querySelector(".projects-version");
  if (!project.group) {
    picker?.remove();
    return;
  }
  if (!picker) {
    picker = document.createElement("button");
    picker.type = "button";
    picker.className = "projects-version";
    picker.setAttribute("aria-haspopup", "dialog");
    picker.setAttribute("aria-expanded", "false");
    picker.innerHTML = stackIcon + '<span class="version-value"></span><span class="version-count"></span>';
    picker.addEventListener("click", () => open(picker));
    parent.querySelector("a").before(picker);
  }
  const value = [project === latestProject(project) && t("latest"), versionName(project)].filter(Boolean).join(" · ");
  const count = versionCount(project.group.versions.length);
  picker.querySelector(".version-value").textContent = value;
  picker.querySelector(".version-count").textContent = count;
  picker.setAttribute("aria-label", [t("version"), value, count].join(", "));
}

import { language, t, versionCount, dateLabel, numberLabel } from "./language.js";
import { findProject, latestProject } from "./project-data.js";

const versionName = label => label === "Original" ? t("original") : label;

export function addVersionBadge(frame, project) {
  if (!project.group) return;
  const badge = document.createElement("span");
  badge.className = "project-versions-badge";
  badge.setAttribute("aria-hidden", "true");
  badge.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="m1 5 7-3.5L15 5 8 8.5zM1 8l7 3.5L15 8M1 11l7 3.5 7-3.5"/></svg>';
  const count = document.createElement("span");
  count.dataset.number = project.group.versions.length;
  count.textContent = numberLabel(count.dataset.number);
  badge.append(count);
  frame.append(badge);
}

// A native menu gives the longest archives keyboard search and the system
// picker on touch screens. Keep it mounted while switching within a series.
export function updateVersionPicker(parent, project, change) {
  let picker = parent.querySelector(".projects-version");
  if (!project.group) {
    picker?.remove();
    return;
  }
  const latest = latestProject(project);
  if (picker?.dataset.latest !== String(latest.id) || picker.dataset.language !== language.code) {
    picker?.remove();
    picker = document.createElement("label");
    picker.className = "projects-version";
    picker.dataset.latest = latest.id;
    picker.dataset.language = language.code;
    picker.innerHTML = `
      <span class="version-value" aria-hidden="true"></span>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
      <span class="version-count" aria-hidden="true"></span>
      <select></select>`;
    const select = picker.querySelector("select");
    select.setAttribute("aria-label", t("version"));
    const archive = document.createElement("optgroup");
    archive.label = t("archive");
    const versions = project.group.versions;
    picker.querySelector(".version-count").textContent = versionCount(versions.length);
    select.add(new Option(latest.version ? t("latest") + " · " + latest.version : t("latest"), latest.id));
    for (const { id, label } of versions.slice(1)) {
      const date = Date.parse(findProject(id).sharedAt);
      archive.append(new Option(Number.isFinite(date) ? versionName(label) + " · " + dateLabel(date) : versionName(label), id));
    }
    select.append(archive);
    select.addEventListener("change", () => change(findProject(select.value)));
    parent.querySelector("a").before(picker);
  }
  const select = picker.querySelector("select");
  select.value = String(project.id);
  picker.querySelector(".version-value").textContent = project === latest
    ? select.options[0].text : versionName(project.version);
}

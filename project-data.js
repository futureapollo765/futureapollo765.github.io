import catalog from "./scratch-catalog.js";

const byId = new Map(catalog.items.map(project => [
  project.id,
  { ...project, url: `https://scratch.mit.edu/projects/${project.id}/` }
]));

// An upload keeps its own links, cover and text. Only lists of projects
// collapse versions, so bookmarked Scratch IDs always open that exact build.
for (const group of catalog.groups ?? []) {
  for (const { id, label } of group.versions) {
    const project = byId.get(id);
    project.group = group;
    project.version = label;
    project.uploadTitle = project.title;
    project.title = group.title;
  }
}

export function latestProject(project) {
  return project?.group ? byId.get(project.group.versions[0].id) : project;
}

// Keep the first occurrence of a series in Scratch's ordering, even when
// a newly shared backup appears ahead of the continuing main project.
function distinctProjects(ids) {
  return [...new Set(ids.map(id => latestProject(byId.get(id))))];
}

export const projects = distinctProjects(catalog.projects);
export const favorites = distinctProjects(catalog.favorites);

// Detail/player routes can include favorites without adding other authors'
// work to the studio's own map, index, picker, or timeline.
export function findProject(id) {
  const project = byId.get(Number(id));
  return project && String(project.id) === String(id) ? project : undefined;
}

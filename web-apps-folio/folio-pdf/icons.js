const paths = {
  brand:
    '<path fill="currentColor" stroke="none" d="M2 6 15 1l11 5-13 6zM2 10l11 5 13-5v5l-13 6-11-5zM2 19l11 5 13-6v3l-13 6-11-5z"/>',
  file: '<path d="M5 3h9l4 4v14H5zM14 3v5h4"/>',
  folder: '<path d="M2 7V4h7l3 3h9v3H6l-3 9H2zM6 10h16l-3 9H3"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  select: '<path d="m5 3 13 10-7 1-3 6z"/>',
  merge:
    '<rect x="3" y="3" width="11" height="14" rx="2"/><path d="M8 19v2h12V8h-3"/>',
  split: '<path d="M9 3H3v16h6m6-16h6v16h-6M12 2v3m0 3v3m0 3v3m0 3v2"/>',
  rotate: '<path d="M20 9a8 8 0 1 0 0 7m0-12v6h-6"/>',
  find: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  pageops:
    '<rect x="4" y="3" width="14" height="18" rx="2"/><path d="M8 9h6m-6 4h4"/>',
  sort: '<path d="M7 3v18m-4-4 4 4 4-4m6 4V3m-4 4 4-4 4 4"/>',
  text: '<path d="M3 7V4h18v3m-9-3v16m-4 0h8"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.4"/><path d="m4 18 5-5 3 3 5-7 4 6"/>',
  edit: '<path d="m4 20 2-7L16 3l5 5L10 18zM14 5l5 5"/>',
  num: '<path d="m9 3-3 18m12-18-3 18M3 9h18M2 15h18"/>',
  head: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18M3 16h18"/>',
  shield: '<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6"/>',
  undo: '<path d="m9 5-5 5 5 5M5 10h9q6 0 6 8"/>',
  redo: '<path d="m15 5 5 5-5 5m4-5h-9q-6 0-6 8"/>',
  fit: '<path d="M3 4v16m18-16v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3"/>',
  writer: '<path d="M4 4h16M4 9h12M4 14h16M4 19h10"/>',
};
function icon(k) {
  return (
    '<svg viewBox="' +
    (k === "brand" ? "0 0 28 28" : "0 0 24 24") +
    '" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    paths[k] +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-i]")
  .forEach((e) => (e.innerHTML = icon(e.dataset.i)));

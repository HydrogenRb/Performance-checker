const shapes = {
  down:"m6 9 6 6 6-6",right:"m9 6 6 6-6 6",
  folder:"M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8Z",
  save:"M4 3h12l5 5v13H3V3h1M7 3v6h9V3M7 21v-7h10v7",
  upload:"M12 16V3m-6 6 6-6 6 6M3 15v5h18v-5",
  search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.8q-1 .5-1 2.2m0 3h.1",
  file:"M5 2h9l5 5v15H5ZM14 2v6h5M8 15h2v-3h4v4h2",
  fold:"M6 4l6 6 6-6M6 20l6-6 6 6",
  module:"M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10",
  wave:"M2 15h4V6h6v12h6V9h4",
  bus:"M2 7h4l3 10h13M2 17h4L9 7h13",
  panel:"M3 4h18v16H3ZM9 4v16",
  pointer:"M4 3l16 10-8 1-4 7Z",
  hand:"M7 13V5a1.6 1.6 0 0 1 3.2 0v6-8a1.6 1.6 0 0 1 3.2 0v8-6a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0v7c0 9-10 9-13 4l-4-6a1.6 1.6 0 0 1 2.4-2Z",
  image:"M3 4h18v16H3ZM3 17l5-5 3 3 5-6 5 6M10 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  plusBox:"M3 4h18v16H3ZM8 12h8m-4-4v8",
  undo:"M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5",
  redo:"M20 10H10a6 6 0 0 0 0 12M15 5l5 5-5 5",
  plus:"M5 12h14m-7-7v14",minus:"M5 12h14",
  fit:"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  start:"M5 5v14M19 5 9 12l10 7Z",prev:"M8 5v14M19 6l-8 6 8 6Z",
  next:"M16 5v14M5 6l8 6-8 6Z",play:"M6 4v16l13-8Z",pause:"M7 4h3v16H7ZM14 4h3v16h-3Z",
  close:"M6 6l12 12M6 18 18 6",
  lock:"M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3",
  unlock:"M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0",
  trash:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  edit:"M4 16 16 4l4 4L8 20H4ZM13 7l4 4"
};
shapes.zoomIn = shapes.search + "M7 10h6m-3-3v6";
shapes.zoomOut = shapes.search + "M7 10h6";
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','icon');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.innerHTML = '<path d="'+shapes[name]+'" stroke="currentColor" stroke-width="1.8" fill="'+
    (['play','pause','pointer'].includes(name)?'currentColor':'none')+
    '" stroke-linecap="round" stroke-linejoin="round"/>';
  return svg;
}
document.querySelectorAll('[data-icon]').forEach(el => el.prepend(icon(el.dataset.icon)));


export const icons = {
  overview: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
  clients:
    "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m10-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0m3 3a3 3 0 0 0 0-6m2 12a4 4 0 0 1 3 4",
  queue: "M3 5h18l-7 8v6l-4 2v-8z",
  calendar: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
  deal: "M3 9l4-5h10l4 5-9 11zM3 9h18M9.5 4 12 20l2.5-16",
  plot: "M3 9l9-5 9 5-9 5zM3 13l9 5 9-5M3 17l9 5 9-5",
  team: "M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6m-6 9v-2a6 6 0 0 1 12 0v2m2-14a3 3 0 0 1 0 6m0 3a5 5 0 0 1 5 5",
  reports: "M4 20V10m5.3 10V4m5.4 16v-7M20 20V8",
  search: "M16 16l5 5m-3-11a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  plus: "M12 5v14M5 12h14",
  bell: "M4 17h16l-2-3v-4a6 6 0 0 0-12 0v4zm6 3a2 2 0 0 0 4 0",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m6 6 12 12M6 18 18 6",
  log: "M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01",
  pin: "M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 0 1 14 0zM14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  logout: "M9 4H4v16h5m0-8h12m-5-5 5 5-5 5",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  target: "M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-3 0h3v3",
  key: "M14 4a5 5 0 1 1-1 9l-7 7H3v-3l7-7a5 5 0 0 1 4-6zM16 7h.01",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12l3 3 5-6",
  alert: "M12 3 2 20h20zM12 10v4m0 3h.01",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-8h.01",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6m0 3h.01",
  inbox:
    "M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z",
  download: "M12 4v11m-5-5 5 5 5-5M4 20h16",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2",
};

export function icon(key) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key] || icons.overview}"/></svg>`;
}


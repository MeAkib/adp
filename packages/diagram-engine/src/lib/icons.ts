import type { ShapeType } from '@adp/diagram-model';

/** Simple stroke icons on a 24×24 grid (drawn for this project, no licence needed). */
export const ICONS: Record<ShapeType, string> = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7',
  router: 'M3 14h18v6H3z M7 17h.01 M11 17h.01 M8 10a5.5 5.5 0 0 1 8 0 M5.5 7.5a9 9 0 0 1 13 0',
  firewall:
    'M3 5h18v14H3z M3 9.7h18 M3 14.3h18 M9 5v4.7 M15 5v4.7 M6 9.7v4.6 M12 9.7v4.6 M18 9.7v4.6 M9 14.3V19 M15 14.3V19',
  switch: 'M3 8h18v8H3z M6 12h.01 M9 12h.01 M12 12h.01 M15 12h.01 M18 12h.01',
  loadbalancer: 'M12 3v6 M12 9 5 15 M12 9l7 6 M12 9v6 M3 15h4v5H3z M10 15h4v5h-4z M17 15h4v5h-4z',
  server: 'M4 3h16v6H4z M4 9h16v6H4z M4 15h16v6H4z M8 6h.01 M8 12h.01 M8 18h.01',
  vm: 'M3 4h18v12H3z M8 20h8 M12 16v4 M8 8h8v4H8z',
  app: 'M3 4h18v16H3z M3 8h18 M6 6h.01 M9 6h.01',
  database:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  storage: 'M3 5h18v6H3z M3 13h18v6H3z M17 8h.01 M17 16h.01',
  cloud: 'M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9Z',
  host: 'M4 3h16v6H4z M4 9h16v6H4z M8 6h.01 M8 12h.01',
  zone: 'M4 4h16v16H4z',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
};

/** Diagram link the user may not open (outside their locations). */
export const LOCK_ICON = 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4';

import { SAMPLE_APAC_ASSET_EDITS, SAMPLE_APAC_DRAFT, SAMPLE_APAC_LIVE, SAMPLE_SYDNEY_LIVE } from './samples';

import { childPath, type LocationNode } from './access';

import type { UserRole } from './api';
import type { AssetEdits } from './assets';
import type { DiagramDoc } from './schema';

/*
 * Demo data shared by the browser demo (web localRepo) and the DB seed (API).
 * Ids are fixed UUIDs so links and the user switcher work the same in both.
 * Times are "days ago" so the demo never looks stale.
 */

// ---------------------------------------------------------------- location tree

const lid = (n: number) => `019a8f00-0000-7000-a000-${String(n).padStart(12, '0')}`;

const node = (id: string, name: string, parent: LocationNode | null): LocationNode => ({
  id,
  name,
  parentId: parent?.id ?? null,
  path: childPath(parent?.path ?? null, id),
});
const ROOT = node(lid(1), 'B&G Group', null);
const AUSTRALIA = node(lid(2), 'Australia', ROOT);
const SYDNEY = node(lid(3), 'Sydney DC', AUSTRALIA);
const MELBOURNE = node(lid(4), 'Melbourne DC', AUSTRALIA);
const ASIA = node(lid(5), 'Asia', ROOT);
const MANILA = node(lid(6), 'Manila DC', ASIA);

/** Demo locations: a tree (organization › region › data centre). Names are unique in the demo. */
export const DEMO_LOCATIONS: LocationNode[] = [ROOT, AUSTRALIA, SYDNEY, MELBOURNE, ASIA, MANILA];
export const demoLocationByName = (name: string) => DEMO_LOCATIONS.find((l) => l.name === name);

// ---------------------------------------------------------------- users

export interface DemoUser {
  id: string;
  name: string;
  initials: string;
  email: string;
  role: UserRole;
  /** Granted locations (a grant covers everything below it). */
  locationIds: string[];
}

const uid = (n: number) => `019a8f00-0000-7000-8000-${String(n).padStart(12, '0')}`;

/** BRD FR-026: five roles. Grants show branch users vs head office (root). */
export const DEMO_USERS: DemoUser[] = [
  { id: uid(1), name: 'Akib Hasan', initials: 'AH', email: 'akib@example.com', role: 'editor', locationIds: [MANILA.id] },
  {
    id: uid(2),
    name: 'Farhana Rahman',
    initials: 'FR',
    email: 'farhana@example.com',
    role: 'editor',
    locationIds: [AUSTRALIA.id],
  },
  { id: uid(3), name: 'Nadia Islam', initials: 'NI', email: 'nadia@example.com', role: 'reviewer', locationIds: [ASIA.id] },
  {
    id: uid(4),
    name: 'Imran Chowdhury',
    initials: 'IC',
    email: 'imran@example.com',
    role: 'approver',
    locationIds: [ROOT.id],
  },
  { id: uid(5), name: 'Sam Lee', initials: 'SL', email: 'sam@example.com', role: 'viewer', locationIds: [SYDNEY.id] },
  { id: uid(6), name: 'Admin', initials: 'AD', email: 'admin@example.com', role: 'admin', locationIds: [ROOT.id] },
  {
    id: uid(7),
    name: 'Tom Baker',
    initials: 'TB',
    email: 'tom@example.com',
    role: 'reviewer',
    locationIds: [AUSTRALIA.id],
  },
  {
    id: uid(8),
    name: 'Priya Nair',
    initials: 'PN',
    email: 'priya@example.com',
    role: 'admin',
    locationIds: [AUSTRALIA.id],
  },
];
const [AKIB, FARHANA, NADIA, IMRAN] = DEMO_USERS.map((u) => u.id);

/** Scope (grant paths) of a demo user. */
export const demoScope = (u: Pick<DemoUser, 'locationIds'>) =>
  u.locationIds.flatMap((id) => DEMO_LOCATIONS.filter((l) => l.id === id).map((l) => l.path));

/** Password of every demo user after `pnpm db:seed` (development only). */
export const DEMO_PASSWORD = 'demo-password';

export interface DemoDiagram {
  id: string;
  name: string;
  folder: string;
  location: string;
  ownerId: string;
  versions: { version: number; doc: DiagramDoc; daysAgo: number; approvedBy: string; note: string }[];
  draft?: { doc: DiagramDoc; assetEdits: AssetEdits; authorId: string; daysAgo: number };
  lock?: { userId: string; daysAgo: number };
  /** Pending change request of the draft above. */
  pending?: { submittedBy: string; daysAgo: number; note: string };
}

const did = (n: number) => `019a8f00-0000-7000-9000-${String(n).padStart(12, '0')}`;

// older APAC versions, so History has something to show
const APAC_V3: DiagramDoc = {
  ...SAMPLE_APAC_LIVE,
  shapes: SAMPLE_APAC_LIVE.shapes.filter((s) => s.id !== 's-orders'),
  connectors: SAMPLE_APAC_LIVE.connectors.filter((c) => c.id !== 'c-app1-orders'),
};
const APAC_V4: DiagramDoc = {
  ...SAMPLE_APAC_LIVE,
  connectors: SAMPLE_APAC_LIVE.connectors.map((c) => (c.id === 'c-app1-orders' ? { ...c, label: '' } : c)),
};

// A regional WAN diagram that links to data-centre diagrams (one in Australia, one in Asia).
const shape = (id: string, type: 'cloud' | 'link', x: number, y: number, label: string, linkId?: string) => ({
  id,
  type,
  x,
  y,
  w: 168,
  h: 60,
  label,
  assetId: null,
  parentId: null,
  ...(linkId && { linkId }),
});
const AUSTRALIA_WAN: DiagramDoc = {
  schemaVersion: 1,
  shapes: [
    shape('s-wan', 'cloud', 280, 60, 'Group WAN'),
    shape('s-to-sydney', 'link', 120, 220, '', did(2)),
    shape('s-to-manila', 'link', 440, 220, '', did(3)),
  ],
  connectors: [
    { id: 'c-wan-syd', sourceId: 's-wan', targetId: 's-to-sydney', label: 'MPLS', style: 'solid', vertices: [] },
    { id: 'c-wan-mnl', sourceId: 's-wan', targetId: 's-to-manila', label: 'IPsec VPN', style: 'dashed', vertices: [] },
  ],
};

export const DEMO_DIAGRAMS: DemoDiagram[] = [
  {
    id: did(1),
    name: 'Network_Overview_APAC',
    folder: 'Networks / APAC',
    location: 'Manila DC',
    ownerId: AKIB,
    versions: [
      { version: 1, doc: APAC_V3, daysAgo: 60, approvedBy: IMRAN, note: 'Initial network layout' },
      { version: 2, doc: APAC_V4, daysAgo: 31, approvedBy: IMRAN, note: 'Added Orders DB' },
      { version: 3, doc: SAMPLE_APAC_LIVE, daysAgo: 12, approvedBy: NADIA, note: 'SQL labels' },
    ],
    draft: { doc: SAMPLE_APAC_DRAFT, assetEdits: SAMPLE_APAC_ASSET_EDITS, authorId: AKIB, daysAgo: 1 },
    pending: {
      submittedBy: AKIB,
      daysAgo: 1,
      note: 'Add VM-APP-02 for billing traffic and upgrade VM-APP-01 to RHEL 9.2.',
    },
  },
  {
    id: did(2),
    name: 'Sydney_DC_Core',
    folder: 'Networks / Sydney',
    location: 'Sydney DC',
    ownerId: FARHANA,
    versions: [{ version: 1, doc: SAMPLE_SYDNEY_LIVE, daysAgo: 20, approvedBy: IMRAN, note: 'Backup flow' }],
    draft: { doc: SAMPLE_SYDNEY_LIVE, assetEdits: {}, authorId: FARHANA, daysAgo: 0 },
    lock: { userId: FARHANA, daysAgo: 0 },
  },
  {
    id: did(3),
    name: 'Manila_App_Tier',
    folder: 'Applications',
    location: 'Manila DC',
    ownerId: AKIB,
    versions: [{ version: 1, doc: SAMPLE_APAC_LIVE, daysAgo: 5, approvedBy: NADIA, note: 'First version' }],
  },
  {
    id: did(4),
    name: 'Australia_WAN',
    folder: 'Networks / Australia',
    location: 'Australia',
    ownerId: FARHANA,
    versions: [{ version: 1, doc: AUSTRALIA_WAN, daysAgo: 8, approvedBy: IMRAN, note: 'WAN links to data centres' }],
  },
];

/** ISO time `days` ago at a fixed hour (keeps demo times readable). */
export function demoTime(days: number, hour = 10): string {
  const t = new Date();
  t.setDate(t.getDate() - days);
  t.setHours(hour, 15, 0, 0);
  return t.toISOString();
}

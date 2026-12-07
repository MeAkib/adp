import type { AssetEdits } from './assets';
import { SCHEMA_VERSION, type Connector, type DiagramDoc, type Shape } from './schema';

const card = (
  id: string,
  type: Shape['type'],
  x: number,
  y: number,
  assetId: string | null,
  label = '',
  parentId: string | null = null,
): Shape => ({
  id,
  type,
  x,
  y,
  w: 168,
  h: 60,
  label,
  assetId,
  parentId,
});
const link = (id: string, sourceId: string, targetId: string, label = ''): Connector => ({
  id,
  sourceId,
  targetId,
  label,
  style: 'solid',
  vertices: [],
});

/** Network_Overview_APAC — live version 5 (matches the UI design). */
export const SAMPLE_APAC_LIVE: DiagramDoc = {
  schemaVersion: SCHEMA_VERSION,
  shapes: [
    card('s-users', 'user', 40, 40, null, 'Users'),
    card('s-router', 'router', 40, 152, 'RTR-APAC-01'),
    card('s-fw', 'firewall', 40, 304, 'FW-APAC-01'),
    card('s-switch', 'switch', 40, 432, 'SW-APAC-01'),
    { id: 's-host', type: 'host', x: 224, y: 256, w: 424, h: 280, label: '', assetId: 'SRV-APAC-01', parentId: null },
    card('s-web', 'vm', 248, 432, 'VM-WEB-01', '', 's-host'),
    card('s-app1', 'vm', 456, 432, 'VM-APP-01', '', 's-host'),
    card('s-billing', 'database', 696, 304, 'DB-BILLING'),
    card('s-orders', 'database', 696, 432, 'DB-MNL-ORD'),
  ],
  connectors: [
    link('c-users-router', 's-users', 's-router', 'HTTPS'),
    link('c-router-fw', 's-router', 's-fw'),
    link('c-fw-switch', 's-fw', 's-switch'),
    link('c-switch-web', 's-switch', 's-web'),
    link('c-web-app1', 's-web', 's-app1'),
    link('c-app1-orders', 's-app1', 's-orders', 'SQL'),
    link('c-web-billing', 's-web', 's-billing', 'SQL'),
  ],
};

/** Draft for change request CR-0042: add VM-APP-02, move billing traffic to it. */
export const SAMPLE_APAC_DRAFT: DiagramDoc = {
  ...SAMPLE_APAC_LIVE,
  shapes: [...SAMPLE_APAC_LIVE.shapes, card('s-app2', 'vm', 456, 304, 'VM-APP-02', '', 's-host')],
  connectors: [
    ...SAMPLE_APAC_LIVE.connectors.filter((c) => c.id !== 'c-web-billing'),
    link('c-web-app2', 's-web', 's-app2'),
    link('c-app2-billing', 's-app2', 's-billing', 'SQL'),
  ],
};

export const SAMPLE_APAC_ASSET_EDITS: AssetEdits = {
  'VM-APP-01': { os: 'RHEL 9.2' },
};

/** Sydney_DC_Core — a second live diagram. */
export const SAMPLE_SYDNEY_LIVE: DiagramDoc = {
  schemaVersion: SCHEMA_VERSION,
  shapes: [
    card('y-cloud', 'cloud', 40, 60, null, 'Internet'),
    card('y-lb', 'loadbalancer', 260, 60, 'LB-SYD-01'),
    {
      id: 'y-zone',
      type: 'zone',
      x: 220,
      y: 180,
      w: 640,
      h: 220,
      label: 'Sydney DC – app zone',
      assetId: null,
      parentId: null,
    },
    card('y-crm', 'app', 260, 240, 'APP-CRM', '', 'y-zone'),
    card('y-files', 'server', 460, 240, 'SRV-SYD-02', '', 'y-zone'),
    card('y-hr', 'database', 660, 240, 'DB-HR-01', '', 'y-zone'),
    card('y-backup', 'storage', 460, 460, 'ST-SYD-01'),
  ],
  connectors: [
    link('yc-1', 'y-cloud', 'y-lb', 'HTTPS'),
    link('yc-2', 'y-lb', 'y-crm'),
    link('yc-3', 'y-crm', 'y-hr', 'SQL'),
    link('yc-4', 'y-files', 'y-backup', 'Nightly backup'),
  ],
};

import type { ShapeType } from './schema';

export interface ShapeTypeInfo {
  type: ShapeType;
  label: string;
  group: 'Network' | 'Compute' | 'Data' | 'Other';
  w: number;
  h: number;
}

export const ASSET_SIZE = { w: 168, h: 60 } as const;

export const SHAPE_CATALOG: ShapeTypeInfo[] = [
  { type: 'user', label: 'Users', group: 'Network', ...ASSET_SIZE },
  { type: 'router', label: 'Router', group: 'Network', ...ASSET_SIZE },
  { type: 'firewall', label: 'Firewall', group: 'Network', ...ASSET_SIZE },
  { type: 'switch', label: 'Switch', group: 'Network', ...ASSET_SIZE },
  { type: 'loadbalancer', label: 'Load balancer', group: 'Network', ...ASSET_SIZE },
  { type: 'server', label: 'Server', group: 'Compute', ...ASSET_SIZE },
  { type: 'vm', label: 'Virtual machine', group: 'Compute', ...ASSET_SIZE },
  { type: 'app', label: 'Application', group: 'Compute', ...ASSET_SIZE },
  { type: 'host', label: 'Host (group)', group: 'Compute', w: 420, h: 260 },
  { type: 'database', label: 'Database', group: 'Data', ...ASSET_SIZE },
  { type: 'storage', label: 'Storage', group: 'Data', ...ASSET_SIZE },
  { type: 'cloud', label: 'Internet / cloud', group: 'Other', ...ASSET_SIZE },
  { type: 'zone', label: 'Zone (group)', group: 'Other', w: 520, h: 320 },
  { type: 'link', label: 'Diagram link', group: 'Other', ...ASSET_SIZE },
];

export const shapeInfo = (type: ShapeType): ShapeTypeInfo =>
  SHAPE_CATALOG.find((s) => s.type === type) ?? SHAPE_CATALOG[0];

import type { ShapeType } from './schema';

export const DATA_CLASSES = ['personal', 'financial', 'health', 'confidential'] as const;
export type DataClass = (typeof DATA_CLASSES)[number];

export const DATA_CLASS_LABEL: Record<DataClass, string> = {
  personal: 'Personal',
  financial: 'Financial',
  health: 'Health',
  confidential: 'Confidential',
};

/** When an asset has more than one class, the overlay colour uses the first one in this order. */
const PRIORITY: DataClass[] = ['health', 'personal', 'financial', 'confidential'];
export function primaryDataClass(classes: readonly DataClass[]): DataClass | null {
  return PRIORITY.find((c) => classes.includes(c)) ?? null;
}

export interface Asset {
  /** Business key, e.g. VM-APP-01. Unique in the inventory. */
  id: string;
  name: string;
  type: ShapeType;
  location: string;
  dataClasses: DataClass[];
  /** Free attributes from the inventory (OS, IP, owner ...). */
  attrs: Record<string, string>;
  /**
   * Outside the user's locations (e.g. a head-office firewall on a branch diagram): only id, name,
   * type and location are sent; attributes and data classes are hidden and cannot be edited.
   */
  restricted?: boolean;
}

/** Draft edits to asset attributes, keyed by asset id. Part of a change request. */
export type AssetEdits = Record<string, Record<string, string>>;

export function applyAssetEdits(asset: Asset, edits: AssetEdits): Asset {
  const e = edits[asset.id];
  return e ? { ...asset, attrs: { ...asset.attrs, ...e } } : asset;
}

/** Sample inventory for the front-end build. The API replaces this later. */
export const SAMPLE_ASSETS: Asset[] = [
  {
    id: 'RTR-APAC-01',
    name: 'Router',
    type: 'router',
    location: 'Manila DC',
    dataClasses: [],
    attrs: { model: 'Cisco ISR 4451', ip: '10.20.0.1', owner: 'Network team' },
  },
  {
    id: 'FW-APAC-01',
    name: 'Firewall',
    type: 'firewall',
    location: 'Manila DC',
    dataClasses: [],
    attrs: { model: 'FortiGate 200F', ip: '10.20.0.2', owner: 'Security team' },
  },
  {
    id: 'SW-APAC-01',
    name: 'Core switch',
    type: 'switch',
    location: 'Manila DC',
    dataClasses: [],
    attrs: { model: 'Catalyst 9300', ip: '10.20.0.3', owner: 'Network team' },
  },
  {
    id: 'SRV-APAC-01',
    name: 'Host SRV-APAC-01',
    type: 'host',
    location: 'Manila DC',
    dataClasses: [],
    attrs: { model: 'Dell R750', hypervisor: 'VMware ESXi 8.0', owner: 'Infra team' },
  },
  {
    id: 'VM-WEB-01',
    name: 'Web VM',
    type: 'vm',
    location: 'Manila DC',
    dataClasses: [],
    attrs: { os: 'Ubuntu 22.04', ip: '10.20.1.10', owner: 'Web team' },
  },
  {
    id: 'VM-APP-01',
    name: 'App VM',
    type: 'vm',
    location: 'Manila DC',
    dataClasses: ['personal'],
    attrs: { os: 'RHEL 8.9', ip: '10.20.1.20', owner: 'Orders team' },
  },
  {
    id: 'VM-APP-02',
    name: 'App VM 2',
    type: 'vm',
    location: 'Manila DC',
    dataClasses: ['personal'],
    attrs: { os: 'RHEL 9.2', ip: '10.20.1.21', owner: 'Orders team' },
  },
  {
    id: 'DB-BILLING',
    name: 'Billing DB',
    type: 'database',
    location: 'Manila DC',
    dataClasses: ['financial'],
    attrs: { engine: 'PostgreSQL 16', ip: '10.20.2.10', owner: 'Finance IT' },
  },
  {
    id: 'DB-MNL-ORD',
    name: 'Orders DB',
    type: 'database',
    location: 'Manila DC',
    dataClasses: ['personal'],
    attrs: { engine: 'SQL Server 2022', ip: '10.20.2.20', owner: 'Orders team' },
  },
  {
    id: 'DB-HR-01',
    name: 'HR DB',
    type: 'database',
    location: 'Sydney DC',
    dataClasses: ['personal', 'health'],
    attrs: { engine: 'PostgreSQL 15', ip: '10.10.2.15', owner: 'HR IT' },
  },
  {
    id: 'ST-SYD-01',
    name: 'Backup storage',
    type: 'storage',
    location: 'Sydney DC',
    dataClasses: ['confidential'],
    attrs: { model: 'NetApp AFF A250', owner: 'Infra team' },
  },
  {
    id: 'LB-SYD-01',
    name: 'Load balancer',
    type: 'loadbalancer',
    location: 'Sydney DC',
    dataClasses: [],
    attrs: { model: 'F5 BIG-IP', ip: '10.10.0.5', owner: 'Network team' },
  },
  {
    id: 'APP-CRM',
    name: 'CRM',
    type: 'app',
    location: 'Sydney DC',
    dataClasses: ['personal', 'confidential'],
    attrs: { vendor: 'In-house', owner: 'Sales IT' },
  },
  {
    id: 'SRV-SYD-02',
    name: 'File server',
    type: 'server',
    location: 'Sydney DC',
    dataClasses: ['confidential'],
    attrs: { os: 'Windows Server 2022', ip: '10.10.1.30', owner: 'Infra team' },
  },
];

import type { ShapeType } from '@adp/diagram-model';
import type { TypeSource } from './types';

/**
 * Keyword rules, checked in order (first match wins). Specific words come
 * before general ones: "database server" must become database, not server.
 */
const RULES: [ShapeType, string[]][] = [
  ['firewall', ['firewall', 'fw', 'asa', 'fortigate', 'paloalto', 'checkpoint']],
  [
    'loadbalancer',
    [
      'loadbalancer',
      'load_balancer',
      'lb',
      'f5',
      'bigip',
      'balancer',
      'loadbalancing',
      'load_balancing',
      'elb',
      'alb',
      'nlb',
      'application_gateway',
    ],
  ],
  ['router', ['router', 'rtr', 'gateway']],
  ['switch', ['switch', 'sw', 'l2', 'l3switch']],
  [
    'database',
    [
      'database',
      'db',
      'datastore',
      'sql',
      'cylinder',
      'oracle',
      'postgres',
      'postgresql',
      'mysql',
      'mongodb',
      'rds',
      'aurora',
      'dynamodb',
      'cosmos',
      'cosmosdb',
      'redis',
      'elasticache',
    ],
  ],
  [
    'storage',
    ['storage', 's3', 'blob', 'efs', 'ebs', 'bucket', 'san', 'nas', 'disk', 'backup', 'tape', 'netapp', 'array'],
  ],
  ['vm', ['vm', 'virtualmachine', 'virtual_machine', 'virtual', 'ec2', 'instance', 'compute_engine']],
  [
    'user',
    [
      'user',
      'users',
      'person',
      'actor',
      'people',
      'customer',
      'customers',
      'staff',
      'workstation',
      'pc',
      'laptop',
      'desktop',
      'client',
      'mobile',
    ],
  ],
  ['cloud', ['cloud', 'internet', 'wan', 'cloudfront', 'cdn']],
  [
    'app',
    [
      'application',
      'app',
      'web',
      'service',
      'portal',
      'api',
      'crm',
      'erp',
      'lambda',
      'function',
      'ecs',
      'eks',
      'kubernetes',
    ],
  ],
  ['server', ['server', 'srv', 'host', 'esx', 'esxi', 'hypervisor', 'rack', 'blade', 'mainframe']],
];

/** Split "shape=mxgraph.cisco.routers.router;html=1" or "Web-VM 01" into lower-case words. */
export function tokens(text: string): string[] {
  const words = text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out = new Set<string>();
  for (const w of words) {
    out.add(w);
    if (w.length > 3 && w.endsWith('s')) out.add(w.slice(0, -1)); // routers → router
    if (/\D\d+$/.test(w)) out.add(w.replace(/\d+$/, '')); // cylinder3 → cylinder
  }
  // joined pairs catch "load_balancer", "virtual machine", "big ip", "file_server"
  for (let i = 0; i < words.length - 1; i++) {
    out.add(words[i] + words[i + 1]);
    out.add(`${words[i]}_${words[i + 1]}`);
  }
  return [...out];
}

export function typeFromText(text: string): ShapeType | null {
  if (!text) return null;
  const t = new Set(tokens(text));
  for (const [type, words] of RULES) if (words.some((w) => t.has(w))) return type;
  return null;
}

/**
 * Stencil/master names are reliable; labels are a guess. Unknown → server,
 * flagged so the review list asks a person to check it.
 */
export function detectType(stencil: string, label: string): { type: ShapeType; source: TypeSource } {
  // the last part of a stencil name is the most specific: "mxgraph.cisco.storage.cloud" is a cloud
  const lastParts = stencil
    .split(/\s+/)
    .map((p) => p.split('.').pop() ?? '')
    .join(' ');
  const fromStencil = typeFromText(lastParts) ?? typeFromText(stencil);
  if (fromStencil) return { type: fromStencil, source: 'stencil' };
  const fromLabel = typeFromText(label);
  if (fromLabel) return { type: fromLabel, source: 'label' };
  return { type: 'server', source: 'default' };
}

/** Groups become a host if they look like a physical host, otherwise a zone. */
export function containerType(label: string, stencil: string): ShapeType {
  const t = typeFromText(`${stencil} ${label}`);
  return t === 'server' || t === 'vm' ? 'host' : 'zone';
}

/** Shape-data keys that hold an asset id (compared without spaces, dashes or underscores). */
const ASSET_KEYS = new Set(['assetid', 'assettag', 'asset', 'ciid', 'ci', 'cmdbid']);
const normKey = (k: string) => k.toLowerCase().replace(/[\s_-]+/g, '');

export function assetHintFrom(props: Record<string, string>): string | null {
  for (const [k, v] of Object.entries(props)) {
    if (v?.trim() && ASSET_KEYS.has(normKey(k))) return v.trim();
  }
  return null;
}

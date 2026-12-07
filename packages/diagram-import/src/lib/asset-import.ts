import { DATA_CLASSES, type Asset, type DataClass, type FieldChange, type ShapeType } from '@adp/diagram-model';

/**
 * Asset inventory import from a sheet: map columns → check every row → apply.
 * Rows are matched to the inventory by asset id. Error rows are skipped;
 * warning rows are imported.
 */

export type TargetField = 'id' | 'name' | 'type' | 'location' | 'dataClasses' | 'attr' | 'skip';

export interface ColumnMapping {
  index: number;
  header: string;
  sample: string;
  target: TargetField;
  /** For target "attr": the attribute key, e.g. "os". */
  attrKey: string;
  /** matched = exact header match; suggested = a guess to check; skip = not imported. */
  status: 'matched' | 'suggested' | 'skip';
}

export const REQUIRED_FIELDS: TargetField[] = ['id', 'name', 'type', 'location'];

export const FIELD_LABEL: Record<TargetField, string> = {
  id: 'Asset ID (required)',
  name: 'Asset name (required)',
  type: 'Asset type (required)',
  location: 'Location (required)',
  dataClasses: 'Data classes',
  attr: 'Attribute',
  skip: 'Do not import',
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const FIELD_ALIASES: [TargetField, string[], string[]][] = [
  // [field, exact aliases, partial words (→ suggested)]
  ['id', ['asset id', 'assetid', 'asset tag', 'id', 'ci id', 'cmdb id'], ['asset id', 'tag']],
  ['name', ['name', 'asset name', 'display name'], ['hostname', 'host name']],
  ['type', ['type', 'asset type'], ['category', 'class', 'kind']],
  ['location', ['location', 'site', 'data centre', 'data center', 'datacenter'], ['dc', 'facility', 'room']],
  ['dataClasses', ['data class', 'data classes', 'data classification', 'classification'], ['sensitivity', 'privacy']],
];

/** Known attribute columns → stable keys. */
const ATTR_ALIASES: [string, string[]][] = [
  ['os', ['os', 'operating system', 'os version']],
  ['ip', ['ip', 'ip address', 'ipv4']],
  ['owner', ['owner', 'business owner', 'asset owner']],
  ['vendor', ['vendor', 'make', 'manufacturer']],
  ['model', ['model']],
  ['serial', ['serial', 'serial number', 'serial no']],
  ['engine', ['engine', 'db engine', 'database engine']],
  ['hypervisor', ['hypervisor']],
  ['environment', ['environment', 'env']],
];

const slug = (header: string) => norm(header).replace(/ /g, '_') || 'column';

export function autoMapColumns(headers: string[], sample: string[] = []): ColumnMapping[] {
  const used = new Set<TargetField>();
  return headers.map((header, index) => {
    const h = norm(header);
    const base = { index, header, sample: sample[index] ?? '', attrKey: slug(header) };
    for (const [field, exact] of FIELD_ALIASES) {
      if (!used.has(field) && exact.includes(h)) {
        used.add(field);
        return { ...base, target: field, status: 'matched' as const };
      }
    }
    for (const [key, aliases] of ATTR_ALIASES) {
      if (aliases.includes(h)) return { ...base, target: 'attr' as const, attrKey: key, status: 'matched' as const };
    }
    for (const [field, , partial] of FIELD_ALIASES) {
      if (!used.has(field) && partial.some((p) => h.split(' ').includes(p) || h === p)) {
        used.add(field);
        return { ...base, target: field, status: 'suggested' as const };
      }
    }
    return { ...base, target: 'skip' as const, status: 'skip' as const };
  });
}

/** Required fields not mapped to any column. */
export function missingFields(mapping: ColumnMapping[]): TargetField[] {
  return REQUIRED_FIELDS.filter((f) => !mapping.some((m) => m.target === f));
}

const TYPE_WORDS: [ShapeType, string[]][] = [
  ['server', ['server', 'physical server', 'bare metal', 'physical']],
  ['vm', ['vm', 'virtual machine', 'virtual server', 'vps']],
  ['database', ['database', 'db', 'database server', 'database instance']],
  ['router', ['router']],
  ['firewall', ['firewall', 'fw']],
  ['switch', ['switch', 'network switch']],
  ['loadbalancer', ['load balancer', 'loadbalancer', 'lb']],
  ['app', ['application', 'app', 'software', 'service', 'web application']],
  ['storage', ['storage', 'san', 'nas', 'storage array', 'backup storage']],
  ['cloud', ['cloud', 'cloud service', 'internet', 'saas']],
  ['host', ['host', 'hypervisor', 'esxi host', 'virtual host']],
  ['user', ['user', 'users', 'user group']],
];

export function parseAssetType(value: string): ShapeType | null {
  const v = norm(value);
  for (const [type, words] of TYPE_WORDS) if (words.includes(v)) return type;
  return null;
}

const CLASS_WORDS: [DataClass | 'none', string[]][] = [
  ['personal', ['personal', 'pii', 'personal data']],
  ['financial', ['financial', 'finance', 'pci', 'payment']],
  ['health', ['health', 'phi', 'medical']],
  ['confidential', ['confidential', 'restricted', 'secret', 'internal confidential']],
  ['none', ['none', 'unclassified', 'public', 'n a', 'na', '']],
];

export function parseDataClasses(value: string): { classes: DataClass[]; unknown: string[] } {
  const classes = new Set<DataClass>();
  const unknown: string[] = [];
  for (const raw of value.split(/[,;/|]+/)) {
    const v = norm(raw);
    const hit = CLASS_WORDS.find(([, words]) => words.includes(v));
    if (!hit) unknown.push(raw.trim());
    else if (hit[0] !== 'none') classes.add(hit[0]);
  }
  return { classes: DATA_CLASSES.filter((c) => classes.has(c)), unknown: unknown.filter(Boolean) };
}

export type RowStatus = 'new' | 'update' | 'unchanged' | 'error';

export interface RowResult {
  /** Row number as the user sees it in Excel (header = row 1). */
  rowNumber: number;
  status: RowStatus;
  assetId: string;
  asset: Asset | null;
  changes: FieldChange[];
  errors: string[];
  warnings: string[];
}

export interface IssueGroup {
  level: 'error' | 'warning';
  message: string;
  rows: number[];
}

export interface AssetCheck {
  rows: RowResult[];
  counts: { new: number; update: number; unchanged: number; error: number; warning: number };
  issues: IssueGroup[];
}

/**
 * Check data rows against the mapping and the current inventory.
 * Empty cells never blank out existing values.
 */
export function checkAssetRows(
  dataRows: string[][],
  mapping: ColumnMapping[],
  inventory: Asset[],
  firstRowNumber = 2,
): AssetCheck {
  const byId = new Map(inventory.map((a) => [a.id.toLowerCase(), a]));
  const knownLocations = new Set(inventory.map((a) => a.location.toLowerCase()));
  const seen = new Map<string, number>();
  const col = (f: TargetField) => mapping.find((m) => m.target === f)?.index;
  const issues = new Map<string, IssueGroup>();
  const addIssue = (level: IssueGroup['level'], key: string, row: number) => {
    const g = issues.get(`${level}:${key}`) ?? { level, message: key, rows: [] };
    g.rows.push(row);
    issues.set(`${level}:${key}`, g);
  };

  const rows: RowResult[] = dataRows.map((cells, i) => {
    const rowNumber = firstRowNumber + i;
    const get = (f: TargetField) => {
      const idx = col(f);
      return idx === undefined ? '' : (cells[idx] ?? '').trim();
    };
    const errors: string[] = [];
    const warnings: string[] = [];

    const id = get('id');
    const existing = id ? byId.get(id.toLowerCase()) : undefined;
    if (!id) errors.push('Missing asset ID');
    else if (seen.has(id.toLowerCase())) errors.push(`Duplicate asset ID (also on row ${seen.get(id.toLowerCase())})`);
    if (id) seen.set(id.toLowerCase(), rowNumber);

    const name = get('name') || existing?.name || '';
    if (!name) errors.push('Missing name');

    const typeText = get('type');
    let type = existing?.type ?? null;
    if (typeText) {
      type = parseAssetType(typeText);
      if (!type) errors.push(`Unknown asset type "${typeText}"`);
    } else if (!existing) errors.push('Missing asset type');

    const location = get('location') || existing?.location || '';
    if (!location) errors.push('Missing location');
    else if (!knownLocations.has(location.toLowerCase())) warnings.push(`New location "${location}"`);

    let dataClasses = existing?.dataClasses ?? [];
    if (col('dataClasses') !== undefined && get('dataClasses')) {
      const parsed = parseDataClasses(get('dataClasses'));
      dataClasses = parsed.classes;
      for (const u of parsed.unknown) warnings.push(`Unknown data class "${u}" (ignored)`);
    }

    const attrs: Record<string, string> = { ...(existing?.attrs ?? {}) };
    for (const m of mapping) {
      if (m.target !== 'attr') continue;
      const v = (cells[m.index] ?? '').trim();
      if (v) attrs[m.attrKey] = v;
    }

    // group by message without the row-specific value: 'Unknown asset type "Firewal"' → 'Unknown asset type'
    const group = (m: string) => m.replace(/ \(also on row \d+\)/, '').replace(/\s*".*?"/g, '');
    for (const e of errors) addIssue('error', group(e), rowNumber);
    for (const w of warnings) addIssue('warning', group(w), rowNumber);

    if (errors.length || !type) {
      return { rowNumber, status: 'error' as const, assetId: id, asset: null, changes: [], errors, warnings };
    }
    const asset: Asset = { id: existing?.id ?? id, name, type, location, dataClasses, attrs };
    const changes = existing ? assetChanges(existing, asset) : [];
    const status: RowStatus = !existing ? 'new' : changes.length ? 'update' : 'unchanged';
    return { rowNumber, status, assetId: asset.id, asset, changes, errors, warnings };
  });

  const counts = { new: 0, update: 0, unchanged: 0, error: 0, warning: 0 };
  for (const r of rows) {
    counts[r.status]++;
    if (r.status !== 'error' && r.warnings.length) counts.warning++;
  }
  const order = (g: IssueGroup) => (g.level === 'error' ? 0 : 1);
  return {
    rows,
    counts,
    issues: [...issues.values()].sort((a, b) => order(a) - order(b) || b.rows.length - a.rows.length),
  };
}

function assetChanges(a: Asset, b: Asset): FieldChange[] {
  const out: FieldChange[] = [];
  if (a.name !== b.name) out.push({ field: 'name', from: a.name, to: b.name });
  if (a.type !== b.type) out.push({ field: 'type', from: a.type, to: b.type });
  if (a.location !== b.location) out.push({ field: 'location', from: a.location, to: b.location });
  const dcA = a.dataClasses.join(', ') || 'Unclassified';
  const dcB = b.dataClasses.join(', ') || 'Unclassified';
  if (dcA !== dcB) out.push({ field: 'data classes', from: dcA, to: dcB });
  for (const k of new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)])) {
    if ((a.attrs[k] ?? '') !== (b.attrs[k] ?? ''))
      out.push({ field: k, from: a.attrs[k] || '—', to: b.attrs[k] || '—' });
  }
  return out;
}

/** New inventory after import: valid rows replace or add assets; error rows are skipped. */
export function applyAssetImport(inventory: Asset[], check: AssetCheck): Asset[] {
  const next = new Map(inventory.map((a) => [a.id, a]));
  for (const r of check.rows)
    if (r.asset && (r.status === 'new' || r.status === 'update')) next.set(r.asset.id, r.asset);
  return [...next.values()];
}

/** CSV template users can open in Excel. */
export function assetTemplateCsv(): string {
  return [
    'Asset ID,Name,Type,Location,Data classes,OS,IP,Owner,Vendor,Model',
    'VM-APP-03,App VM 3,Virtual machine,Manila DC,Personal,RHEL 9.4,10.20.1.22,Orders team,VMware,',
    'DB-FIN-02,Finance DB,Database,Sydney DC,"Financial, Confidential",,10.10.2.30,Finance IT,Microsoft,SQL Server 2022',
  ].join('\r\n');
}

/** Issue list as CSV for the "Download issue list" button. */
export function issuesCsv(check: AssetCheck): string {
  const esc = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = ['Row,Asset ID,Level,Message'];
  for (const r of check.rows) {
    for (const e of r.errors) lines.push([r.rowNumber, r.assetId, 'Error', e].map((v) => esc(String(v))).join(','));
    for (const w of r.warnings) lines.push([r.rowNumber, r.assetId, 'Warning', w].map((v) => esc(String(v))).join(','));
  }
  return lines.join('\r\n');
}

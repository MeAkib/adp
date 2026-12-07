'use client';

import type { LocationInfo } from '@adp/diagram-model';

/** Indented tree as a native <select> (keyboard and screen readers for free). */
export function LocationSelect(p: {
  tree: (LocationInfo & { depth: number })[];
  value: string;
  onChange: (id: string) => void;
  /** Which locations can be picked (others show greyed for context). Default: in scope. */
  selectable?: (l: LocationInfo) => boolean;
  placeholder?: string;
  id?: string;
}) {
  const ok = p.selectable ?? ((l: LocationInfo) => l.inScope);
  return (
    <select id={p.id} className="ui-select" value={p.value} onChange={(e) => p.onChange(e.target.value)} required>
      {p.placeholder !== undefined && <option value="">{p.placeholder}</option>}
      {p.tree.map((l) => (
        <option key={l.id} value={l.id} disabled={!ok(l)}>
          {`${'   '.repeat(l.depth)}${l.name}`}
        </option>
      ))}
    </select>
  );
}

/** Checkbox list of locations (user grants). A tick on a parent covers its children. */
export function LocationChecklist(p: {
  tree: (LocationInfo & { depth: number })[];
  value: string[];
  onChange: (ids: string[]) => void;
  selectable: (l: LocationInfo) => boolean;
  className?: string;
}) {
  const covered = (l: LocationInfo) =>
    p.value.some((id) => id !== l.id && l.path.includes(`/${id}/`));
  return (
    <div className={p.className} role="group" aria-label="Locations">
      {p.tree.map((l) => (
        <label key={l.id} style={{ paddingLeft: l.depth * 16 }}>
          <input
            type="checkbox"
            disabled={!p.selectable(l) || covered(l)}
            checked={p.value.includes(l.id) || covered(l)}
            onChange={(e) =>
              p.onChange(e.target.checked ? [...p.value, l.id] : p.value.filter((x) => x !== l.id))
            }
          />{' '}
          {l.name}
          {covered(l) && <small> (included)</small>}
        </label>
      ))}
    </div>
  );
}

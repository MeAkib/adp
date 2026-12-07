import {
  SAMPLE_APAC_ASSET_EDITS,
  SAMPLE_APAC_DRAFT,
  SAMPLE_APAC_LIVE,
  SAMPLE_ASSETS,
  SAMPLE_SYDNEY_LIVE,
  diff,
  emptyDoc,
  mergeForReview,
  newId,
  parseDiagramDoc,
  summarize,
  validateDoc,
} from '../index';

describe('newId', () => {
  it('creates a valid, time-ordered UUID v7', () => {
    const a = newId(1_700_000_000_000);
    const b = newId(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});

describe('schema', () => {
  it('parses the samples and fills defaults', () => {
    expect(parseDiagramDoc(SAMPLE_APAC_LIVE).shapes).toHaveLength(9);
    const doc = parseDiagramDoc({
      schemaVersion: 1,
      shapes: [{ id: 'a', type: 'vm', x: 0, y: 0, w: 10, h: 10 }],
      connectors: [],
    });
    expect(doc.shapes[0]).toMatchObject({ label: '', assetId: null, parentId: null });
  });

  it('rejects an unknown shape type', () => {
    expect(() =>
      parseDiagramDoc({
        schemaVersion: 1,
        shapes: [{ id: 'a', type: 'toaster', x: 0, y: 0, w: 1, h: 1 }],
        connectors: [],
      }),
    ).toThrow();
  });

  it('finds broken references', () => {
    const doc = emptyDoc();
    doc.shapes.push({ id: 'a', type: 'vm', x: 0, y: 0, w: 1, h: 1, label: '', assetId: 'X', parentId: 'missing' });
    doc.connectors.push({ id: 'c', sourceId: 'a', targetId: 'nope', label: '', style: 'solid', vertices: [] });
    const errors = validateDoc(doc).filter((i) => i.level === 'error');
    expect(errors.map((e) => e.id)).toEqual(['a', 'c']);
  });

  it('samples have no errors', () => {
    for (const d of [SAMPLE_APAC_LIVE, SAMPLE_APAC_DRAFT, SAMPLE_SYDNEY_LIVE]) {
      expect(validateDoc(d).filter((i) => i.level === 'error')).toEqual([]);
    }
  });
});

describe('diff', () => {
  it('matches change request CR-0042', () => {
    const d = diff(SAMPLE_APAC_LIVE, SAMPLE_APAC_DRAFT, {
      assets: SAMPLE_ASSETS,
      assetEdits: SAMPLE_APAC_ASSET_EDITS,
    });
    expect(d.counts).toEqual({ added: 3, removed: 1, modified: 1 });
    expect(d.marks['s-app2']).toBe('added');
    expect(d.marks['c-web-billing']).toBe('removed');
    expect(d.marks['s-app1']).toBe('modified'); // via asset edit
    expect(d.changes.find((c) => c.target === 'asset')?.fields).toEqual([
      { field: 'os', from: 'RHEL 8.9', to: 'RHEL 9.2' },
    ]);
    expect(summarize(d)).toBe('3 added · 1 changed · 1 removed');
  });

  it('ignores pure moves unless asked', () => {
    const moved = structuredClone(SAMPLE_APAC_LIVE);
    moved.shapes[0].x += 50;
    expect(diff(SAMPLE_APAC_LIVE, moved).changes).toEqual([]);
    expect(diff(SAMPLE_APAC_LIVE, moved, { includeMoves: true }).counts.modified).toBe(1);
  });

  it('merges removed items back in for review', () => {
    const merged = mergeForReview(SAMPLE_APAC_LIVE, SAMPLE_APAC_DRAFT);
    expect(merged.connectors.map((c) => c.id)).toContain('c-web-billing');
    expect(merged.shapes.map((s) => s.id)).toContain('s-app2');
  });
});

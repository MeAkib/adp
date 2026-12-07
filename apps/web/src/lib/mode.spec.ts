import { demoLocationByName, emptyDoc } from '@adp/diagram-model';

import { computeMode, isEditable, reviewRightsFor, sourceFor } from './mode';
import { DEMO } from './users';

import type { DiagramRecord } from './repo';

const who = (first: string) => {
  const u = DEMO.find((x) => x.name.startsWith(first));
  if (!u) throw new Error(first);
  return u;
};
const [akib, nadia, tom, sam, admin] = ['Akib', 'Nadia', 'Tom', 'Sam', 'Admin'].map(who);
const ui = { compare: false, versionView: null };
const manila = demoLocationByName('Manila DC');

const base: DiagramRecord = {
  id: 'd1',
  name: 'Test',
  folder: '',
  location: 'Manila DC',
  locationId: manila?.id ?? '',
  locationPath: manila?.path ?? '',
  ownerId: akib.id,
  liveVersion: 0,
  liveDoc: emptyDoc(),
  versions: [],
  draft: null,
  lock: null,
  change: null,
  updatedAt: '',
};
const draft = { doc: emptyDoc(), assetEdits: {}, authorId: akib.id, updatedAt: '' };
const lock = (userId: string) => ({ userId, since: '', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
const pending = {
  id: 'cr-1',
  label: 'CR-0001',
  status: 'pending' as const,
  stage: 'review' as const,
  steps: 1 as const,
  submittedBy: akib.id,
  submittedAt: '',
  note: '',
};

describe('computeMode', () => {
  it('shows the live version when nobody is editing', () => {
    expect(computeMode(base, akib, ui)).toBe('view');
    expect(computeMode(base, sam, ui)).toBe('view');
  });

  it('edit vs locked depends on who holds the lock', () => {
    const r = { ...base, draft, lock: lock(akib.id) };
    expect(computeMode(r, akib, ui)).toBe('edit');
    expect(computeMode(r, admin, ui)).toBe('locked');
    expect(computeMode(r, akib, { ...ui, compare: true })).toBe('compare');
  });

  it('pending change: owner waits, a reviewer in scope reviews, others see live', () => {
    const r = { ...base, draft, change: pending };
    expect(computeMode(r, akib, ui)).toBe('pending-owner');
    expect(computeMode(r, nadia, ui)).toBe('review'); // reviewer, Asia ⊃ Manila
    expect(computeMode(r, tom, ui)).toBe('pending-other'); // reviewer, but Australia only
    expect(computeMode(r, sam, ui)).toBe('pending-other'); // viewer
  });

  it('two-step: says whether approving is final', () => {
    const r = { ...base, draft, change: { ...pending, steps: 2 as const } };
    expect(reviewRightsFor(r, nadia)).toMatchObject({ canApprove: true, final: false });
    const step2 = { ...r, change: { ...r.change, stage: 'approval' as const, reviewedBy: nadia.id } };
    expect(computeMode(step2, nadia, ui)).toBe('pending-other');
    expect(reviewRightsFor(step2, admin)).toMatchObject({ canApprove: true, final: true });
  });

  it('returned change goes back to the author for editing', () => {
    const r = { ...base, draft, lock: lock(akib.id), change: { ...pending, status: 'returned' as const } };
    expect(computeMode(r, akib, ui)).toBe('returned');
    expect(isEditable('returned')).toBe(true);
  });

  it('old version view wins over everything', () => {
    expect(computeMode({ ...base, change: pending }, akib, { compare: false, versionView: 3 })).toBe('version');
    expect(sourceFor('version')).toBe('version');
  });
});

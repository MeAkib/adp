import { auditLog } from '../db/schema';

import type { Db } from '../db/db.tokens';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface AuditRow {
  actorId: string | null;
  action: string;
  entityType: 'diagram' | 'user' | 'location' | 'delegation' | 'auth' | 'asset';
  entityId: string;
  locationId?: string | null;
  onBehalfOf?: string | null;
  details?: Record<string, unknown>;
}

/** Append one audit row. Call it inside the transaction of the change it records. */
export async function audit(tx: Tx | Db, row: AuditRow) {
  await tx.insert(auditLog).values({
    actorId: row.actorId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    locationId: row.locationId ?? null,
    onBehalfOf: row.onBehalfOf ?? null,
    details: row.details ?? {},
  });
}

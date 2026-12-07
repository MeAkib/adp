/**
 * Demo data for local development: `pnpm db:seed`.
 * WIPES every table, then loads the same demo users, locations, assets and diagrams
 * as the browser-only demo (from @adp/diagram-model). Refuses to run in production.
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import {
  DEMO_DIAGRAMS,
  DEMO_LOCATIONS,
  DEMO_PASSWORD,
  DEMO_USERS,
  SAMPLE_ASSETS,
  demoLocationByName,
  demoTime,
  linkTargets,
} from '@adp/diagram-model';

import { hashPassword } from '../auth/password';
import { loadEnv } from '../config/env';

import * as schema from './schema';

const {
  assets,
  changeRequests,
  diagramDrafts,
  diagramLinks,
  diagrams,
  diagramVersions,
  locations,
  userLocations,
  users,
} = schema;

export async function seed(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const db = drizzle({ client: pool, schema });
  try {
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`truncate audit_log, sessions, user_tokens, delegations, diagram_links, change_requests, diagram_drafts, diagram_versions, diagrams, assets, user_locations, users, locations restart identity cascade`,
      );

      // parents first (DEMO_LOCATIONS is in tree order)
      for (const l of DEMO_LOCATIONS) {
        await tx.insert(locations).values({ id: l.id, name: l.name, parentId: l.parentId, path: l.path });
      }
      const loc = (name: string) => {
        const l = demoLocationByName(name);
        if (!l) throw new Error(`Unknown demo location ${name}`);
        return l.id;
      };

      const passwordHash = await hashPassword(DEMO_PASSWORD);
      await tx
        .insert(users)
        .values(DEMO_USERS.map(({ id, name, email, role }) => ({ id, name, email, role, passwordHash })));
      await tx
        .insert(userLocations)
        .values(DEMO_USERS.flatMap((u) => u.locationIds.map((locationId) => ({ userId: u.id, locationId }))));

      await tx.insert(assets).values(
        SAMPLE_ASSETS.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          locationId: loc(a.location),
          dataClasses: a.dataClasses,
          attrs: a.attrs,
        })),
      );

      for (const d of DEMO_DIAGRAMS) {
        const live = d.versions.at(-1)?.version ?? 0;
        await tx.insert(diagrams).values({
          id: d.id,
          name: d.name,
          folder: d.folder,
          locationId: loc(d.location),
          ownerId: d.ownerId,
          liveVersion: live,
          lockedBy: d.lock?.userId ?? null,
          lockedAt: d.lock ? new Date(demoTime(d.lock.daysAgo, 9)) : null,
          lockSeenAt: d.lock ? new Date() : null,
        });
        const liveDoc = d.versions.at(-1)?.doc;
        if (liveDoc && linkTargets(liveDoc).length) {
          await tx
            .insert(diagramLinks)
            .values(linkTargets(liveDoc).map((to) => ({ fromDiagramId: d.id, toDiagramId: to, version: live })));
        }
        if (d.versions.length) {
          await tx.insert(diagramVersions).values(
            d.versions.map((v) => ({
              diagramId: d.id,
              version: v.version,
              doc: v.doc,
              approvedBy: v.approvedBy,
              approvedAt: new Date(demoTime(v.daysAgo)),
              note: v.note,
            })),
          );
        }
        if (d.draft) {
          await tx.insert(diagramDrafts).values({
            diagramId: d.id,
            doc: d.draft.doc,
            assetEdits: d.draft.assetEdits,
            baseVersion: live,
            authorId: d.draft.authorId,
            updatedAt: new Date(demoTime(d.draft.daysAgo, 15)),
          });
        }
        if (d.pending && d.draft) {
          await tx.insert(changeRequests).values({
            diagramId: d.id,
            status: 'pending',
            baseVersion: live,
            doc: d.draft.doc,
            assetEdits: d.draft.assetEdits,
            note: d.pending.note,
            submittedBy: d.pending.submittedBy,
            submittedAt: new Date(demoTime(d.pending.daysAgo, 16)),
          });
        }
      }
    });
  } finally {
    await pool.end();
  }
}

// CLI entry (tsx apps/api/src/db/seed.ts); not run when a test imports seed()
if (process.argv[1]?.replace(/\\/g, '/').endsWith('db/seed.ts')) {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed (wipes data) in production.');
  seed(env.DATABASE_URL)
    .then(() =>
      console.log(
        `Seeded ${DEMO_LOCATIONS.length} locations, ${DEMO_USERS.length} users, ${SAMPLE_ASSETS.length} assets, ${DEMO_DIAGRAMS.length} diagrams.\n` +
          `Sign in with any demo email (e.g. admin@example.com) and the password "${DEMO_PASSWORD}".`,
      ),
    )
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

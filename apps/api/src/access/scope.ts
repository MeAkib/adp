import { like, or, sql, type SQL } from 'drizzle-orm';

import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * SQL for "this location path is inside the user's scope": `path LIKE grant || '%'` for each grant.
 * Paths are ids and slashes only, so no LIKE wildcards can sneak in.
 * Every query that reads diagrams, assets, changes or audit rows MUST use this — services take
 * the user as a required argument so a query without scope does not compile.
 */
export function inScopeSql(scope: readonly string[], pathColumn: AnyPgColumn): SQL {
  if (!scope.length) return sql`false`;
  for (const g of scope) if (!/^[0-9a-f/-]+$/i.test(g)) throw new Error(`Bad scope path ${g}`);
  return or(...scope.map((g) => like(pathColumn, `${g}%`))) as SQL;
}

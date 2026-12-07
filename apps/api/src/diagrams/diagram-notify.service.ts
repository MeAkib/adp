import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import { appUrl, ENV, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { users } from '../db/schema';
import { MailService } from '../mail/mail.service';
import { branchChangedMail, changeDecisionMail, changeSubmittedMail } from '../mail/templates';

import type { UserRole } from '@adp/diagram-model';

/** Users with one of `roles` whose grants cover `path` (a grant on the location or any ancestor). */
const coversPath = (path: string) =>
  sql`exists (select 1 from user_locations ul join locations l on l.id = ul.location_id
      where ul.user_id = ${users.id} and l.deleted_at is null and ${path} like l.path || '%')`;

/** Same, but only grants below the root (branch staff, not head office). */
const branchCovers = (path: string) =>
  sql`exists (select 1 from user_locations ul join locations l on l.id = ul.location_id
      where ul.user_id = ${users.id} and l.deleted_at is null and l.parent_id is not null and ${path} like l.path || '%')`;

/**
 * Change notifications (BRD: email notifications). Recipients follow location scope:
 * a Dubai change never emails Dhaka reviewers. Called after the transaction commits.
 */
@Injectable()
export class DiagramNotifyService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly mail: MailService,
  ) {}

  link = (id: string) => `${appUrl(this.env)}/diagrams/${id}`;

  async emailsWhere(roles: UserRole[], path: string, exclude: (string | null | undefined)[], branchOnly = false) {
    const ex = exclude.filter((x): x is string => !!x);
    const rows = await this.db
      .select({ email: users.email })
      .from(users)
      .where(
        and(
          isNull(users.disabledAt),
          inArray(users.role, roles),
          branchOnly ? branchCovers(path) : coversPath(path),
          ...ex.map((id) => ne(users.id, id)),
        ),
      );
    return rows.map((r) => r.email);
  }

  async emailOf(id: string) {
    const [u] = await this.db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, id));
    return u;
  }

  /** New change, or a change that passed review and now needs final approval. */
  async needsReview(o: { id: string; path: string; label: string; diagram: string; authorId: string; authorName: string; note: string; stage: 'review' | 'approval'; reviewedBy?: string | null }) {
    const roles: UserRole[] = o.stage === 'review' ? ['reviewer', 'approver', 'admin'] : ['approver', 'admin'];
    const to = await this.emailsWhere(roles, o.path, [o.authorId, o.reviewedBy]);
    this.mail.sendLater(
      changeSubmittedMail(to, {
        label: o.label,
        diagram: o.diagram,
        author: o.authorName,
        note: o.note,
        link: this.link(o.id),
        step: o.stage === 'approval' ? 'final approval' : 'review',
      }),
    );
  }

  async decided(o: { id: string; authorId: string; label: string; diagram: string; byName: string; decision: 'approved' | 'returned' | 'reviewed'; comment?: string }) {
    const author = await this.emailOf(o.authorId);
    if (!author) return;
    this.mail.sendLater(
      changeDecisionMail(author.email, {
        label: o.label,
        diagram: o.diagram,
        by: o.byName,
        decision: o.decision,
        comment: o.comment,
        link: this.link(o.id),
      }),
    );
  }

  /** Head office (root scope) changed a branch diagram: tell the branch's own staff. */
  async branchChanged(o: { id: string; path: string; diagram: string; byName: string; version: number; exclude: string[] }) {
    const to = await this.emailsWhere(['editor', 'reviewer', 'approver', 'admin'], o.path, o.exclude, true);
    if (to.length) {
      this.mail.sendLater(branchChangedMail(to, { diagram: o.diagram, by: o.byName, version: o.version, link: this.link(o.id) }));
    }
  }
}

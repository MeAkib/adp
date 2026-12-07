import type { Mail } from './mail.service';

/*
 * Plain-text emails. Short, one action each, the link on its own line.
 * Kept in one file so wording can be reviewed (and translated later) in one place.
 */

const sign = '\n\n— Architecture Diagramming Platform';

export const inviteMail = (to: string, name: string, link: string, hours: number): Mail => ({
  to,
  subject: 'You have been invited to the Architecture Diagramming Platform',
  text:
    `Hello ${name},\n\nAn administrator created an account for you. Set your password here ` +
    `(the link works once and expires in ${hours} hours):\n\n${link}${sign}`,
});

export const resetMail = (to: string, name: string, link: string, minutes: number): Mail => ({
  to,
  subject: 'Reset your password',
  text:
    `Hello ${name},\n\nSomeone asked to reset your password. If it was you, use this link ` +
    `(it works once and expires in ${minutes} minutes):\n\n${link}\n\nIf it was not you, you can ignore this email.${sign}`,
});

export const changeSubmittedMail = (to: string[], o: { label: string; diagram: string; author: string; note: string; link: string; step?: string }): Mail => ({
  to,
  subject: `${o.label} needs ${o.step ?? 'review'}: ${o.diagram}`,
  text: `${o.author} submitted a change to "${o.diagram}".\n\nNote: ${o.note}\n\nOpen it:\n${o.link}${sign}`,
});

export const changeDecisionMail = (to: string, o: { label: string; diagram: string; by: string; decision: 'approved' | 'returned' | 'reviewed'; comment?: string; link: string }): Mail => ({
  to,
  subject: `${o.label} ${o.decision}: ${o.diagram}`,
  text:
    `${o.by} ${o.decision === 'reviewed' ? 'reviewed' : o.decision} your change to "${o.diagram}".` +
    (o.decision === 'reviewed' ? ' It now waits for final approval.' : '') +
    (o.comment ? `\n\nComment: ${o.comment}` : '') +
    `\n\nOpen it:\n${o.link}${sign}`,
});

export const branchChangedMail = (to: string[], o: { diagram: string; by: string; version: number; link: string }): Mail => ({
  to,
  subject: `Head office changed ${o.diagram} (version ${o.version})`,
  text: `${o.by} changed "${o.diagram}" in your location. Version ${o.version} is now live.\n\nOpen it:\n${o.link}${sign}`,
});

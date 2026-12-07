import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

import { ENV, mailConfigured, type Env } from '../config/env';

export interface Mail {
  to: string | string[];
  subject: string;
  text: string;
}

/**
 * Sends email through SMTP (Mailpit in development, the client's server in production).
 * No SMTP_HOST → the email is written to the log instead, so nothing blocks local work.
 * Sending never fails a request: a broken mail server is logged, the action still succeeds.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger('Mail');
  private transport?: Transporter;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (mailConfigured(env)) {
      this.transport = createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      });
    }
  }

  get configured() {
    return !!this.transport;
  }

  /** Returns true when the mail server accepted it. */
  async send(mail: Mail): Promise<boolean> {
    const to = [mail.to].flat().filter(Boolean);
    if (!to.length) return false;
    if (!this.transport) {
      this.log.log(`(no SMTP_HOST) To: ${to.join(', ')} | ${mail.subject}\n${mail.text}`);
      return false;
    }
    try {
      await this.transport.sendMail({ from: this.env.MAIL_FROM, to, subject: mail.subject, text: mail.text });
      return true;
    } catch (e) {
      this.log.error(`Could not send "${mail.subject}" to ${to.join(', ')}: ${(e as Error).message}`);
      return false;
    }
  }

  /** Fire and forget (after a transaction has committed). */
  sendLater(mail: Mail) {
    void this.send(mail);
  }
}

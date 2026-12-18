import "server-only";

import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env";

export type Mail = { to: string; subject: string; text: string };

const state = globalThis as typeof globalThis & { mailTransport?: Transporter | null };

// Without SMTP_HOST, as on a laptop, mail goes to the log instead.
function transport(): Transporter | null {
  if (state.mailTransport !== undefined) {
    return state.mailTransport;
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = env();
  state.mailTransport = SMTP_HOST
    ? nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_PORT === 465,
        auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD ?? "" } : undefined,
      })
    : null;
  return state.mailTransport;
}

export async function sendMail(mail: Mail): Promise<void> {
  const smtp = transport();
  if (!smtp) {
    console.warn(`mail to ${mail.to}: ${mail.subject}\n${mail.text}`);
    return;
  }
  await smtp.sendMail({ from: env().SMTP_FROM, ...mail });
}

/** The public origin for links in mail. */
export function appUrl(path: string): string {
  return new URL(path, env().AUTH_URL).toString();
}

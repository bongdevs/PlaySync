import { randomUUID } from 'node:crypto';
import { urls } from '../playwright.config';

export const password = 'E2eJourneyPassword1';

export function uniqueUser() {
  const id = `${Date.now()}${randomUUID().slice(0, 6)}`;
  return { id, email: `e2e-${id}@playsync.local`, displayName: `E2E ${id.slice(-6)}` };
}

type MailpitList = { messages: Array<{ ID: string; To?: Array<{ Address: string }> }> };

/** Polls Mailpit for a message to `email` and returns its first link to `path` with a token. */
export async function tokenLinkFor(email: string, path: string): Promise<string> {
  const pattern = new RegExp(`https?://\\S*${path}\\?token=[A-Za-z0-9_.%-]+`);
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const listing = (await fetch(`${urls.mailpit}/api/v1/messages`).then((response) =>
      response.json(),
    )) as MailpitList;
    const message = listing.messages.find((candidate) =>
      candidate.To?.some((recipient) => recipient.Address === email),
    );
    if (message) {
      const detail = (await fetch(`${urls.mailpit}/api/v1/message/${message.ID}`).then((response) =>
        response.json(),
      )) as { Text: string };
      const match = pattern.exec(detail.Text);
      if (match) return match[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`No email with ${path} arrived for ${email}.`);
}

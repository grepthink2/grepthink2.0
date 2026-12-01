// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EMAIL_GROUP, buildEmailCards, emailCardNames, emailPreviewProblems, readEmailIndex } from '../design-system/emails.mjs';
import { PREVIEW_CAP, PREVIEW_GROUPS } from '../design-system/previews.mjs';

const frontend = fileURLToPath(new URL('../../', import.meta.url));
const emails = join(frontend, 'design-system/emails');
const markFile = join(frontend, 'public/email/mark@2x.png');
const index = readEmailIndex(emails);
const cards = buildEmailCards(emails, { markFile });
const card = (name) => cards.find((item) => item.component === name);

describe('the Email cards', () => {
  it('are one per email the backend renders, and one for the parts', () => {
    expect(emailCardNames(index)).toEqual(cards.map((item) => item.component));
    expect(cards.map((item) => item.component)).toEqual([
      'EmailClassInviteNew',
      'EmailClassInviteMember',
      'EmailCustomInvite',
      'EmailDocumentFinalized',
      'EmailSchoolEmailCode',
      'EmailContactMessage',
      'EmailIssueReport',
      'EmailDeadlineReminder',
      'EmailMessageDigest',
      'EmailConfirmSignup',
      'EmailResetPassword',
      'EmailChangeEmail',
      'EmailParts',
    ]);
  });

  it('have no index without the renders', () => {
    expect(readEmailIndex(join(frontend, 'design-system/nowhere'))).toBeNull();
    expect(buildEmailCards(join(frontend, 'design-system/nowhere'), { markFile })).toEqual([]);
    expect(emailCardNames(null)).toEqual([]);
  });

  it('keep the Email group to themselves', () => {
    expect(PREVIEW_GROUPS).not.toContain(EMAIL_GROUP);
    for (const { html } of cards) expect(html.split('\n')[0]).toMatch(/^<!-- @dsCard group="Email" height=\d+ -->$/);
  });

  it('are static documents that fetch nothing', () => {
    for (const { component, html } of cards) {
      expect(Buffer.byteLength(html), component).toBeLessThan(PREVIEW_CAP);
      const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
      expect(markup).not.toMatch(/<(iframe|object|embed|link|img)\b/i);
      expect(html.match(/<script\b/g)).toHaveLength(1);
      // The email's own closing tags and comments cannot end the script that holds them.
      const script = /<script>\n([\s\S]*)\n<\/script>/.exec(html)[1];
      expect(script).not.toMatch(/<\/script|<!--/i);
      expect(html).toContain(':host([hidden]){display:none}');
    }
  });

  it('hold every case the index lists, as rendered', () => {
    const digest = index.emails.find((email) => email.name === 'message_digest');
    const data = JSON.parse(/var DATA = (\{.*\});\n/.exec(card('EmailMessageDigest').html.replaceAll('<\\/script', '</script').replaceAll('<\\!--', '<!--'))[1]);
    expect(data.items.map((item) => item.name)).toEqual(digest.cases.map((item) => item.name));
    expect(data.items[0].html).toBe(readFileSync(join(emails, digest.cases[0].html), 'utf8'));
    expect(data.items[0].text).toBe(readFileSync(join(emails, digest.cases[0].text), 'utf8'));
    expect(data.mark).toMatch(/^data:image\/png;base64,/);
  });

  it('mount the email in a shadow root, with its one heading and the mark inlined', async () => {
    for (const name of ['EmailClassInviteNew', 'EmailCustomInvite', 'EmailParts']) {
      expect(await emailPreviewProblems(card(name).html), name).toEqual([]);
    }
  });

  it('say when a preview mounts nothing', async () => {
    const broken = card('EmailParts').html.replace('draw();\n}', '}');
    expect(await emailPreviewProblems(broken)).toEqual(['the email is not mounted in a shadow root']);
  });

  it('write a guide in the email shape', () => {
    const guide = card('EmailDeadlineReminder').guide;
    expect(guide.split('\n')[0]).toMatch(/^Deadline reminder: an email\. /);
    for (const heading of ["## When it's sent", '## Copy', '## Data', '## Cases']) expect(guide).toContain(heading);
    expect(guide).toContain('| tonight | TSR 3 closes tonight |');
    expect(guide).toContain('category "deadline reminders"');
    expect(card('EmailSchoolEmailCode').guide).toContain('It is transactional: nothing turns it off.');
    expect(card('EmailParts').guide).toContain('_parts.html');
  });

  it('refuse a card name that is not an email name', () => {
    expect(() => buildEmailCards(join(frontend, 'scripts/__tests__/fixtures/emails-bad-name'), { markFile })).toThrow(/is not an email card name/);
  });
});

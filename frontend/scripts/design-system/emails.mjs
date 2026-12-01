/**
 * The Design System's Email cards, from the renders the backend commits to design-system/emails/
 * (`python -m app.emails.previews --write`, in backend/): one card per email and one for the parts.
 *
 * An email card is not a bundle export. It is a folder `components/<Card>/` with a guide and a
 * preview, which the page lists after the bundle header's names. The preview is one static
 * document: its script holds each sample case's rendered HTML and text as strings and mounts the
 * selected one in a shadow root, so the email's own `<style>` block styles the email and nothing
 * else. Nothing is fetched: the mark is inlined as a data URI.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREVIEW_CAP, inlineScript } from './previews.mjs';

export const EMAIL_GROUP = 'Email';
const CARD_NAME = /^Email[A-Z][A-Za-z0-9]*$/;
const CARD_HEIGHT = 820;

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {string} emailsDir design-system/emails
 * @returns {object | null} index.json, or null when the folder holds none
 */
export function readEmailIndex(emailsDir) {
  const file = join(emailsDir, 'index.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

/** The card names an index lists: each email's, then the parts card's. */
export function emailCardNames(index) {
  return index ? [...index.emails.map((email) => email.card), index.parts.card] : [];
}

// What the preview's script does with the data. Plain ES5-style DOM code: it runs as written.
function previewRuntime() {
  var root = document.getElementById('ds-preview');
  var state = { item: 0, width: DATA.column, look: 'light', images: 'on', font: 'arial', view: 'email' };
  var MEDIA = /@media\s*\(([^)]*)\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // The email's media queries ask about the reader's screen and colour scheme. The card answers
  // for them: a rule set is kept, without its query, when the chosen width or look meets it.
  function styleFor(css) {
    return css.replace(MEDIA, function (_all, query, rules) {
      if (query.indexOf('prefers-color-scheme') !== -1) return state.look === 'dark' ? rules : '';
      var max = /max-width:\s*(\d+)px/.exec(query);
      return max && state.width <= Number(max[1]) ? rules : '';
    });
  }

  function mount(host, html) {
    var shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    var page = new DOMParser().parseFromString(html, 'text/html');
    var css = '';
    Array.prototype.forEach.call(page.querySelectorAll('style'), function (style) {
      css += style.textContent;
      style.remove();
    });
    Array.prototype.forEach.call(page.querySelectorAll('img'), function (image) {
      if (state.images === 'off') image.replaceWith(page.createTextNode(image.getAttribute('alt') || ''));
      else image.setAttribute('src', DATA.mark);
    });
    Array.prototype.forEach.call(page.querySelectorAll('a'), function (link) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noreferrer');
    });
    var extra = ':host{display:block}:host([hidden]){display:none}';
    if (state.font === 'arial') extra += '*:not(.f){font-family:Arial,Helvetica,sans-serif!important}';
    var style = document.createElement('style');
    style.textContent = styleFor(css) + extra;
    var body = document.createElement('div');
    body.setAttribute('style', page.body.getAttribute('style') || '');
    body.className = 'pg';
    while (page.body.firstChild) body.appendChild(page.body.firstChild);
    shadow.replaceChildren(style, body);
  }

  function control(label, key, options) {
    var wrap = el('label', 'em-control');
    wrap.appendChild(el('span', 'em-label', label));
    var select = el('select', 'em-select');
    options.forEach(function (option) {
      var node = el('option', '', option[1]);
      node.value = String(option[0]);
      select.appendChild(node);
    });
    select.value = String(state[key]);
    select.addEventListener('change', function () {
      state[key] = typeof state[key] === 'number' ? Number(select.value) : select.value;
      draw();
    });
    wrap.appendChild(select);
    return wrap;
  }

  var bar = el('div', 'em-bar');
  if (DATA.items.length > 1) {
    bar.appendChild(control('Case', 'item', DATA.items.map(function (item, i) { return [i, item.name]; })));
  }
  bar.appendChild(control('Width', 'width', [[DATA.column, DATA.column + ' (desktop)'], [375, '375 (phone)']]));
  bar.appendChild(control('Look', 'look', [['light', 'Light'], ['dark', 'Apple Mail dark'], ['inverted', 'Gmail dark (simulated)']]));
  bar.appendChild(control('Images', 'images', [['on', 'On'], ['off', 'Blocked']]));
  bar.appendChild(control('Font', 'font', [['arial', 'Arial (most readers)'], ['sent', 'Poppins installed']]));
  if (DATA.items[0].text) bar.appendChild(control('Show', 'view', [['email', 'Email'], ['text', 'Plain text']]));
  var inbox = el('div', 'em-inbox');
  var frame = el('div', 'em-frame');
  var host = el('div', 'em-host');
  var plain = el('pre', 'em-plain');
  frame.appendChild(host);
  frame.appendChild(plain);
  root.appendChild(bar);
  root.appendChild(inbox);
  root.appendChild(frame);

  function draw() {
    var item = DATA.items[state.item];
    inbox.replaceChildren(el('span', 'em-from', 'GrepThink'), el('span', 'em-subject', item.subject), el('span', 'em-preheader', item.preheader));
    frame.style.maxWidth = state.width + 48 + 'px';
    var text = state.view === 'text';
    host.hidden = text;
    plain.hidden = !text;
    host.className = 'em-host' + (state.look === 'inverted' ? ' em-inverted' : '');
    if (text) plain.textContent = item.text;
    else mount(host, item.html);
  }
  draw();
}

const PREVIEW_STYLE = [
  'body { margin: 0; padding: 16px; background: var(--gt-surface-muted); font-family: var(--gt-font-sans); font-size: var(--gt-text-body); line-height: 1.5; color: var(--gt-text-primary); }',
  '.em-bar { display: flex; flex-wrap: wrap; gap: 12px; margin: 0 0 16px; }',
  '.em-control { display: flex; flex-direction: column; gap: 4px; }',
  '.em-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--gt-text-tertiary); }',
  '.em-select { height: 32px; padding: 0 8px; border: 1px solid var(--gt-border-control); border-radius: var(--gt-radius-sm); background: var(--gt-surface); font: inherit; color: var(--gt-text-primary); }',
  '.em-inbox { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; margin: 0 0 16px; padding: 8px 12px; border: 1px solid var(--gt-border-subtle); border-radius: var(--gt-radius-sm); background: var(--gt-surface); }',
  '.em-from, .em-subject { font-weight: 600; }',
  '.em-preheader { color: var(--gt-text-tertiary); }',
  '.em-frame { margin: 0 auto; border: 1px solid var(--gt-border-subtle); border-radius: var(--gt-radius-sm); overflow: hidden; background: var(--gt-surface); }',
  // An approximation of a client that darkens the page itself: colours inverted, hues and the image kept.
  '.em-inverted { filter: invert(1) hue-rotate(180deg); }',
  '.em-plain { margin: 0; padding: 24px; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--gt-font-mono); font-size: 13px; line-height: 1.5; }',
];

function previewHtml({ title, data }) {
  const script = `var DATA = ${JSON.stringify(data)};\n(${previewRuntime.toString()})();`;
  return [
    `<!-- @dsCard group="${EMAIL_GROUP}" height=${CARD_HEIGHT} -->`,
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    '<style>',
    ...PREVIEW_STYLE,
    '</style>',
    '</head>',
    '<body>',
    '<div id="ds-preview"></div>',
    `<script>\n${inlineScript(script)}\n</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

const KINDS = {
  outbox: 'Queued in the email outbox, which sends it and retries it.',
  direct: 'Sent at once, while the reader waits.',
  supabase: 'Sent by Supabase Auth from a template generated here (`supabase/email-templates/`).',
};

function emailGuide(email) {
  const keys = (list) => (list.length ? list.map((key) => `\`${key}\``).join(', ') : 'none');
  return [
    `${email.title}: an email. ${email.when}`,
    '',
    "## When it's sent",
    '',
    `${email.when} ${KINDS[email.kind]}`,
    email.category
      ? `It belongs to the category "${email.category}", so its footer carries a link that turns the category off.`
      : 'It is transactional: nothing turns it off.',
    '',
    '## Copy',
    '',
    '| Case | Subject | Preheader |',
    '| --- | --- | --- |',
    ...email.cases.map((item) => `| ${item.name} | ${item.subject.replace(/\|/g, '\\|')} | ${item.preheader.replace(/\|/g, '\\|')} |`),
    '',
    `The words are in \`backend/app/emails/templates/${email.name}.txt\` (subject, preheader, plain text) and \`${email.name}.html\`.`,
    '',
    '## Data',
    '',
    `Required: ${keys(email.required)}. Optional: ${keys(email.optional)}. An optional value the email goes without.`,
    '',
    '## Cases',
    '',
    `The preview shows ${email.cases.length === 1 ? 'one case' : `${email.cases.length} cases`} from \`backend/app/emails/samples.json\`: ${email.cases.map((item) => item.name).join(', ')}. Switch the width, the look, images and the font to see how it holds up, and the plain-text version every email is sent with.`,
    '',
  ].join('\n');
}

const PARTS_GUIDE = [
  'Email parts: the pieces every GrepThink email is built from, in the email layout.',
  '',
  "## When it's sent",
  '',
  'Never: this card is the reference for the parts. Each email card shows them in use.',
  '',
  '## Copy',
  '',
  'The parts are macros in `backend/app/emails/templates/_parts.html`: `h1`, `para`, `secondary`, `fine`, `link`, `button`, `secondary_button`, `code`, `access_code`, `facts`, `item_row`, `note` and `divider`. The layout (`_layout.html`) adds the mark and the name above them and the footer below.',
  '',
  '## Data',
  '',
  'Every colour, size and space is a design token written as its literal value (`backend/app/emails/tokens.py`): an email cannot read a CSS variable. A test compares each literal with the token.',
  '',
  '## Cases',
  '',
  'One sheet with every part. Switch the look to see the dark rules Apple Mail applies.',
  '',
].join('\n');

/**
 * @param {string} emailsDir design-system/emails
 * @param {{ markFile: string; column?: number }} options the mark PNG the emails show
 * @returns {{ component: string; html: string; guide: string }[]} one entry per card, none without an index
 */
export function buildEmailCards(emailsDir, { markFile, column = 560 }) {
  const index = readEmailIndex(emailsDir);
  if (!index) return [];
  const mark = `data:image/png;base64,${readFileSync(markFile).toString('base64')}`;
  const read = (path) => readFileSync(join(emailsDir, path), 'utf8');
  const cards = index.emails.map((email) => ({
    component: email.card,
    guide: emailGuide(email),
    html: previewHtml({
      title: email.title,
      data: {
        column,
        mark,
        items: email.cases.map((item) => ({ name: item.name, subject: item.subject, preheader: item.preheader, html: read(item.html), text: read(item.text) })),
      },
    }),
  }));
  cards.push({
    component: index.parts.card,
    guide: PARTS_GUIDE,
    html: previewHtml({
      title: index.parts.title,
      data: { column, mark, items: [{ name: 'default', subject: 'Email parts', preheader: 'The parts every GrepThink email is built from.', html: read(index.parts.html), text: '' }] },
    }),
  });
  for (const card of cards) {
    if (!CARD_NAME.test(card.component)) throw new Error(`${card.component} is not an email card name (Email, then PascalCase)`);
    if (Buffer.byteLength(card.html) > PREVIEW_CAP) throw new Error(`components/${card.component}/preview.html is over 256 KB`);
  }
  return cards;
}

/**
 * What keeps an email card's preview from being published, beyond the document rules every preview
 * meets: its script must mount an email, with its heading, in a shadow root.
 * @param {string} html preview.html
 * @returns {Promise<string[]>}
 */
export async function emailPreviewProblems(html) {
  const { JSDOM, VirtualConsole } = await import('jsdom');
  const problems = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => problems.push(`threw: ${error.cause?.message ?? error.message}`));
  const dom = new JSDOM(html, { runScripts: 'outside-only', virtualConsole, url: 'https://preview.invalid/' });
  const { window } = dom;
  try {
    window.eval(window.document.querySelector('script')?.textContent ?? '');
    const shadow = window.document.querySelector('#ds-preview .em-host')?.shadowRoot;
    if (!shadow) problems.push('the email is not mounted in a shadow root');
    else {
      if (shadow.querySelectorAll('h1').length !== 1) problems.push('the mounted email does not have one <h1>');
      for (const image of shadow.querySelectorAll('img')) {
        if (!image.getAttribute('src')?.startsWith('data:image/png;base64,')) problems.push('the mounted email fetches an image');
      }
    }
  } catch (error) {
    problems.push(`threw: ${error.message}`);
  } finally {
    window.close();
  }
  return problems;
}

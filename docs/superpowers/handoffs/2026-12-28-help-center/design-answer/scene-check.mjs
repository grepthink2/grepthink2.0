/**
 * Are the scenes still true? Each scene names the file it is a picture of (`from`) and the words in it that file must
 * still hold (`says`). This reads both and reports the words that are gone.
 *
 *   node scene-check.mjs <path to frontend/src>
 *
 * It reads scenes/index.jsx as text, so it needs no build. Words that a scene takes from sample-data.json are looked up.
 * In the app, port it as a Vitest test over the scene modules themselves (SCENES.md, "Keeping them true").
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = process.argv[2];
if (!app) { console.error('usage: node scene-check.mjs <path to frontend/src>'); process.exit(2); }

const data = JSON.parse(fs.readFileSync(path.join(here, 'sample-data.json'), 'utf8'));
const source = fs.readFileSync(path.join(here, 'scenes/index.jsx'), 'utf8');
const dataOf = (id) => data.scenes[id].data || {};
const flat = (s) => s.replace(/&amp;/g, '&').replace(/&apos;|&#39;/g, "'").replace(/\s+/g, ' ');

let gone = 0; let count = 0;
for (const [, id, from, says] of source.matchAll(/^ {2}'([\w-]+)': \{\n\s+from: '([^']+)', says: (\[.*\]),$/gm)) {
  count += 1;
  const words = new Function('dataOf', `return ${says}`)(dataOf);
  const file = path.join(app, from);
  if (!fs.existsSync(file)) { console.log(`${id}: ${from} is not there`); gone += 1; continue; }
  const text = flat(fs.readFileSync(file, 'utf8'));
  words.filter((w) => !text.includes(flat(w))).forEach((w) => { console.log(`${id}: "${w}" is no longer in ${from}`); gone += 1; });
}
const all = Object.keys(data.scenes).length;
if (count !== all) { console.log(`${all - count} scenes have no readable from and says`); gone += 1; }
console.log(gone ? `${gone} to look at` : `${count} scenes, every word still in the app`);
process.exit(gone ? 1 : 0);

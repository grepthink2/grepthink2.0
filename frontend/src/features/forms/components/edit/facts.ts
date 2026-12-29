import { plural } from '../../model/words';

/** What the switch "Show to students" and the notes come to, in a sentence. `read` is how many questions have a note. */
export function studentsLine({ on, published, read }: { on: boolean; published: boolean; read: number }): string {
  if (!on) return read ? `Off for the whole form. Your ${plural(read, 'note')} ${read === 1 ? 'is' : 'are'} kept.` : 'Off for the whole form.';
  if (!read) return '“How you’ll be reviewed” is empty until you write a note for the team on a question.';
  return `${published ? 'They' : 'Once you publish, they'} read ${plural(read, 'question')} on “How you’ll be reviewed”: ${read === 1 ? 'the one' : 'those'} with a note for the team.`;
}

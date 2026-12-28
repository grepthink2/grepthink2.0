import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Bold, Code, Italic, Link, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { IconButton } from '@/components/IconButton/IconButton';
import { Input } from '@/components/Input/Input';
import { hasInlineMark } from '@/components/Markdown/inlineMarks';
import MarkdownText from '@/components/Markdown/MarkdownText';
import { Popover } from '@/components/Popover/Popover';
import { Textarea } from '@/components/Textarea/Textarea';
import { isHttpLink } from '@/lib/links';
import './MarkdownField.scss';

export interface MarkdownFieldProps {
  /** The field's visible label; it names the marks' group too. */
  label: string;
  /** The Markdown, as typed. */
  value: string;
  onChange: (value: string) => void;
  helperText?: string;
  /** Replaces the help line and marks the field invalid. */
  error?: string;
  placeholder?: string;
  /** The starting height; the box grows with its text. @default 2 */
  rows?: number;
  /** Soft limit: the counter shows past 80% of it, and past it the field is flagged, never truncated. @default 2000 */
  maxLength?: number;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/** What the link popover says to an address it refuses. */
export const LINK_ERROR = 'Links start with http:// or https://';

type MarkName = 'bold' | 'italics' | 'code' | 'link';

const WRAPS: { mark: Exclude<MarkName, 'link'>; name: string; key: string; wrap: string; Icon: LucideIcon }[] = [
  { mark: 'bold', name: 'Bold', key: 'b', wrap: '**', Icon: Bold },
  { mark: 'italics', name: 'Italics', key: 'i', wrap: '*', Icon: Italic },
  { mark: 'code', name: 'Code', key: 'e', wrap: '`', Icon: Code },
];

/** A text and what is selected in it. */
interface Edit {
  text: string;
  from: number;
  to: number;
}

/** The characters around some words: `text.slice(a0, a1)` before them and `text.slice(b0, b1)` after. */
interface Wrapper {
  /** The character it is made of; '[' for a link. */
  char: string;
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

const MARK_CHARS = '*_`';
/** The end of a link after its words, its address with at most one level of brackets. */
const LINK_END = /^\]\((?:[^()\s]|\([^()\s]*\))*\)/;
const WHOLE_LINK = /^\[(?:\\.|[^\\[\]])+(\]\((?:[^()\s]|\([^()\s]*\))*\))$/;

/** How many of `char` stand in a row from `at`, going by `step`. */
function runLength(text: string, at: number, step: 1 | -1, char: string): number {
  let n = 0;
  while (text[at + n * step] === char) n += 1;
  return n;
}

/** The wrapper right around the selection. */
function around({ text, from, to }: Edit): Wrapper | null {
  const char = text[from - 1];
  if (char && MARK_CHARS.includes(char) && text[to] === char) {
    const n = Math.min(runLength(text, from - 1, -1, char), runLength(text, to, 1, char));
    return { char, a0: from - n, a1: from, b0: to, b1: to + n };
  }
  const end = char === '[' ? LINK_END.exec(text.slice(to)) : null;
  return end && { char: '[', a0: from - 1, a1: from, b0: to, b1: to + end[0].length };
}

/** The wrapper at the two ends of the selection, inside it. */
function within({ text, from, to }: Edit): Wrapper | null {
  const words = text.slice(from, to);
  const char = words[0];
  if (char && MARK_CHARS.includes(char)) {
    const n = Math.min(runLength(text, from, 1, char), runLength(text, to - 1, -1, char));
    // "**a** and **b**" starts and ends with the mark, and is two of them.
    if (n === 0 || words.length <= 2 * n || words.slice(n, -n).includes(char.repeat(n))) return null;
    return { char, a0: from, a1: from + n, b0: to - n, b1: to };
  }
  const link = WHOLE_LINK.exec(words);
  return link && { char: '[', a0: from, a1: from + 1, b0: to - link[1].length, b1: to };
}

/** Every wrapper of the selection: outwards from it, then inwards. */
function wrappers({ text, from, to }: Edit): Wrapper[] {
  const found: Wrapper[] = [];
  for (let w = around({ text, from, to }); w; w = around({ text, from: w.a0, to: w.b1 })) found.push(w);
  for (let w = within({ text, from, to }); w; w = within({ text, from: w.a1, to: w.b0 })) found.push(w);
  return found;
}

/** How many characters of the wrapper, on each side, are the mark: 0 when it does not carry it. */
function carried({ char, a0, a1 }: Wrapper, mark: MarkName): number {
  const n = a1 - a0;
  if (mark === 'link') return char === '[' ? 1 : 0;
  if (mark === 'code') return char === '`' ? n : 0;
  if (char !== '*' && char !== '_') return 0;
  // Three are both: one for italics and two for bold.
  return mark === 'bold' ? (n >= 2 ? 2 : 0) : n % 2;
}

/** The text without the mark the selection carries, or null when it carries none. The same words stay selected. */
function withoutMark(edit: Edit, mark: MarkName): Edit | null {
  const wrapper = wrappers(edit).find((w) => carried(w, mark) > 0);
  if (!wrapper) return null;
  const n = carried(wrapper, mark);
  const { a1, b0, b1 } = wrapper;
  // The characters next to the words go; what is left of the run still wraps them. A link's end goes whole.
  const a0 = a1 - n;
  const end = mark === 'link' ? b1 : b0 + n;
  const moved = (at: number) => at - Math.max(0, Math.min(at, a1) - a0) - Math.max(0, Math.min(at, end) - b0);
  return {
    text: edit.text.slice(0, a0) + edit.text.slice(a1, b0) + edit.text.slice(end),
    from: moved(edit.from),
    to: moved(edit.to),
  };
}

/** The selection without the spaces at its ends, which a mark cannot close on. */
function trimmed({ text, from, to }: Edit): Edit {
  const words = text.slice(from, to);
  const start = from + (words.length - words.trimStart().length);
  return words.trim() ? { text, from: start, to: start + words.trim().length } : { text, from, to: from };
}

/** The text with the selection between `before` and `after`. The same words stay selected. */
function wrapped(edit: Edit, before: string, after: string): Edit {
  const { text, from, to } = edit;
  // Inside inline code a mark would only be characters: it goes around the code.
  const code = wrappers(edit).find((w) => w.char === '`' && w.a1 <= from);
  const start = code ? code.a0 : from;
  const end = code ? code.b1 : to;
  return {
    text: text.slice(0, start) + before + text.slice(start, end) + after + text.slice(end),
    from: from + before.length,
    to: to + before.length,
  };
}

/** The address with the characters that would end it, or the link, percent-encoded. */
const encoded = (address: string) =>
  address.replace(/[()\\<>`]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The words with their square brackets escaped, so that the link's own are the only ones. */
const bracketsEscaped = (words: string) => words.replace(/\\.|[[\]]/g, (found) => (found.length > 1 ? found : `\\${found}`));

/** "⌘" on Apple devices, "Ctrl " elsewhere: what comes before a shortcut's letter. */
const modifier = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl ';

/** A press on a mark leaves the focus, and the selection, in the text. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

/**
 * A Textarea for a short text with four marks (bold, italics, code, links): each has a button and a shortcut that
 * wrap the selection, or take the mark off words that carry it. The text stays Markdown as typed. Once there is a
 * mark to read, the result shows under the field as its reader will see it (`MarkdownText marks="inline"`).
 */
export default function MarkdownField({
  label, value, onChange, helperText, error, placeholder, rows = 2, maxLength = 2000, textareaRef,
}: MarkdownFieldProps): ReactNode {
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(textareaRef, () => box.current as HTMLTextAreaElement, []);
  const readsId = useId();
  const [linkOpen, setLinkOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [refused, setRefused] = useState(false);
  const mod = modifier();

  // The selection goes in with the new text, before the next key can land in the wrong place.
  const next = useRef<Edit | null>(null);
  useLayoutEffect(() => {
    const edit = next.current;
    next.current = null;
    if (!edit || edit.text !== value || !box.current) return;
    box.current.focus({ preventScroll: true });
    box.current.setSelectionRange(edit.from, edit.to);
  }, [value]);

  const put = (edit: Edit) => {
    next.current = edit;
    onChange(edit.text);
  };
  /** The selection as it is now; the textarea keeps it while the focus is elsewhere. */
  const selection = (): Edit | null =>
    box.current && trimmed({ text: value, from: box.current.selectionStart, to: box.current.selectionEnd });

  const toggle = (mark: MarkName, wrap: string) => {
    const now = selection();
    if (now) put(withoutMark(now, mark) ?? wrapped(now, wrap, wrap));
  };

  const pressLink = () => {
    const now = selection();
    if (!now) return;
    const without = withoutMark(now, 'link');
    if (without) {
      put(without);
      return;
    }
    setAddress('');
    setRefused(false);
    setLinkOpen(true);
  };
  const closeLink = () => {
    setLinkOpen(false);
    box.current?.focus({ preventScroll: true });
  };
  const addLink = () => {
    const url = address.trim();
    if (!isHttpLink(url)) {
      setRefused(true);
      return;
    }
    const now = selection();
    if (!now) return;
    const words = bracketsEscaped(now.text.slice(now.from, now.to) || 'link');
    const text = now.text.slice(0, now.from) + words + now.text.slice(now.to);
    put(wrapped({ text, from: now.from, to: now.from + words.length }, '[', `](${encoded(url)})`));
    setLinkOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const key = e.key.toLowerCase();
    const wrap = WRAPS.find((w) => w.key === key);
    if (!wrap && key !== 'k') return;
    e.preventDefault();
    if (wrap) toggle(wrap.mark, wrap.wrap);
    else pressLink();
  };

  return (
    <div className="gt-markdown-field">
      <div className="gt-markdown-field__marks" role="group" aria-label={`Marks for ${label}`}>
        {WRAPS.map(({ mark, name, key, wrap, Icon }) => (
          <IconButton
            key={mark}
            size="sm"
            ariaLabel={name}
            tooltip={`${name} ${mod}${key.toUpperCase()}`}
            onMouseDown={keepFocus}
            onClick={() => toggle(mark, wrap)}
          >
            <Icon size={14} aria-hidden="true" />
          </IconButton>
        ))}
        <Popover
          open={linkOpen}
          onClose={closeLink}
          align="end"
          role="dialog"
          aria-label="Add a link"
          anchor={(
            <IconButton
              size="sm"
              ariaLabel="Link"
              tooltip={`Link ${mod}K`}
              aria-haspopup="dialog"
              aria-expanded={linkOpen}
              onMouseDown={keepFocus}
              onClick={linkOpen ? closeLink : pressLink}
            >
              <Link size={14} aria-hidden="true" />
            </IconButton>
          )}
        >
          <div className="gt-markdown-field__link">
            <Input
              label="Address"
              autoFocus
              placeholder="https://"
              value={address}
              error={refused ? LINK_ERROR : undefined}
              onChange={(e) => {
                setAddress(e.target.value);
                setRefused(false);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                addLink();
              }}
            />
            <Button size="sm" onClick={addLink}>Add link</Button>
          </div>
        </Popover>
      </div>
      <Textarea
        ref={box}
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        helperText={helperText}
        error={error}
        placeholder={placeholder}
        rows={rows}
        autoGrow
        maxLength={maxLength}
        showCount={value.length > maxLength * 0.8}
      />
      <Fold open={hasInlineMark(value)}>
        <div className="gt-markdown-field__reads" role="group" aria-labelledby={readsId}>
          <span className="gt-markdown-field__reads-label" id={readsId}>Reads as</span>
          <MarkdownText marks="inline">{value}</MarkdownText>
        </div>
      </Fold>
    </div>
  );
}

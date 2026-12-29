import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Bold, Code, Italic, Link, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { IconButton } from '@/components/IconButton/IconButton';
import { Input } from '@/components/Input/Input';
import MarkdownText from '@/components/Markdown/MarkdownText';
import { hasInlineMark } from '@/components/Markdown/readInline';
import { Popover } from '@/components/Popover/Popover';
import { Textarea } from '@/components/Textarea/Textarea';
import { isHttpLink } from '@/lib/links';
import { addLink, toggleMark, withoutLink, type Edit, type MarkName } from './editMarks';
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

const MARKS: { mark: MarkName; name: string; key: string; Icon: LucideIcon }[] = [
  { mark: 'bold', name: 'Bold', key: 'b', Icon: Bold },
  { mark: 'italics', name: 'Italics', key: 'i', Icon: Italic },
  { mark: 'code', name: 'Code', key: 'e', Icon: Code },
];

const onApple = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Types `edit` over what changed, as the person would, so that the browser's undo takes it back. False where the
 * browser cannot (jsdom).
 */
function typeOver(box: HTMLTextAreaElement, { text }: Edit): boolean {
  if (typeof document.execCommand !== 'function') return false;
  const was = box.value;
  let start = 0;
  while (start < was.length && start < text.length && was[start] === text[start]) start += 1;
  let same = 0;
  while (same < was.length - start && same < text.length - start && was[was.length - 1 - same] === text[text.length - 1 - same]) same += 1;
  box.setSelectionRange(start, was.length - same);
  const typed = text.slice(start, text.length - same);
  return typed ? document.execCommand('insertText', false, typed) : document.execCommand('delete');
}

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
  const apple = onApple();
  const mod = apple ? '⌘' : 'Ctrl ';
  const shortcut = (key: string) => `${apple ? 'Meta' : 'Control'}+${key}`;

  // The selection goes in with the new text, before the next key can land in the wrong place.
  const next = useRef<Edit | null>(null);
  useLayoutEffect(() => {
    const edit = next.current;
    next.current = null;
    if (!edit || edit.text !== value || !box.current) return;
    box.current.focus({ preventScroll: true });
    box.current.setSelectionRange(edit.from, edit.to);
  }, [value]);

  /** The text with its line ends as the textarea has them, and the selection, which it keeps without the focus. */
  const current = (): Edit | null => box.current && {
    text: value.replace(/\r\n?/g, '\n'), from: box.current.selectionStart, to: box.current.selectionEnd,
  };
  const put = (edit: Edit) => {
    const el = box.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (edit.text === el.value) {
      el.setSelectionRange(edit.from, edit.to);
      return;
    }
    next.current = edit;
    if (!typeOver(el, edit)) onChange(edit.text);
  };

  const toggle = (mark: MarkName) => {
    const now = current();
    if (now) put(toggleMark(now, mark));
  };
  const pressLink = () => {
    const now = current();
    const without = now && withoutLink(now);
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
  const confirmLink = () => {
    const url = address.trim();
    if (!isHttpLink(url)) {
      setRefused(true);
      return;
    }
    setLinkOpen(false);
    const now = current();
    if (now) put(addLink(now, url));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // On a Mac, Ctrl with these letters moves the caret and cuts the line.
    if (!(e.metaKey || (e.ctrlKey && !apple)) || e.altKey || e.shiftKey) return;
    const key = e.key.toLowerCase();
    const pressed = MARKS.find((m) => m.key === key);
    if (!pressed && key !== 'k') return;
    e.preventDefault();
    if (pressed) toggle(pressed.mark);
    else pressLink();
  };

  return (
    <div className="gt-markdown-field">
      <div className="gt-markdown-field__marks" role="group" aria-label={`Marks for ${label}`}>
        {MARKS.map(({ mark, name, key, Icon }) => (
          <IconButton
            key={mark}
            size="sm"
            ariaLabel={name}
            tooltip={`${name} ${mod}${key.toUpperCase()}`}
            aria-keyshortcuts={shortcut(key.toUpperCase())}
            onMouseDown={keepFocus}
            onClick={() => toggle(mark)}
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
              aria-keyshortcuts={shortcut('K')}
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
                confirmLink();
              }}
            />
            <Button size="sm" onClick={confirmLink}>Add link</Button>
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

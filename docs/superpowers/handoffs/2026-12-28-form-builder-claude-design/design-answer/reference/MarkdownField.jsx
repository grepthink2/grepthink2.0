import React from 'react';
import { Button, Fold, Icon, IconButton, Input, MarkdownText, Popover, Textarea } from '@gt/kit';
import { LINK_ERROR, data, fourMarks } from './model.js';

const MARKS = [
  { id: 'bold', icon: 'Bold', name: 'Bold', key: 'b', wrap: '**' },
  { id: 'italics', icon: 'Italic', name: 'Italics', key: 'i', wrap: '*' },
  { id: 'code', icon: 'Code', name: 'Code', key: 'e', wrap: '`' },
];
const mod = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl ';
const hasMark = (md) => /\*|_|`|\[|\n/.test(md);

/**
 * MarkdownField (proposed kit component): a Textarea with four buttons that wrap the selection, and under it, once
 * there is a mark to read, the result as its reader will see it. The text stays Markdown as typed.
 */
export function MarkdownField({ label, helperText, value, onChange, error, placeholder, rows = 2, linkOpen = false, linkDraft = '', textRef }) {
  const own = React.useRef(null);
  const [link, setLink] = React.useState(linkOpen ? { from: 0, to: 0, text: '' } : null);
  const [address, setAddress] = React.useState(linkDraft);
  const [linkError, setLinkError] = React.useState(linkDraft ? LINK_ERROR : undefined);
  const box = () => own.current;
  const max = data.limits.markdown_max;

  // The selection is set with the new text, before the next key can land in the wrong place.
  const next = React.useRef(null);
  React.useLayoutEffect(() => { if (next.current) { const [from, to] = next.current; next.current = null; box()?.focus(); box()?.setSelectionRange(from, to); } });
  const put = (text, from, to) => { next.current = [from, to]; onChange(text); };
  const mark = (wrap) => {
    const { selectionStart: a, selectionEnd: b } = box();
    const n = wrap.length;
    // Pressed again on the same words, it takes the mark off.
    if (value.slice(a - n, a) === wrap && value.slice(b, b + n) === wrap) put(value.slice(0, a - n) + value.slice(a, b) + value.slice(b + n), a - n, b - n);
    else put(value.slice(0, a) + wrap + value.slice(a, b) + wrap + value.slice(b), a + n, b + n);
  };
  const askLink = () => { const { selectionStart: from, selectionEnd: to } = box(); setAddress(''); setLinkError(undefined); setLink({ from, to, text: value.slice(from, to) }); };
  const addLink = () => {
    if (!/^https?:\/\/\S+$/i.test(address.trim())) { setLinkError(LINK_ERROR); return; }
    const words = link.text || 'link';
    const from = link.from + 1;
    put(`${value.slice(0, link.from)}[${words}](${address.trim()})${value.slice(link.to)}`, from, from + words.length);
    setLink(null);
  };
  const keys = (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const m = MARKS.find((x) => x.key === e.key.toLowerCase());
    if (m) { e.preventDefault(); mark(m.wrap); }
    if (e.key.toLowerCase() === 'k') { e.preventDefault(); askLink(); }
  };
  return (
    <div className="gt-markdown-field">
      <div className="gt-markdown-field__marks" role="group" aria-label={`Marks for ${label}`}>
        {MARKS.map((m) => <IconButton key={m.id} size="sm" ariaLabel={m.name} tooltip={`${m.name} ${mod}${m.key.toUpperCase()}`} onMouseDown={(e) => e.preventDefault()} onClick={() => mark(m.wrap)}><Icon name={m.icon} size={14} aria-hidden="true" /></IconButton>)}
        <Popover open={!!link} onClose={() => setLink(null)} align="end" size="sm" role="dialog" aria-label="Add a link"
          anchor={<IconButton size="sm" ariaLabel="Link" tooltip={`Link ${mod}K`} aria-expanded={!!link} onMouseDown={(e) => e.preventDefault()} onClick={() => (link ? setLink(null) : askLink())}><Icon name="Link" size={14} aria-hidden="true" /></IconButton>}>
          <div className="gt-markdown-field__link">
            <Input label="Address" value={address} autoFocus={!linkOpen} placeholder="https://" error={linkError} onChange={(e) => { setAddress(e.target.value); setLinkError(undefined); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }} />
            <Button size="sm" onClick={addLink}>Add link</Button>
          </div>
        </Popover>
      </div>
      <Textarea
        ref={(el) => { own.current = el; if (textRef) textRef.current = el; }} label={label} rows={rows} value={value} placeholder={placeholder}
        helperText={helperText} error={error} maxLength={max} showCount={value.length > max * 0.8} onChange={(e) => onChange(e.target.value)} onKeyDown={keys}
      />
      <Fold open={hasMark(value) && !!value.trim()}>
        <div className="gt-markdown-field__reads"><span className="gt-fb-label">Reads as</span><MarkdownText>{fourMarks(value)}</MarkdownText></div>
      </Fold>
    </div>
  );
}

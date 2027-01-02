import React, { useState, useEffect, useId, useRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import {
  X, Link, Hash,
  Bold, Italic, Underline, Strikethrough, List, ListOrdered,
} from 'lucide-react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { Modal } from '@/components/Modal/Modal';
import { Popover } from '@/components/Popover/Popover';
import { fullLink } from '@/lib/links';
import { useLeavingItem, useLeavingItems, type LeavingItem } from './useLeavingItems';
import './InviteModal.scss';

export interface InvitePayload {
  emails: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml: string;
}

interface Draft {
  recipients: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string;
}

interface InviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSend: (payload: InvitePayload) => void;
  initialEmails: string[];
  className: string;
  courseCode: string;
  isSending: boolean;
  errorMessage?: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/*
 * A contract with the backend: the body's HTML carries the sign-up link and the access code as
 * `<span data-token="SIGNUP_LINK|ACCESS_CODE" data-value="…">` (bodyToHtml and insertToken write
 * them), and backend/app/emails/sanitize.py matches those names and that markup to put the
 * "Create your account" button in the email. Rename a token or change the span only together
 * with sanitize.py; InviteModal.test.tsx pins the markup.
 */
const TOKEN_SIGNUP = 'SIGNUP_LINK';
const TOKEN_CODE = 'ACCESS_CODE';
const LINK_REFUSED = 'Enter a full link, like https://docs.example.edu/syllabus';

/** A draft stays in this browser's localStorage, per class, until it is sent or discarded. */
const draftKey = (courseCode: string) => `invite_draft_${courseCode}`;

function saveDraft(courseCode: string, draft: Draft) {
  try { localStorage.setItem(draftKey(courseCode), JSON.stringify(draft)); } catch { /* storage unavailable: drafts are best-effort */ }
}

function loadDraft(courseCode: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(courseCode));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch { return null; }
}

function clearDraft(courseCode: string) {
  try { localStorage.removeItem(draftKey(courseCode)); } catch { /* storage unavailable: drafts are best-effort */ }
}

function defaultSubject(cls: string) {
  return `Join ${cls} on GrepThink`;
}

function defaultBody(cls: string, courseCode: string) {
  const url = `${window.location.origin}/studentsignup`;
  return `Your instructor has invited you to join ${cls} on GrepThink.\n\n1. Create your student account: ${url}\n2. After signing up, join the class with access code: ${courseCode}`;
}

function signupUrl() {
  return `${window.location.origin}/studentsignup`;
}

function bodyToHtml(text: string, url: string, code: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const tokenSpan = (type: string, value: string) =>
    `<span contenteditable="false" data-token="${type}" data-value="${esc(value)}" class="invite-modal__token">${esc(value)}</span>`;

  let html = esc(text);
  html = html.replace(new RegExp(reEsc(esc(url)), 'g'), tokenSpan(TOKEN_SIGNUP, url));
  html = html.replace(new RegExp(reEsc(esc(code)), 'g'), tokenSpan(TOKEN_CODE, code));
  html = html.replace(/\n/g, '<br>');
  return html;
}

/** A link's address as the plain text shows it; none for one the email drops (sanitize.py's SAFE_SCHEMES). */
function shownAddress(link: HTMLElement): string {
  const href = (link.getAttribute('href') ?? '').trim();
  return /^(https?:\/\/|mailto:)/i.test(href) ? href.replace(/^mailto:/i, '') : '';
}

function domToPlainText(div: HTMLDivElement): string {
  let out = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
    } else if (node instanceof HTMLElement) {
      if (node.dataset.token) {
        out += node.dataset.value ?? node.textContent ?? '';
        return;
      }
      const tag = node.tagName.toUpperCase();
      if (tag === 'BR') { out += '\n'; return; }
      if (['P', 'DIV', 'H1', 'H2', 'H3'].includes(tag) && out.length > 0 && !out.endsWith('\n')) {
        out += '\n';
      }
      if (tag === 'LI') {
        if (out.length > 0 && !out.endsWith('\n')) out += '\n';
        const parentTag = node.parentElement?.tagName.toUpperCase();
        if (parentTag === 'OL') {
          const idx = Array.from(node.parentElement!.children).indexOf(node) + 1;
          out += `${idx}. `;
        } else {
          out += '• ';
        }
      }
      const start = out.length;
      node.childNodes.forEach(walk);
      if (tag === 'A') {
        const text = out.slice(start).trim();
        const address = shownAddress(node);
        if (text && address && text !== address) out += ` (${address})`;
      }
      if (['P', 'DIV', 'LI', 'H1', 'H2', 'H3'].includes(tag) && !out.endsWith('\n')) {
        out += '\n';
      }
    }
  };
  div.childNodes.forEach(walk);
  return out;
}

/** An address, which a click takes off. It fades in and out where it is, and the others then take their places at once. */
function Chip({ row, onRemove, onGone }: { row: LeavingItem<string>; onRemove: () => void; onGone: () => void }) {
  const { ref, leaving } = useLeavingItem<HTMLButtonElement>(row, onGone);
  return (
    <button
      ref={ref}
      type="button"
      className={`invite-modal__chip${leaving ? ' invite-modal__chip--leaving' : ''}`}
      onClick={onRemove}
      aria-label={`Remove ${row.item}`}
    >
      {row.item}
      <X size={11} className="invite-modal__chip-x" />
    </button>
  );
}

const sameEmail = (email: string) => email;

// ── Reusable email chip input section ────────────────────────────────────────
interface EmailInputSectionProps {
  emails: string[];
  onChange: (emails: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  /** Changes when the whole list is replaced (the window opens, a draft is restored): its chips are then there at once. */
  resetKey: string;
  inputRef?: React.Ref<HTMLInputElement>;
}

const EmailInputSection: React.FC<EmailInputSectionProps> = ({
  emails, onChange, placeholder, emptyText, resetKey, inputRef,
}) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const { rows, drop } = useLeavingItems(emails, sameEmail, resetKey);

  const add = () => {
    const e = input.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) { setError('Enter a valid email address'); return; }
    if (emails.includes(e)) { setError('Already in the list'); return; }
    onChange([...emails, e]);
    setInput('');
    setError('');
  };

  const remove = (email: string) => onChange(emails.filter((e) => e !== email));

  return (
    <>
      <div className="invite-modal__chips">
        {rows.length === 0 ? (
          <span className="invite-modal__no-recipients">{emptyText ?? 'No addresses added'}</span>
        ) : (
          rows.map((row) => (
            <Chip key={row.key} row={row} onRemove={() => remove(row.item)} onGone={() => drop(row.key)} />
          ))
        )}
      </div>
      <div>
        <div className="invite-modal__add-row">
          <input
            ref={inputRef}
            type="email"
            className={`invite-modal__add-input${error ? ' invite-modal__add-input--error' : ''}`}
            placeholder={placeholder ?? 'Add email address'}
            value={input}
            onChange={(e) => { setInput(e.target.value); if (error) setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          />
          <button type="button" className="invite-modal__add-btn" onClick={add}>Add</button>
        </div>
        <Fold open={error !== ''}><p className="invite-modal__input-error">{error}</p></Fold>
      </div>
    </>
  );
};

// ── Toolbar button ────────────────────────────────────────────────────────────
interface ToolbarButtonProps {
  active: boolean;
  onDown: () => void;
  title: string;
  children: React.ReactNode;
}

/** Acts on mousedown (and prevents default) so the editor keeps its selection. */
const ToolbarButton: React.FC<ToolbarButtonProps> = ({ active, onDown, title, children }) => (
  <button
    type="button"
    className={`invite-modal__toolbar-btn${active ? ' invite-modal__toolbar-btn--active' : ''}`}
    onMouseDown={(e) => { e.preventDefault(); onDown(); }}
    title={title}
  >
    {children}
  </button>
);

// ── Body editor ───────────────────────────────────────────────────────────────
interface BodyEditorProps {
  htmlContent: string;
  resetSignal: number;
  onChange: (plainText: string) => void;
  onHtmlChange: (html: string) => void;
  url: string;
  courseCode: string;
}

const BodyEditor: React.FC<BodyEditorProps> = ({ htmlContent, resetSignal, onChange, onHtmlChange, url, courseCode }) => {
  const divRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const editingLinkRef = useRef<HTMLAnchorElement | null>(null);
  const linkTextInputRef = useRef<HTMLInputElement>(null);
  const linkUrlInputRef = useRef<HTMLInputElement>(null);
  const linkTitleId = useId();
  const linkErrorId = useId();
  const [missingSignup, setMissingSignup] = useState(false);
  const [missingCode, setMissingCode] = useState(false);
  const [editorHeight, setEditorHeight] = useState(160);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkRefused, setLinkRefused] = useState(false);
  const [isEditingLink, setIsEditingLink] = useState(false);
  const [activeFormats, setActiveFormats] = useState<Set<string>>(new Set());
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const refreshPresence = useCallback(() => {
    if (!divRef.current) return;
    setMissingSignup(!divRef.current.querySelector(`[data-token="${TOKEN_SIGNUP}"]`));
    setMissingCode(!divRef.current.querySelector(`[data-token="${TOKEN_CODE}"]`));
  }, []);

  // While typing, htmlContent follows the editor; it is written back into the editor only when
  // the caller asks for a reset, so the reset effect reads the latest value from a ref.
  const htmlContentRef = useRef(htmlContent);
  useEffect(() => {
    htmlContentRef.current = htmlContent;
  }, [htmlContent]);

  useEffect(() => {
    if (!divRef.current) return;
    setShowLinkPanel(false);
    savedRangeRef.current = null; // it pointed into the message this one replaces
    divRef.current.innerHTML = htmlContentRef.current;
    refreshPresence();
  }, [resetSignal, refreshPresence]);

  useEffect(() => {
    if (showLinkPanel) linkTextInputRef.current?.focus();
  }, [showLinkPanel]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && divRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const getAnchorFromNode = (node: Node | null): HTMLAnchorElement | null => {
    let n: Node | null = node;
    while (n && n !== divRef.current) {
      if (n instanceof HTMLAnchorElement) return n;
      n = n.parentNode;
    }
    return null;
  };

  /** Where a link or a token goes when nobody has clicked into the message: after its last word and a
   * space. */
  const endOfMessage = (editor: HTMLDivElement): Range => {
    if (/\S$/.test(domToPlainText(editor))) editor.append(' ');
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    return range;
  };

  /** The panel keeps its words while it leaves; opening it sets them. */
  const closeLinkPanel = () => {
    setShowLinkPanel(false);
    editingLinkRef.current = null;
    divRef.current?.focus();
    // The browser puts the cursor at the start of an editor nobody has clicked into. Put it at the
    // end, where the next link then goes.
    if (divRef.current && !savedRangeRef.current) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(endOfMessage(divRef.current));
    }
  };

  const openLinkPanel = () => {
    saveSelection();
    const range = savedRangeRef.current;
    const anchor = range ? getAnchorFromNode(range.startContainer) : null;

    if (anchor) {
      editingLinkRef.current = anchor;
      setIsEditingLink(true);
      setLinkText(anchor.textContent ?? '');
      setLinkUrl(anchor.getAttribute('href') ?? '');
    } else {
      editingLinkRef.current = null;
      setIsEditingLink(false);
      setLinkText(range && !range.collapsed ? range.toString() : '');
      setLinkUrl('https://');
    }
    setLinkRefused(false);
    setShowLinkPanel(true);
  };

  const toggleLinkPanel = () => {
    if (showLinkPanel) { closeLinkPanel(); } else { openLinkPanel(); }
  };

  // The document-level ⌘K listener is registered once and calls the toggleLinkPanel of the latest
  // render through a ref, so it always sees the current showLinkPanel.
  const toggleLinkPanelRef = useRef(toggleLinkPanel);
  useEffect(() => {
    toggleLinkPanelRef.current = toggleLinkPanel;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleLinkPanelRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshActiveFormats = () => {
    const formats = new Set<string>();
    try {
      if (document.queryCommandState('bold')) formats.add('bold');
      if (document.queryCommandState('italic')) formats.add('italic');
      if (document.queryCommandState('underline')) formats.add('underline');
      if (document.queryCommandState('strikeThrough')) formats.add('strikeThrough');
      if (document.queryCommandState('insertUnorderedList')) formats.add('insertUnorderedList');
      if (document.queryCommandState('insertOrderedList')) formats.add('insertOrderedList');
    } catch { /* execCommand unavailable in some contexts */ }
    setActiveFormats(formats);
  };

  const handleInput = () => {
    if (!divRef.current) return;
    onChange(domToPlainText(divRef.current));
    onHtmlChange(divRef.current.innerHTML);
    refreshPresence();
  };

  const execFormat = (command: string, value?: string) => {
    divRef.current?.focus();
    document.execCommand(command, false, value);
    if (divRef.current) {
      onChange(domToPlainText(divRef.current));
      onHtmlChange(divRef.current.innerHTML);
    }
    refreshPresence();
    refreshActiveFormats();
  };

  /** Puts a link or a token at the cursor, over whatever is selected, and the cursor after it. */
  const insertAtCursor = (content: Node) => {
    if (!divRef.current) return;
    const range = savedRangeRef.current ?? endOfMessage(divRef.current);
    range.deleteContents();
    range.insertNode(content);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    handleInput();
  };

  const insertToken = (type: typeof TOKEN_SIGNUP | typeof TOKEN_CODE) => {
    const value = type === TOKEN_SIGNUP ? url : courseCode;
    const span = document.createElement('span');
    span.contentEditable = 'false';
    span.dataset.token = type;
    span.dataset.value = value;
    span.className = 'invite-modal__token';
    span.textContent = value;

    const token = document.createDocumentFragment();
    token.append(span, ' '); // the other token, or the next word, must not run into it

    saveSelection();
    insertAtCursor(token);
    // Only now: the browser puts the cursor at the start of an editor nobody has clicked into.
    divRef.current?.focus();
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    dragRef.current = { startY: e.clientY, startHeight: editorHeight };

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const delta = ev.clientY - dragRef.current.startY;
      setEditorHeight(Math.max(80, Math.min(600, dragRef.current.startHeight + delta)));
    };

    const onMouseUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const applyLink = () => {
    const text = linkText.trim();
    if (!text) return;
    const href = fullLink(linkUrl);
    if (href === null) {
      setLinkRefused(true);
      linkUrlInputRef.current?.focus();
      return;
    }

    if (editingLinkRef.current) {
      editingLinkRef.current.href = href;
      editingLinkRef.current.textContent = text;
      handleInput();
    } else {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      insertAtCursor(a);
    }

    closeLinkPanel();
  };

  const removeLink = () => {
    if (editingLinkRef.current) {
      const textNode = document.createTextNode(editingLinkRef.current.textContent ?? '');
      editingLinkRef.current.replaceWith(textNode);
      handleInput();
    }
    closeLinkPanel();
  };

  const handleEditorMouseUp = () => { saveSelection(); refreshActiveFormats(); };
  const handleEditorKeyUp = () => { saveSelection(); refreshActiveFormats(); };

  const handleEditorKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      // Save selection before the document-level listener fires toggleLinkPanel
      saveSelection();
    }
  };

  const handleEditorClick = (e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (anchor && divRef.current?.contains(anchor)) {
      e.preventDefault();
      editingLinkRef.current = anchor;
      setIsEditingLink(true);
      setLinkText(anchor.textContent ?? '');
      setLinkUrl(anchor.getAttribute('href') ?? '');
      setLinkRefused(false);
      setShowLinkPanel(true);
    }
  };

  return (
    <div className="invite-modal__body-editor">
      {/* ── Toolbar ── */}
      <div className="invite-modal__toolbar">
        <ToolbarButton active={activeFormats.has('bold')} onDown={() => execFormat('bold')} title="Bold"><Bold size={14} strokeWidth={2} /></ToolbarButton>
        <ToolbarButton active={activeFormats.has('italic')} onDown={() => execFormat('italic')} title="Italic"><Italic size={14} strokeWidth={2} /></ToolbarButton>
        <ToolbarButton active={activeFormats.has('underline')} onDown={() => execFormat('underline')} title="Underline"><Underline size={14} strokeWidth={2} /></ToolbarButton>
        <ToolbarButton active={activeFormats.has('strikeThrough')} onDown={() => execFormat('strikeThrough')} title="Strikethrough"><Strikethrough size={14} strokeWidth={2} /></ToolbarButton>
        <div className="invite-modal__toolbar-sep" />
        <ToolbarButton active={activeFormats.has('insertUnorderedList')} onDown={() => execFormat('insertUnorderedList')} title="Bullet list"><List size={14} strokeWidth={2} /></ToolbarButton>
        <ToolbarButton active={activeFormats.has('insertOrderedList')} onDown={() => execFormat('insertOrderedList')} title="Numbered list"><ListOrdered size={14} strokeWidth={2} /></ToolbarButton>
        <div className="invite-modal__toolbar-sep" />
        {/* It takes Esc before the window does, and never traps focus: the selection it was opened on is kept. */}
        <Popover
          open={showLinkPanel}
          onClose={closeLinkPanel}
          align="end"
          size="sm"
          role="dialog"
          aria-labelledby={linkTitleId}
          anchor={(
            <ToolbarButton active={showLinkPanel} onDown={() => { saveSelection(); toggleLinkPanel(); }} title="Insert link (⌘K)"><Link size={14} strokeWidth={2} /></ToolbarButton>
          )}
        >
          <div className="invite-modal__link-panel">
            <div className="invite-modal__link-panel-header">
              <span className="invite-modal__link-panel-title" id={linkTitleId}>
                {isEditingLink ? 'Edit link' : 'Add link'}
              </span>
              <button type="button" className="invite-modal__link-cancel" onClick={closeLinkPanel} aria-label="Close">
                <X size={12} />
              </button>
            </div>
            <div className="invite-modal__link-fields">
              <label className="invite-modal__link-field">
                <span className="invite-modal__link-field-label">Text</span>
                <input
                  ref={linkTextInputRef}
                  type="text"
                  className="invite-modal__link-input"
                  placeholder="Link text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }}
                />
              </label>
              {/* One box, so that the error folds with no gap of its own. */}
              <div>
                <label className="invite-modal__link-field">
                  <span className="invite-modal__link-field-label">URL</span>
                  <input
                    ref={linkUrlInputRef}
                    type="url"
                    aria-invalid={linkRefused || undefined}
                    aria-describedby={linkRefused ? linkErrorId : undefined}
                    className="invite-modal__link-input"
                    placeholder="https://..."
                    value={linkUrl}
                    onChange={(e) => { setLinkUrl(e.target.value); setLinkRefused(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }}
                  />
                </label>
                <Fold open={linkRefused}>
                  <p id={linkErrorId} role="alert" className="invite-modal__input-error">{LINK_REFUSED}</p>
                </Fold>
              </div>
            </div>
            <div className="invite-modal__link-actions">
              {isEditingLink && (
                <button type="button" className="invite-modal__link-remove" onClick={removeLink}>
                  Remove
                </button>
              )}
              <button type="button" className="invite-modal__link-apply" onClick={applyLink}>Apply</button>
            </div>
          </div>
        </Popover>
      </div>

      {/* ── Scrollable editor with resize handle ── */}
      <div className="invite-modal__editor-wrap" style={{ height: editorHeight }}>
        <div
          ref={divRef}
          contentEditable
          suppressContentEditableWarning
          className="invite-modal__field-textarea"
          onInput={handleInput}
          onKeyUp={handleEditorKeyUp}
          onMouseUp={handleEditorMouseUp}
          onKeyDown={handleEditorKeyDown}
          onClick={handleEditorClick}
        />

        <div className="invite-modal__resize-handle" onMouseDown={handleResizeMouseDown} title="Drag to resize" />
      </div>

      {/* ── Missing token warnings ── */}
      <Fold open={missingSignup || missingCode}>
        <div className="invite-modal__token-row">
          <span className="invite-modal__token-row-label">Re-insert:</span>
          {missingSignup && (
            <button type="button" className="invite-modal__token-insert" onClick={() => insertToken(TOKEN_SIGNUP)}>
              <Link size={11} /> Signup link
            </button>
          )}
          {missingCode && (
            <button type="button" className="invite-modal__token-insert" onClick={() => insertToken(TOKEN_CODE)}>
              <Hash size={11} /> Access code
            </button>
          )}
        </div>
      </Fold>
    </div>
  );
};

// ── Main modal ────────────────────────────────────────────────────────────────
const InviteModal: React.FC<InviteModalProps> = ({
  isOpen,
  onClose,
  onSend,
  initialEmails,
  className,
  courseCode,
  isSending,
  errorMessage,
}) => {
  const [recipients, setRecipients] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [bodyResetSignal, setBodyResetSignal] = useState(0);
  const [hasDraft, setHasDraft] = useState(false);

  const ccInput = useRef<HTMLInputElement>(null);
  const bccInput = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  const applyContent = (
    r: string[], c: string[], b: string[], s: string, bd: string,
    bdHtml?: string,
  ) => {
    setRecipients(r);
    setCc(c);
    setBcc(b);
    setSubject(s);
    setBody(bd);
    setBodyHtml(bdHtml ?? bodyToHtml(bd, signupUrl(), courseCode));
    setBodyResetSignal((n) => n + 1);
  };

  // Set as it opens, while rendering, so its first frame has the new message. Nothing is cleared as it closes: it goes
  // on showing what it held until it has left.
  const [wasOpen, setWasOpen] = useState(false);
  // Each opening has fields of its own, one that opens again as the last one leaves too.
  const [opening, setOpening] = useState(0);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setOpening((n) => n + 1);
      setShowCc(false);
      setShowBcc(false);
      applyContent(
        initialEmails, [], [],
        defaultSubject(className),
        defaultBody(className, courseCode),
      );
      setHasDraft(loadDraft(courseCode) !== null);
    }
  }

  const handleClose = () => {
    const isDefault =
      subject === defaultSubject(className) && body === defaultBody(className, courseCode) &&
      recipients.length === initialEmails.length &&
      recipients.every((e, i) => e === initialEmails[i]) &&
      cc.length === 0 && bcc.length === 0;

    if (!isDefault) saveDraft(courseCode, { recipients, cc, bcc, subject, body, bodyHtml });
    onClose();
  };

  /** Opens or closes the CC or BCC field. An opened one takes focus at once, before it has its height. */
  const toggleField = (open: boolean, setOpen: (open: boolean) => void, field: React.RefObject<HTMLInputElement | null>) => {
    flushSync(() => setOpen(!open));
    if (!open) field.current?.focus({ preventScroll: true });
  };

  const restoreDraft = () => {
    const draft = loadDraft(courseCode);
    if (!draft) return;
    applyContent(
      draft.recipients,
      draft.cc ?? [],
      draft.bcc ?? [],
      draft.subject,
      draft.body,
      draft.bodyHtml,
    );
    if ((draft.cc ?? []).length > 0) setShowCc(true);
    if ((draft.bcc ?? []).length > 0) setShowBcc(true);
    setHasDraft(false);
  };

  const discardDraft = () => {
    clearDraft(courseCode);
    setHasDraft(false);
  };

  const handleSend = () => {
    clearDraft(courseCode);
    setHasDraft(false);
    onSend({ emails: recipients, cc, bcc, subject, body, bodyHtml });
  };

  const totalRecipients = recipients.length + cc.length + bcc.length;

  return (
    <Modal
      // The × is the first button in the sheet. It takes focus on opening, so that a phone's keyboard stays down.
      ref={(sheet) => { closeButton.current = sheet?.querySelector('button') ?? null; }}
      initialFocusRef={closeButton}
      open={isOpen}
      onClose={handleClose}
      // Only this window shows that a send failed, so it stays until the answer.
      closeDisabled={isSending}
      title="Send Invitation Emails"
      className="invite-modal"
      footer={(
        <>
          <Button variant="outline" onClick={handleClose} disabled={isSending}>Cancel</Button>
          <Button
            onClick={handleSend}
            disabled={recipients.length === 0 || !subject.trim()}
            loading={isSending}
            loadingLabel="Sending…"
          >
            {`Send ${recipients.length} invitation${recipients.length !== 1 ? 's' : ''}`}
          </Button>
        </>
      )}
    >
      <Alert
        open={hasDraft}
        tone="info"
        className="invite-modal__draft"
        actions={(
          <>
            <Button variant="outline" size="sm" onClick={restoreDraft}>Restore draft</Button>
            <Button variant="ghost" size="sm" onClick={discardDraft}>Discard draft</Button>
          </>
        )}
      >
        You have a saved draft for this class.
      </Alert>

      <div key={opening} className="invite-modal__sections">
        {/* Recipients section */}
        <section>
          <div className="invite-modal__section">
            <div className="invite-modal__section-header">
              <h3 className="invite-modal__section-title">
                Recipients
                <span className="invite-modal__count">{totalRecipients}</span>
              </h3>
              <div className="invite-modal__cc-bcc-toggle">
                <button
                  type="button"
                  className={`invite-modal__cc-btn${showCc ? ' invite-modal__cc-btn--active' : ''}`}
                  aria-expanded={showCc}
                  onClick={() => toggleField(showCc, setShowCc, ccInput)}
                >
                  CC
                </button>
                <button
                  type="button"
                  className={`invite-modal__cc-btn${showBcc ? ' invite-modal__cc-btn--active' : ''}`}
                  aria-expanded={showBcc}
                  onClick={() => toggleField(showBcc, setShowBcc, bccInput)}
                >
                  BCC
                </button>
              </div>
            </div>

            {/* TO */}
            <p className="invite-modal__field-label">To</p>
            <EmailInputSection
              emails={recipients}
              onChange={setRecipients}
              placeholder="Add recipient email"
              emptyText="No recipients added"
              resetKey={String(bodyResetSignal)}
            />
          </div>

          {/* CC */}
          <Fold open={showCc}>
            <div className="invite-modal__sub-field">
              <p className="invite-modal__field-label">CC</p>
              <EmailInputSection
                emails={cc}
                onChange={setCc}
                placeholder="Add CC email"
                emptyText="No CC addresses"
                resetKey={String(bodyResetSignal)}
                inputRef={ccInput}
              />
            </div>
          </Fold>

          {/* BCC */}
          <Fold open={showBcc}>
            <div className="invite-modal__sub-field">
              <p className="invite-modal__field-label">BCC</p>
              <EmailInputSection
                emails={bcc}
                onChange={setBcc}
                placeholder="Add BCC email"
                emptyText="No BCC addresses"
                resetKey={String(bodyResetSignal)}
                inputRef={bccInput}
              />
            </div>
          </Fold>
        </section>

        {/* Email content section */}
        <section className="invite-modal__section">
          <h3 className="invite-modal__section-title">Email Content</h3>

          <label className="invite-modal__field-label" htmlFor="invite-subject">Subject</label>
          <input
            id="invite-subject"
            type="text"
            className="invite-modal__field-input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />

          <label className="invite-modal__field-label" htmlFor="invite-body">Body</label>
          <BodyEditor
            htmlContent={bodyHtml}
            resetSignal={bodyResetSignal}
            onChange={setBody}
            onHtmlChange={setBodyHtml}
            url={signupUrl()}
            courseCode={courseCode}
          />
        </section>
      </div>

      <Alert open={!!errorMessage} tone="error" className="invite-modal__error">{errorMessage}</Alert>
    </Modal>
  );
};

export default InviteModal;

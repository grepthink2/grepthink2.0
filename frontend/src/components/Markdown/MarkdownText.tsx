import { createContext, useContext } from 'react';
import type { ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { inlineMarks } from './inlineMarks';
import { onlyHttpLinks } from './readInline';
import './MarkdownText.scss';

interface Props {
  children: string;
  className?: string;
  /** 'compact' (default) is the dense look of scrum cards and comments; 'document' is a full page body (the project description). */
  variant?: 'compact' | 'document';
  /**
   * 'inline' renders bold, italics, inline code, links and paragraphs only: everything else shows as typed. A
   * bare address is not a link, and a link goes to an http(s) address. @default 'all'
   */
  marks?: 'all' | 'inline';
}

// True inside a rendered link (the `a` override provides it), where an image must not add a second <a>.
const InsideLinkContext = createContext(false);

// Never load media: an image becomes a link to it, or just its alt text when its URL was unsafe.
// Inside a link it is text (its alt, else its URL), so that link stays one anchor.
function MarkdownImage({ src, alt }: ComponentProps<'img'>) {
  const insideLink = useContext(InsideLinkContext);
  const url = typeof src === 'string' ? src : '';
  if (insideLink) return <>{alt || url}</>;
  return url ? (
    <a className="gt-md__link" href={url} target="_blank" rel="noreferrer">{alt || url}</a>
  ) : (
    <>{alt}</>
  );
}

const COMPONENTS: Components = {
  // react-markdown empties an unsafe URL (javascript: and the like): keep the text, drop the link.
  // The other props pass through, so footnote links keep their id and data/aria attributes. An
  // in-page link (a footnote's #…) stays in the tab, and so does a mail link (GFM links a bare
  // email as mailto:), which a new tab would leave blank.
  a: ({ node, href, className, children, ...rest }) => {
    if (!href) return <>{children}</>;
    const linkClass = className ? `gt-md__link ${className}` : 'gt-md__link';
    const content = <InsideLinkContext.Provider value={true}>{children}</InsideLinkContext.Provider>;
    if (href.startsWith('#') || href.startsWith('mailto:')) {
      return <a {...rest} className={linkClass} href={href}>{content}</a>;
    }
    return <a {...rest} className={linkClass} href={href} target="_blank" rel="noreferrer">{content}</a>;
  },
  img: MarkdownImage,
  code: ({ children }) => <code className="gt-md__code">{children}</code>,
  // GFM task-list items show their state; a click must not change it.
  input: ({ checked }) => (
    <input type="checkbox" className="gt-md__checkbox" checked={Boolean(checked)} disabled readOnly />
  ),
};

// What `marks="inline"` may render. The text is escaped first; this stands behind the escaping.
const INLINE_ELEMENTS = ['p', 'strong', 'em', 'code', 'a'];

/**
 * Shared markdown renderer for user-authored bodies (story/task descriptions,
 * comments). Styling comes from the `.gt-md` layer in MarkdownText.scss.
 *
 * An unsafe URL (javascript: and the like) loses its link and keeps its text.
 * No media ever loads: an image renders as a link to it. Raw HTML shows as
 * text: with `skipHtml` off and no rehype-raw, react-markdown renders it as
 * the literal characters typed.
 */
export default function MarkdownText({ children, className = '', variant = 'compact', marks = 'all' }: Props) {
  const root = variant === 'document' ? 'gt-md gt-md--document' : 'gt-md';
  return (
    <div className={`${root} ${className}`.trim()}>
      {marks === 'inline' ? (
        <ReactMarkdown
          remarkPlugins={[onlyHttpLinks(children)]}
          allowedElements={INLINE_ELEMENTS}
          unwrapDisallowed
          components={COMPONENTS}
        >
          {inlineMarks(children)}
        </ReactMarkdown>
      ) : (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
          {children}
        </ReactMarkdown>
      )}
    </div>
  );
}

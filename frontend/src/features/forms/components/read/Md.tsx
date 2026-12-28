import MarkdownText from '@components/Markdown/MarkdownText';
import { fourMarks } from '../../model/marks';
import './read.scss';

/** Guidelines, a note, an introduction or a Text as its reader sees it. Nothing when it is blank. */
export function Md({ children, className = '' }: { children?: string; className?: string }) {
  if (!children?.trim()) return null;
  return (
    <div className={`fb-md ${className}`.trim()}>
      <MarkdownText>{fourMarks(children)}</MarkdownText>
    </div>
  );
}

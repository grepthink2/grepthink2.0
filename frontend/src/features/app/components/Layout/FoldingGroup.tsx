import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Fold } from '@/components/Fold/Fold';
import { settled } from '@/components/hooks/motion';
import type { SidebarGroup } from '../../config/sidebar';

interface FoldingGroupProps {
  group: SidebarGroup;
  open: boolean;
  /** It holds the current page, which its title shows while it is closed. */
  current: boolean;
  onToggle: () => void;
  /** Its pages, as list items. */
  children: ReactNode;
}

/** A title in the sidebar that opens and closes the pages under it. Closed, its pages are not in the page. */
export function FoldingGroup({ group, open, current, onToggle, children }: FoldingGroupProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const wasOpen = useRef(open);
  const lit = current && !open;
  const Icon = group.icon;

  // Opened near the foot of a short window, it comes into view, just far enough, once it has its height.
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opened) return undefined;
    let wanted = true;
    // Fold starts to move in a second render, after this effect: until then it looks settled while it is still shut.
    const frame = requestAnimationFrame(() => {
      const moving = listRef.current?.parentElement;
      void (moving ? settled(moving) : Promise.resolve()).then(() => {
        if (wanted) rootRef.current?.scrollIntoView?.({ block: 'nearest' });
      });
    });
    return () => {
      wanted = false;
      cancelAnimationFrame(frame);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`sidebar-group${open ? ' sidebar-group--open' : ''}`}>
      <h3 className="sidebar-group__heading">
        <button
          className={`sidebar-item sidebar-group__toggle${lit ? ' active' : ''}`}
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-current={lit ? 'true' : undefined}
        >
          <Icon size={18} />
          <span className="sidebar-item__label">{group.title}</span>
          <ChevronRight size={16} className="sidebar-group__chevron" aria-hidden />
        </button>
      </h3>
      <Fold open={open}>
        <ul ref={listRef} id={listId} className="section-items">{children}</ul>
      </Fold>
    </div>
  );
}

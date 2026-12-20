import { useState } from 'react';
import type { PreviewMeta } from '@components/previewMeta';
import { OrderControls } from './OrderControls';

export const meta: PreviewMeta = { group: 'Primitives', height: 580 };

const dragHandlers = { onDragStart: () => {} };

function reorder(items: string[], index: number, direction: 'up' | 'down'): string[] {
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= items.length) return items;
  const next = items.slice();
  const [item] = next.splice(index, 1);
  next.splice(nextIndex, 0, item);
  return next;
}

export default function OrderControlsPreview() {
  const [columns, setColumns] = useState(['In progress', 'In review', 'QA']);
  const [stories, setStories] = useState(['US-3', 'US-4']);
  const [inlineStories, setInlineStories] = useState(['US-5', 'US-6']);

  const moveColumn = (index: number, direction: 'up' | 'down') =>
    setColumns((current) => reorder(current, index, direction));
  const moveStory = (index: number, direction: 'up' | 'down') =>
    setStories((current) => reorder(current, index, direction));
  const moveInline = (index: number, direction: 'up' | 'down') =>
    setInlineStories((current) => reorder(current, index, direction));

  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">Default (stacked) with drag grip: click Move up or Move down to reorder</p>
        <div className="ds-stack">
          {columns.map((row, i) => (
            <div key={row} className="ds-row" style={{ alignItems: 'center', gap: 10 }}>
              <OrderControls name={row} first={i === 0} last={i === columns.length - 1} onMove={(dir) => moveColumn(i, dir)} gripProps={dragHandlers} />
              <span>{row}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">Without drag handlers (buttons only): click Move up or Move down to reorder</p>
        <div className="ds-stack">
          {stories.map((story, i) => (
            <div key={story} className="ds-row" style={{ alignItems: 'center', gap: 10 }}>
              <OrderControls name={story} first={i === 0} last={i === stories.length - 1} onMove={(dir) => moveStory(i, dir)} />
              <span>{story}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">Inline row: buttons side by side</p>
        <div className="ds-stack">
          {inlineStories.map((story, i) => (
            <div key={story} className="ds-row" style={{ alignItems: 'center', gap: 10 }}>
              <OrderControls name={story} inline first={i === 0} last={i === inlineStories.length - 1} onMove={(dir) => moveInline(i, dir)} />
              <span>{story}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">Busy while saving: move buttons stay focusable and ignore clicks; grip is not draggable</p>
        <div className="ds-row" style={{ alignItems: 'center', gap: 10 }}>
          <OrderControls name="In review" busy gripProps={dragHandlers} />
          <span>In review</span>
        </div>
      </section>
    </div>
  );
}

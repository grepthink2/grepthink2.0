import { useState, type DragEvent, type HTMLAttributes } from 'react';
import type { Block } from '../../model/types';
import { nextSection } from './places';

interface Drag {
  id: string;
  /** The block it would land before; null for the form's end, undefined until it is over somewhere. */
  before?: string | null;
}

export interface Dragging {
  /** The block that is lifted. */
  lifted: Block | undefined;
  /** Whether a drop now would land before `id` (null: at the end). */
  landsBefore: (id: string | null) => boolean;
  grip: (id: string) => HTMLAttributes<HTMLSpanElement>;
  /** For a row: its upper half lands before `id`, its lower half before `next`. */
  target: (id: string | null, next: string | null) => Pick<HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDrop'>;
}

/** Dragging a block by its grip. Nothing else starts one, so text can be selected and a card pressed. */
export function useDragging(blocks: Block[], onDrop: (id: string, before: string | null) => void): Dragging {
  const [drag, setDrag] = useState<Drag | null>(null);
  const lifted = drag ? blocks.find((b) => b.id === drag.id) : undefined;

  return {
    lifted,
    landsBefore: (id) => Boolean(lifted) && drag?.before === id && drag.id !== id,
    grip: (id) => ({
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
        const row = e.currentTarget.closest('[data-block-id]');
        if (row) e.dataTransfer.setDragImage(row, 20, 20);
        // After the browser has taken its picture of the row, which then dims.
        setTimeout(() => setDrag({ id }), 0);
      },
      onDragEnd: () => setDrag(null),
    }),
    target: (id, next) => ({
      onDragOver: (e) => {
        if (!drag || !lifted) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        const over = e.clientY < box.top + box.height / 2 ? id : next;
        const before = lifted.kind === 'section' ? nextSection(blocks, over) : over;
        if (before !== drag.before) setDrag({ ...drag, before });
      },
      onDrop: (e) => {
        if (!drag || drag.before === undefined) return;
        e.preventDefault();
        setDrag(null);
        onDrop(drag.id, drag.before);
      },
    }),
  };
}

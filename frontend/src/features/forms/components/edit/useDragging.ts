import { useEffect, useState, type DragEvent, type HTMLAttributes, type RefObject } from 'react';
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
  /** For a row: a drop above its middle, and below the middle of the row before it, lands before `id` (null: the end). */
  target: (id: string | null) => { 'data-drop-before': string };
}

/** The block a drop at this height lands before: the first row whose middle is below it, or null for the form's end. */
function rowBelow(root: HTMLElement | null, y: number): string | null {
  const row = Array.from(root?.querySelectorAll<HTMLElement>('[data-drop-before]') ?? []).find((el) => {
    const box = el.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  return row?.dataset.dropBefore || null;
}

/**
 * Dragging a block by its grip. Nothing else starts one, so text can be selected and a card pressed. Only the pointer's
 * height says where it lands, and the whole page takes the drop: the grips stand in the margin, off the rows, and a
 * drop there or between two Sections must land where the line shows.
 */
export function useDragging(
  root: RefObject<HTMLElement | null>, blocks: Block[], onDrop: (id: string, before: string | null) => void,
): Dragging {
  const [drag, setDrag] = useState<Drag | null>(null);
  const lifted = drag ? blocks.find((b) => b.id === drag.id) : undefined;

  useEffect(() => {
    if (!drag || !lifted) return undefined;
    const landing = (e: globalThis.DragEvent) => {
      const below = rowBelow(root.current, e.clientY);
      return lifted.kind === 'section' ? nextSection(blocks, below) : below;
    };
    const over = (e: globalThis.DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const before = landing(e);
      if (before !== drag.before) setDrag({ ...drag, before });
    };
    const drop = (e: globalThis.DragEvent) => {
      e.preventDefault();
      setDrag(null);
      onDrop(drag.id, landing(e));
    };
    document.addEventListener('dragover', over);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', drop);
    };
  }, [root, blocks, drag, lifted, onDrop]);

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
    target: (id) => ({ 'data-drop-before': id ?? '' }),
  };
}

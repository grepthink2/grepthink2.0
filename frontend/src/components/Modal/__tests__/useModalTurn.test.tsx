import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stubMotion } from '@/test/motion';
import { Button } from '@/components/Button/Button';
import type { Turn } from '@/components/hooks/useTurn';
import { Modal } from '../Modal';
import { useModalTurn } from '../useModalTurn';

/** A dialog moves focus in a moment after it opens, and after it turns: let that moment pass. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

function Sheet({ view, title, turn, children }: { view: string; title: string; turn?: Turn; children?: ReactNode }) {
  const ref = useModalTurn({ view, turn, open: true });
  return <Modal open ref={ref} title={title} subtitle="CSE 115A" glideKey={view} footer={<Button>Done</Button>}>{children ?? view}</Modal>;
}

/** A list with a button to a form, and an arrow back. The button is off while the list is `full`. */
function Hours({ full = false }: { full?: boolean }) {
  const [form, setForm] = useState(false);
  const view = form ? 'form' : 'list';
  const ref = useModalTurn({ view, turn: form ? 'next' : 'back', open: true });
  return (
    <Modal open ref={ref} title="Hours" glideKey={view} onBack={form ? () => setForm(false) : undefined}>
      <div hidden={form}><button type="button" disabled={full} onClick={() => setForm(true)}>Add</button></div>
      {form && <input aria-label="Room" />}
    </Modal>
  );
}

let motion: ReturnType<typeof stubMotion> | null = null;
afterEach(() => {
  motion?.restore();
  motion = null;
});

describe('useModalTurn', () => {
  it('settles the new title and body from its side, and keeps what stays the same still', () => {
    motion = stubMotion();
    const settled = () => (motion?.played.splice(0) ?? []).map(({ el, frames }) => [el, frames[0].translate]);
    const { rerender } = render(<Sheet view="list" title="Your office hours" />);
    const title = screen.getByRole('heading');
    const body = screen.getByText('list');
    rerender(<Sheet view="form" title="Add office hours" turn="next" />);
    expect(settled()).toEqual([[title, '8px 0px'], [body, '8px 0px']]);
    rerender(<Sheet view="list" title="Your office hours" turn="back" />);
    expect(settled()).toEqual([[title, '-8px 0px'], [body, '-8px 0px']]);
    rerender(<Sheet view="other" title="Your office hours" turn="next" />);
    expect(settled()).toEqual([[body, '8px 0px']]);
    // A tab, or content that has loaded.
    rerender(<Sheet view="last" title="Your office hours" />);
    expect(settled()).toEqual([]);
  });

  it('gives focus to the first field of the view, at its top, and back to the button that opened it', async () => {
    render(<Hours />);
    await settle();
    const body = screen.getByRole('dialog').querySelector('.gt-modal__body')!;
    body.scrollTop = 80;
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(body.scrollTop).toBe(0);
    await waitFor(() => expect(screen.getByLabelText('Room')).toHaveFocus());
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add' })).toHaveFocus());
  });

  it('keeps focus in the dialog when that button is off by the time the view comes back', async () => {
    const { rerender } = render(<Hours />);
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByLabelText('Room')).toHaveFocus());
    rerender(<Hours full />);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await settle();
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
  });
});

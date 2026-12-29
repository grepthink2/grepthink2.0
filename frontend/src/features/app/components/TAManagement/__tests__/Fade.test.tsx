import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { Modal } from '@/components/Modal/Modal';
import { Fade, FadeList } from '../Fade';
import { useAfterDialog } from '../useAfterDialog';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => motion.restore());

describe('Fade', () => {
  it('is simply there on its first render, and fades in when it opens later', () => {
    const { rerender } = render(<Fade open>Release</Fade>);
    expect(screen.getByText('Release')).toHaveClass('ta-fade', { exact: true });
    rerender(<Fade open={false}>Release</Fade>);
    rerender(<Fade open>Release</Fade>);
    expect(screen.getByText('Release')).toHaveClass('ta-fade--in');
  });

  it('leaves inert with what it last held, then goes and says so', async () => {
    const onLeft = vi.fn();
    const { rerender } = render(<Fade open onLeft={onLeft}>Release</Fade>);
    rerender(<Fade open={false} onLeft={onLeft}>{null}</Fade>);
    const leaving = screen.getByText('Release');
    expect(leaving).toHaveClass('ta-fade--out');
    expect(leaving).toHaveAttribute('inert');
    expect(onLeft).not.toHaveBeenCalled();
    await motion.finish();
    expect(screen.queryByText('Release')).toBeNull();
    expect(onLeft).toHaveBeenCalledTimes(1);
  });
});

describe('FadeList', () => {
  const list = (items: string[]) => (
    <FadeList items={items} itemKey={(item) => item} renderItem={(item) => <b>{item}</b>} empty={<i>none</i>} />
  );
  const shown = () => screen.queryAllByText(/^(Ada|Bo|Cy|none)$/).map((el) => el.textContent);
  const wrapper = (name: string) => screen.getByText(name).closest('.ta-fade');

  it('fades in only a chip that joins, and keeps one that leaves in its place until it has gone', async () => {
    const { rerender } = render(list(['Ada', 'Bo']));
    expect(wrapper('Ada')).not.toHaveClass('ta-fade--in');
    rerender(list(['Bo', 'Cy']));
    expect(shown()).toEqual(['Ada', 'Bo', 'Cy']);
    expect(wrapper('Ada')).toHaveAttribute('inert');
    expect(wrapper('Bo')).not.toHaveClass('ta-fade--in');
    expect(wrapper('Cy')).toHaveClass('ta-fade--in');
    await motion.finish();
    expect(shown()).toEqual(['Bo', 'Cy']);
  });

  it('shows the empty text once the last chip has gone', async () => {
    const { rerender } = render(list(['Ada']));
    rerender(list([]));
    expect(shown()).toEqual(['Ada']);
    await motion.finish();
    expect(shown()).toEqual(['none']);
  });

  it('takes back a chip that returns as it leaves', async () => {
    const { rerender } = render(list(['Ada']));
    rerender(list([]));
    rerender(list(['Ada']));
    expect(wrapper('Ada')).not.toHaveAttribute('inert');
    await motion.finish();
    expect(shown()).toEqual(['Ada']);
  });
});

describe('useAfterDialog', () => {
  let after: (change: () => void) => void;
  function Page({ open }: { open: boolean }) {
    const dialog = useAfterDialog(open);
    after = dialog.after;
    return <Modal open={open} onClose={() => {}} title="Edit" ref={dialog.sheetRef}>form</Modal>;
  }

  it('holds the change until the dialog has left, and makes it once', async () => {
    const change = vi.fn();
    const { rerender } = render(<Page open />);
    act(() => after(change));
    rerender(<Page open={false} />);
    expect(screen.getByText('form')).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    await motion.finish();
    expect(change).toHaveBeenCalledTimes(1);
    rerender(<Page open />);
    rerender(<Page open={false} />);
    await motion.finish();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('lets the change through at once when the dialog opens again as it leaves', () => {
    const change = vi.fn();
    const { rerender } = render(<Page open />);
    act(() => after(change));
    rerender(<Page open={false} />);
    rerender(<Page open />);
    expect(change).toHaveBeenCalledTimes(1);
  });
});

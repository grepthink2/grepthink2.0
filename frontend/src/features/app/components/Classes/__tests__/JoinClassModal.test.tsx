/** The Join Class window: eight boxes that send the class code themselves once all are filled. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClass } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { Where } from '@/test/Where';
import { onTouchScreen } from '@/test/touch';

const api = vi.hoisted(() => ({ joinClass: vi.fn() }));
const classes = vi.hoisted(() => ({ refreshClasses: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useClass: () => classes }));

import JoinClassModal from '../JoinClassModal';

/** The window as the app shell holds it: mounted all the time, opened and closed by a flag. */
function Shell() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <JoinClassModal isOpen={open} onClose={() => setOpen(false)} />
      <Where />
    </>
  );
}

const boxes = () => screen.getAllByRole('textbox');
const code = () => boxes().map((box) => (box as HTMLInputElement).value);
const EMPTY = ['', '', '', '', '', '', '', ''];
const backdrop = () => screen.getByRole('dialog', { name: 'Join Class' }).parentElement!;
const joined = (message: string) => ({ message, class: { id: 'c9', name: 'CSE 115A' } as ApiClass });

/** Opens the window and waits for its delayed focus, which would otherwise land mid-test. */
async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open' }));
  await waitFor(() => expect(boxes()[0]).toHaveFocus());
}

async function renderOpen() {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/app/classes']}>
      <Shell />
    </MemoryRouter>,
  );
  await open(user);
  return user;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.joinClass.mockResolvedValue(joined('Joined class successfully'));
  classes.refreshClasses.mockResolvedValue(undefined);
});

describe('JoinClassModal', () => {
  it('opens ready to type on a touch screen too: the code is all there is to do', async () => {
    onTouchScreen();
    await renderOpen(); // it waits for the first box to take focus
    expect(boxes()[0]).toHaveFocus();
  });

  it('names each box by its place in the class code', async () => {
    await renderOpen();
    expect(within(screen.getByRole('group', { name: 'Class code' })).getAllByRole('textbox')).toEqual(boxes());
    boxes().forEach((box, i) => expect(box).toHaveAccessibleName(`Character ${i + 1} of 8`));
  });

  it.each([
    'ABCD1234',
    ' abcd1234 ',
    'ABCD-1234',
    'ABCD1234 for CSE 115A',
  ])('joins with "%s" pasted into the first box', async (pasted) => {
    await renderOpen();
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => pasted } });

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/browse-projects'));
    expect(api.joinClass).toHaveBeenCalledExactlyOnceWith('ABCD1234');
  });

  it('fills in part of a code that is pasted, and goes on from there', async () => {
    const user = await renderOpen();
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => 'ABCD-' } });
    expect(code()).toEqual(['A', 'B', 'C', 'D', '', '', '', '']);
    expect(api.joinClass).not.toHaveBeenCalled();

    await user.keyboard('1234');
    await waitFor(() => expect(api.joinClass).toHaveBeenCalledExactlyOnceWith('ABCD1234'));
  });

  it('joins once when eight characters are typed', async () => {
    const user = await renderOpen();
    await user.keyboard('abcd123');
    expect(api.joinClass).not.toHaveBeenCalled();
    await user.keyboard('4');

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/browse-projects'));
    expect(api.joinClass).toHaveBeenCalledExactlyOnceWith('ABCD1234');
  });

  it('joins when the last empty box is not the eighth', async () => {
    const user = await renderOpen();
    await user.keyboard('AB');
    await user.click(boxes()[3]);
    await user.keyboard('D1234');
    expect(code()).toEqual(['A', 'B', '', 'D', '1', '2', '3', '4']);
    expect(api.joinClass).not.toHaveBeenCalled();

    await user.type(boxes()[2], 'C');

    await waitFor(() => expect(api.joinClass).toHaveBeenCalledExactlyOnceWith('ABCD1234'));
  });

  it('ignores a symbol', async () => {
    const user = await renderOpen();
    await user.keyboard('A-B');
    expect(code()).toEqual(['A', 'B', '', '', '', '', '', '']);
  });

  it('goes back a box on Backspace in an empty one', async () => {
    const user = await renderOpen();
    await user.keyboard('AB');
    expect(boxes()[2]).toHaveFocus();
    await user.keyboard('{Backspace}');
    expect(boxes()[1]).toHaveFocus();
  });

  it('after a refused code, says why and takes the next one from the first box', async () => {
    api.joinClass.mockRejectedValue(new Error('Invalid course code'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = await renderOpen();
    await user.keyboard('ABCD1234');

    expect(await screen.findByText('Invalid course code')).toBeInTheDocument();
    expect(code()).toEqual(EMPTY);
    expect(screen.getByTestId('where')).toHaveTextContent('/app/classes');

    await user.keyboard('XY');
    expect(code()).toEqual(['X', 'Y', '', '', '', '', '', '']);
  });

  it.each([
    ['Joined class successfully', 'Successfully enrolled in CSE 115A'],
    ['Already enrolled', 'Already enrolled in CSE 115A'],
  ])('when the answer is "%s", says "%s"', async (answer, said) => {
    api.joinClass.mockResolvedValue(joined(answer));
    const user = await renderOpen();
    await user.keyboard('ABCD1234');

    // Over the page the join went to.
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/browse-projects'));
    expect(screen.getByText(said).closest('.gt-toast--success')).toBeInTheDocument();
  });

  it('reloads the classes with the new one selected before it closes', async () => {
    const reload = deferred();
    classes.refreshClasses.mockReturnValue(reload.promise);
    const user = await renderOpen();
    await user.keyboard('ABCD1234');

    await waitFor(() => expect(classes.refreshClasses).toHaveBeenCalledExactlyOnceWith(false, 'c9'));
    expect(screen.getByRole('dialog', { name: 'Join Class' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/app/classes');

    reload.resolve();
    // The window closes in one step, and the page changes in the next.
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/browse-projects'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cannot be closed while it joins', async () => {
    const answer = deferred<never>();
    api.joinClass.mockReturnValue(answer.promise);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = await renderOpen();
    await user.keyboard('ABCD1234');
    expect(screen.getByText('Joining class...')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog', { name: 'Join Class' })).toBeInTheDocument();
    await user.click(backdrop());
    expect(screen.getByRole('dialog', { name: 'Join Class' })).toBeInTheDocument();

    answer.reject(new Error('Invalid course code'));
    await screen.findByText('Invalid course code');
    await user.click(backdrop());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps its boxes shut when it is opened again with a join on its way, and opens them for the next one', async () => {
    const answer = deferred<ReturnType<typeof joined>>();
    api.joinClass.mockReturnValue(answer.promise);
    const modal = (isOpen: boolean) => (
      <MemoryRouter><JoinClassModal isOpen={isOpen} onClose={() => {}} /></MemoryRouter>
    );
    const { rerender } = render(modal(true));
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => 'ABCD1234' } });
    rerender(modal(false)); // the shell closes it with the page
    rerender(modal(true));
    expect(boxes()[0]).toBeDisabled();

    answer.resolve(joined('Joined class successfully'));
    await screen.findByText('Successfully enrolled in CSE 115A');
    rerender(modal(false));
    rerender(modal(true));
    expect(boxes()[0]).toBeEnabled();
  });

  it('opens empty after being closed with an error and half a code', async () => {
    api.joinClass.mockRejectedValue(new Error('Invalid course code'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = await renderOpen();
    await user.keyboard('ABCD1234');
    await screen.findByText('Invalid course code');
    await user.type(boxes()[0], 'X');
    expect(code()).not.toEqual(EMPTY);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await open(user);

    expect(code()).toEqual(EMPTY);
    expect(screen.queryByText('Invalid course code')).not.toBeInTheDocument();
  });
});

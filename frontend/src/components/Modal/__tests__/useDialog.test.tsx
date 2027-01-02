import { StrictMode, createRef, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stubMotion } from '@/test/motion';
import { onTouchScreen } from '@/test/touch';
import { Popover } from '@/components/Popover/Popover';
import { Tooltip } from '@/components/Tooltip/Tooltip';
import { useDialog } from '../useDialog';
import { isTopDialog, popDialog, pushDialog } from '../dialogStack';
import { lockBodyScroll } from '../scrollLock';

interface TestDialogProps {
  open: boolean;
  onClose?: () => void;
  closeDisabled?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  inPlace?: boolean;
  label?: string;
  children?: ReactNode;
}

/** A bare sheet on the hook, the way Modal, Drawer and ConfirmDialog use it. */
function TestDialog({ open, onClose, closeDisabled, initialFocusRef, inPlace = false, label = 'Dialog', children }: TestDialogProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const { mounted, closing, onScrimDown } = useDialog({ open, onClose, closeDisabled, initialFocusRef, sheetRef, inPlace });
  if (!mounted) return null;
  const dialog = (
    <div data-testid={`${label} scrim`} data-closing={closing || undefined} onMouseDown={onScrimDown}>
      <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>
  );
  return inPlace ? dialog : createPortal(dialog, document.body);
}

/** An opener button and the dialog it opens, the way a page holds one. */
function Opener({ children, onClose }: { children?: ReactNode; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      <TestDialog
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        {children}
      </TestDialog>
    </>
  );
}

afterEach(() => {
  vi.useRealTimers();
  document.body.style.overflow = '';
});

/** The dialog moves focus in a moment after it opens: let that moment pass. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe('useDialog', () => {
  it.each([
    ['moves focus to the first field on open', <><button type="button">Help</button><input aria-label="Name" /></>, 'Name'],
    ['keeps the focus a field took as it mounted', <><input aria-label="Title" /><input aria-label="Code" autoFocus /></>, 'Code'],
  ])('%s, and gives focus back to the opener on close', async (_, fields, field) => {
    const user = userEvent.setup();
    render(<Opener>{fields}</Opener>);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('textbox', { name: field })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('moves focus in after the key that opened it, so that key stays with the field it was pressed in', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    function EnterOpens() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <input
            aria-label="Title"
            onKeyDown={(e) => {
              if (e.key === 'Enter') setOpen(true);
            }}
          />
          <TestDialog open={open} onClose={() => setOpen(false)}>
            <button
              type="button"
              data-autofocus
              onClick={() => {
                onCancel();
                setOpen(false);
              }}
            >
              Cancel
            </button>
          </TestDialog>
        </>
      );
    }
    render(<EnterOpens />);
    await user.type(screen.getByRole('textbox', { name: 'Title' }), '{Enter}');
    // Focused at once, Cancel would take the same Enter's keypress, and the dialog would close.
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
  });

  // On open: initialFocusRef, else [data-autofocus], else the first field that can take focus, else the sheet.
  const chosen = createRef<HTMLButtonElement>();
  const unfocusable = createRef<HTMLParagraphElement>();
  it.each([
    [
      'prefers initialFocusRef over [data-autofocus] and the first field',
      <TestDialog open initialFocusRef={chosen}>
        <input aria-label="Name" />
        <button type="button" data-autofocus>Marked</button>
        <button type="button" ref={chosen}>Chosen</button>
      </TestDialog>,
      'button', 'Chosen',
    ],
    [
      'prefers [data-autofocus] over the first field',
      <TestDialog open>
        <input aria-label="Name" />
        <button type="button" data-autofocus>Marked</button>
      </TestDialog>,
      'button', 'Marked',
    ],
    [
      'falls past an initialFocusRef that cannot take focus',
      <TestDialog open initialFocusRef={unfocusable}>
        <p ref={unfocusable}>Not focusable</p>
        <input aria-label="Name" />
      </TestDialog>,
      'textbox', 'Name',
    ],
    [
      'skips a field in a hidden panel, and a file input styled away',
      <TestDialog open>
        <div hidden><input aria-label="Hidden tab" /></div>
        <input type="file" aria-label="Logo" style={{ display: 'none' }} />
        <select aria-label="Role"><option>Member</option></select>
      </TestDialog>,
      'combobox', 'Role',
    ],
    [
      'focuses the sheet when it holds no field',
      <TestDialog open label="Notes">
        <p>Read only.</p>
        <button type="button">OK</button>
      </TestDialog>,
      'dialog', 'Notes',
    ],
  ])('on open, %s', async (_, dialog, role, name) => {
    render(dialog);
    await settle();
    expect(screen.getByRole(role, { name })).toHaveFocus();
  });

  // A field with the focus brings up the keyboard there, so only what asks for it takes it.
  it.each([
    ['the sheet, not the first field', <><button type="button">Template</button><input aria-label="Name" /></>, undefined, 'dialog', 'Dialog'],
    ['a field marked [data-autofocus]', <><button type="button">Help</button><input aria-label="Code" data-autofocus /></>, undefined, 'textbox', 'Code'],
    ['the initialFocusRef', <><input aria-label="Name" /><button type="button" ref={chosen}>Chosen</button></>, chosen, 'button', 'Chosen'],
  ])('on a touch screen, opens on %s', async (_, children, initialFocusRef, role, name) => {
    onTouchScreen();
    render(<TestDialog open initialFocusRef={initialFocusRef}>{children}</TestDialog>);
    await settle();
    expect(screen.getByRole(role, { name })).toHaveFocus();
  });

  it('traps Tab and Shift+Tab inside the sheet', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Page</button>
        <TestDialog open>
          <button type="button">First</button>
          <input aria-label="Name" />
          <button type="button" disabled>Off</button>
          <button type="button">Last</button>
        </TestDialog>
      </>,
    );
    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });

    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    // In the middle, Tab is the browser's.
    await user.tab({ shift: true });
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  });

  it('wraps Shift+Tab from the sheet itself, and brings a Tab from the page body back in', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Page</button>
        <TestDialog open label="Notes">
          <p>Read only.</p>
          <button type="button">First</button>
          <button type="button">Last</button>
        </TestDialog>
        <button type="button">Page end</button>
      </>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Notes' });
    sheet.focus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();

    // Focus lost to the page (its element went away): the next Tab or Shift+Tab lands back in the
    // sheet, not on the page's own buttons before and after it.
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
  });

  it('keeps Tab on the sheet when it has nothing to tab to', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Page</button>
        <TestDialog open label="Notes"><p>Read only.</p></TestDialog>
      </>,
    );
    await user.tab();
    expect(screen.getByRole('dialog', { name: 'Notes' })).toHaveFocus();
  });

  /** A radio group, with the option `checked` names checked. */
  function Visibility({ checked }: { checked?: string }) {
    return (
      <fieldset>
        <legend>Visibility</legend>
        {['Draft', 'Published', 'Archived'].map((option) => (
          <label key={option}>
            <input type="radio" name="visibility" value={option} defaultChecked={option === checked} />
            {option}
          </label>
        ))}
      </fieldset>
    );
  }

  // The sheet ends on what the trap must count as the browser does. The page's button is where a Tab
  // the trap let through would land.
  it.each([
    [
      'counts a roving group at the end of the sheet as one stop',
      <div role="toolbar" aria-label="Format">
        <button type="button" tabIndex={0}>Bold</button>
        <button type="button" tabIndex={-1}>Italic</button>
        <button type="button" tabIndex={-1}>Link</button>
      </div>,
      'button', 'Bold',
    ],
    [
      'counts a radio group at the end of the sheet as one stop: the checked radio',
      <Visibility checked="Published" />,
      'radio', 'Published',
    ],
    [
      'counts a radio group at the end of the sheet as one stop: the first radio, when none is checked',
      <Visibility />,
      'radio', 'Draft',
    ],
    [
      'skips a stop inside a box that is display: none, where the browser has no checkVisibility',
      <>
        <button type="button">Last</button>
        <div style={{ display: 'none' }}><button type="button">Collapsed</button></div>
      </>,
      'button', 'Last',
    ],
  ])('%s, so Tab wraps from the last stop to the first and Shift+Tab back', async (_, end, role, name) => {
    const user = userEvent.setup();
    render(
      <>
        <TestDialog open>
          <button type="button">First</button>
          {end}
        </TestDialog>
        <button type="button">Page</button>
      </>,
    );
    const last = screen.getByRole(role, { name });
    last.focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('uses checkVisibility where the browser has it', async () => {
    const user = userEvent.setup();
    // jsdom has no checkVisibility: this one says a collapsed button is not drawn.
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'checkVisibility');
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', {
      configurable: true,
      writable: true,
      value(this: HTMLElement) {
        return this.textContent !== 'Collapsed';
      },
    });
    try {
      render(
        <TestDialog open>
          <button type="button">First</button>
          <button type="button">Last</button>
          <button type="button">Collapsed</button>
        </TestDialog>,
      );
      screen.getByRole('button', { name: 'Last' }).focus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'checkVisibility', original);
      else Reflect.deleteProperty(HTMLElement.prototype, 'checkVisibility');
    }
  });

  it('does not trap Tab from a portaled layer opened inside the dialog', async () => {
    const user = userEvent.setup();
    function WithLayer() {
      const [layer, setLayer] = useState(false);
      return (
        <TestDialog open>
          <button type="button" onClick={() => setLayer(true)}>Pick a day</button>
          {layer && createPortal(
            <>
              <button type="button">A</button>
              <button type="button">B</button>
            </>,
            document.body,
          )}
        </TestDialog>
      );
    }
    render(<WithLayer />);
    await user.click(screen.getByRole('button', { name: 'Pick a day' }));
    const a = screen.getByRole('button', { name: 'A' });
    // Opened from inside the dialog, the layer comes after the sheet in the document, as the date
    // picker's calendar does: nothing in the sheet lies ahead of it.
    expect(screen.getByRole('dialog').compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    a.focus();
    await user.tab();
    const b = screen.getByRole('button', { name: 'B' });
    expect(b).toHaveFocus();
    // From the layer's last stop, Tab is the browser's too: it leaves, and is not pulled into the sheet.
    await user.tab();
    expect(b).not.toHaveFocus();
    expect(screen.getByRole('button', { name: 'Pick a day' })).not.toHaveFocus();
  });

  it('closes on a mousedown on the scrim only, and a mousedown on a portaled layer does not close it', () => {
    const onClose = vi.fn();
    render(
      <TestDialog open onClose={onClose}>
        <button type="button">Inside</button>
        {createPortal(<button type="button">Day</button>, document.body)}
      </TestDialog>,
    );
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Inside' }));
    fireEvent.mouseDown(screen.getByRole('dialog'));
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Day' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByTestId('Dialog scrim'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc closes only the topmost of two dialogs, and the scrim below does nothing', async () => {
    const user = userEvent.setup();
    const closeA = vi.fn();
    const closeB = vi.fn();
    render(
      <>
        <TestDialog open onClose={closeA} label="A"><button type="button">In A</button></TestDialog>
        <TestDialog open onClose={closeB} label="B"><button type="button">In B</button></TestDialog>
      </>,
    );
    await user.keyboard('{Escape}');
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(closeA).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByTestId('A scrim'));
    expect(closeA).not.toHaveBeenCalled();
  });

  it('a held Esc closes one dialog, not the next one under it as the key repeats', () => {
    const closeUnder = vi.fn();
    function Two() {
      const [asking, setAsking] = useState(true);
      return (
        <>
          <TestDialog open onClose={closeUnder} label="Edit" />
          <TestDialog open={asking} onClose={() => setAsking(false)} label="Delete?" />
        </>
      );
    }
    render(<Two />);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('Delete? scrim')).not.toBeInTheDocument();
    // Still held: the key repeats.
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    expect(closeUnder).not.toHaveBeenCalled();
    // Let go and pressed again, it is the next dialog's.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(closeUnder).toHaveBeenCalledTimes(1);
  });

  it('Esc with a shared Popover open inside closes only the Popover', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    function WithPopover() {
      const [menu, setMenu] = useState(true);
      return (
        <TestDialog open onClose={onClose}>
          <Popover open={menu} onClose={() => setMenu(false)} anchor={<button type="button">More</button>}>
            <button type="button">Rename</button>
          </Popover>
        </TestDialog>
      );
    }
    render(<WithPopover />);
    screen.getByRole('button', { name: 'Rename' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc with a tooltip bubble up inside hides only the bubble', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <TestDialog open onClose={onClose}>
        <Tooltip content="Due Friday"><span>TSR 4</span></Tooltip>
      </TestDialog>,
    );
    const tooltip = document.querySelector('.gt-tooltip') as HTMLElement;
    await user.hover(tooltip);
    await user.keyboard('{Escape}');
    expect(tooltip).toHaveClass('gt-tooltip--dismissed');
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores an Esc that an inner handler took, and one that ends a composition', () => {
    const onClose = vi.fn();
    render(
      <TestDialog open onClose={onClose}>
        <input
          aria-label="Name"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && e.currentTarget.value) e.preventDefault();
          }}
          defaultValue="Draft"
        />
      </TestDialog>,
    );
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.keyDown(name, { key: 'Escape' });
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.keyDown(name, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(name, { key: 'Escape', keyCode: 229 });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(name, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closeDisabled blocks Esc and the scrim', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(<TestDialog open closeDisabled onClose={onClose}><input aria-label="Name" /></TestDialog>);
    await user.keyboard('{Escape}');
    fireEvent.mouseDown(screen.getByTestId('Dialog scrim'));
    expect(onClose).not.toHaveBeenCalled();

    // The latest props count, without reopening.
    rerender(<TestDialog open onClose={onClose}><input aria-label="Name" /></TestDialog>);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  });

  it('locks scroll, and restores the original overflow only after dialogs close out of order', () => {
    document.body.style.overflow = 'scroll';
    const { rerender } = render(
      <>
        <TestDialog open label="A" />
        <TestDialog open label="B" />
      </>,
    );
    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <>
        <TestDialog open={false} label="A" />
        <TestDialog open label="B" />
      </>,
    );
    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <>
        <TestDialog open={false} label="A" />
        <TestDialog open={false} label="B" />
      </>,
    );
    expect(document.body.style.overflow).toBe('scroll');
  });

  it('leaves the overflow a hand-built modal around it set, when both close at once', () => {
    // A hand-built modal (Class Settings) that locks the page itself: hidden on mount, unset on cleanup.
    function HandBuilt({ asking }: { asking: boolean }) {
      useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => {
          document.body.style.overflow = 'unset';
        };
      }, []);
      return <TestDialog open={asking} label="Question" />;
    }
    const { rerender, unmount } = render(<HandBuilt asking={false} />);
    rerender(<HandBuilt asking />);
    expect(document.body.style.overflow).toBe('hidden');
    // A route change takes both away, the modal's cleanup first: the next page must scroll.
    unmount();
    expect(document.body.style.overflow).toBe('unset');
  });

  it('leaves focus alone when the opener no longer exists', async () => {
    const user = userEvent.setup();
    function GoneOpener() {
      const [open, setOpen] = useState(false);
      const [opener, setOpener] = useState(true);
      return (
        <>
          {opener && <button type="button" onClick={() => setOpen(true)}>Open</button>}
          <TestDialog open={open} onClose={() => setOpen(false)}>
            <button type="button" onClick={() => setOpener(false)}>Remove the row</button>
          </TestDialog>
        </>
      );
    }
    render(<GoneOpener />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Remove the row' }));
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body).toHaveFocus();
  });

  it('leaves focus that the close moved on purpose where it is', async () => {
    const user = userEvent.setup();
    function MovesFocus() {
      const [open, setOpen] = useState(false);
      const target = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Opener</button>
          <button type="button" ref={target}>New row</button>
          <TestDialog open={open} onClose={() => setOpen(false)}>
            <button
              type="button"
              onClick={() => {
                target.current?.focus();
                setOpen(false);
              }}
            >
              Save
            </button>
          </TestDialog>
        </>
      );
    }
    render(<MovesFocus />);
    // Opened from a real button, so a dialog that always gave focus back would land on it.
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'New row' })).toHaveFocus();
  });

  describe('with animations', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());
    const scrim = (label = 'Dialog') => screen.getByTestId(`${label} scrim`);

    it('stays while it leaves, then goes; opened again meanwhile, it stays', async () => {
      const { rerender } = render(<TestDialog open />);
      rerender(<TestDialog open={false} />);
      expect(scrim()).toHaveAttribute('data-closing', 'true');
      rerender(<TestDialog open />);
      expect(scrim()).not.toHaveAttribute('data-closing');
      await motion.finish();
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      rerender(<TestDialog open={false} />);
      await motion.finish();
      expect(screen.queryByTestId('Dialog scrim')).not.toBeInTheDocument();
    });

    it('gives focus back, the page its scroll and the next Esc to what is behind, as it starts to leave', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render(<Opener onClose={onClose}><input aria-label="Name" /></Opener>);
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await user.keyboard('{Escape}');
      expect(scrim()).toHaveAttribute('data-closing', 'true');
      expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
      expect(document.body.style.overflow).toBe('');
      await user.keyboard('{Escape}');
      fireEvent.mouseDown(scrim());
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('takes focus in again when it is opened as it leaves', async () => {
      const user = userEvent.setup();
      render(<Opener><input aria-label="Name" /></Opener>);
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await settle();
      expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    });

    const pair = (a: boolean, b: boolean) => (
      <>
        <TestDialog open={a} label="A" />
        <TestDialog open={b} label="B" />
      </>
    );

    it('one dialog replacing another marks both scrims', () => {
      const { rerender } = render(pair(true, false));
      expect(scrim('A')).not.toHaveAttribute('data-swap');
      rerender(pair(false, true));
      expect(scrim('A')).toHaveAttribute('data-swap');
      expect(scrim('B')).toHaveAttribute('data-swap');
    });

    it('a dialog over an open one, or after one that closed before, marks neither', async () => {
      const { rerender } = render(pair(true, false));
      rerender(pair(true, true));
      expect(scrim('A')).not.toHaveAttribute('data-swap');
      expect(scrim('B')).not.toHaveAttribute('data-swap');
      rerender(pair(true, false));
      await settle();
      rerender(pair(true, true));
      expect(scrim('B')).not.toHaveAttribute('data-swap');
    });

    it('a dialog that arrived by a swap still fades its scrim when it closes on its own', () => {
      const { rerender } = render(pair(true, false));
      rerender(pair(false, true));
      rerender(pair(false, false));
      expect(scrim('B')).toHaveAttribute('data-closing', 'true');
      expect(scrim('B')).not.toHaveAttribute('data-swap');
    });

    it('is no swap when React runs a new dialog’s effects twice', () => {
      render(<StrictMode><TestDialog open /></StrictMode>);
      expect(scrim()).not.toHaveAttribute('data-swap');
    });

    it('keeps the mark of a swap when React runs a new dialog’s effects twice', async () => {
      let answer = () => {};
      function Next() {
        const [asking, setAsking] = useState(false);
        useEffect(() => {
          answer = () => setAsking(true);
        }, []);
        return asking ? <TestDialog key="b" open label="B" /> : <TestDialog key="a" open label="A" />;
      }
      render(<StrictMode><Next /></StrictMode>);
      await act(async () => {
        await Promise.resolve();
        answer();
      });
      expect(scrim('B')).toHaveAttribute('data-swap');
    });
  });

  it('in place, joins no stack and moves no focus, scroll or keys', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <button type="button">Page</button>
        <TestDialog open inPlace onClose={onClose}><input aria-label="Name" /></TestDialog>
      </>,
    );
    await settle();
    expect(screen.getByRole('textbox', { name: 'Name' })).not.toHaveFocus();
    expect(document.body.style.overflow).toBe('');
    screen.getByRole('button', { name: 'Page' }).focus();
    await user.keyboard('{Escape}');
    fireEvent.mouseDown(screen.getByTestId('Dialog scrim'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

/**
 * A page button that opens a dialog, with a confirm over it, as Edit Project and its delete question
 * are: siblings, rendered in either order. `handsOver`: the dialog's Delete closes it as it opens the
 * confirm, in one update; otherwise the confirm's Yes closes both in one update.
 */
function Stacked({ confirmFirst, handsOver }: { confirmFirst: boolean; handsOver: boolean }) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const edit = (
    <TestDialog key="edit" open={editing} label="Edit" onClose={() => setEditing(false)}>
      <button
        type="button"
        onClick={() => {
          if (handsOver) setEditing(false);
          setAsking(true);
        }}
      >
        Delete
      </button>
    </TestDialog>
  );
  const ask = (
    <TestDialog key="ask" open={asking} label="Delete?" onClose={() => setAsking(false)}>
      <button
        type="button"
        onClick={() => {
          setAsking(false);
          setEditing(false);
        }}
      >
        Yes
      </button>
      <button type="button" onClick={() => setAsking(false)}>No</button>
    </TestDialog>
  );
  return (
    <>
      <button type="button" onClick={() => setEditing(true)}>Edit</button>
      {confirmFirst ? [ask, edit] : [edit, ask]}
    </>
  );
}

describe.each([
  ['after', false],
  ['before', true],
])('focus given back past a dialog that closes in the same update, the confirm rendered %s it', (_, confirmFirst) => {
  it('a confirm that closes the dialog under it as it succeeds gives focus to the page button', async () => {
    const user = userEvent.setup();
    render(<Stacked confirmFirst={confirmFirst} handsOver={false} />);
    const edit = screen.getByRole('button', { name: 'Edit' });
    await user.click(edit);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(edit).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(edit).toHaveFocus();
  });

  it('a confirm opened as the dialog under it closes gives focus to the page button when it closes', async () => {
    const user = userEvent.setup();
    render(<Stacked confirmFirst={confirmFirst} handsOver />);
    const edit = screen.getByRole('button', { name: 'Edit' });
    await user.click(edit);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    // The dialog has gone; the confirm stays.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Delete?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'No' }));
    expect(edit).toHaveFocus();
  });
});

describe('dialogStack', () => {
  it('knows the topmost dialog, and pops out of order', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    expect(isTopDialog(a)).toBe(false);
    pushDialog(a);
    // Opened from the page: a dialog with no sheet to hold it is no parent.
    pushDialog(b, document.body);
    expect(isTopDialog(b)).toBe(true);
    popDialog(a);
    expect(isTopDialog(b)).toBe(true);
    expect(popDialog(a)).toBeNull(); // gone already: nothing to do
    popDialog(b);
    expect(isTopDialog(b)).toBe(false);
  });

  it('says where focus goes back: the opener, past a dialog under it that closed first, never a detached one', () => {
    const page = document.body.appendChild(document.createElement('button'));
    const sheet = document.body.appendChild(document.createElement('div'));
    const inside = sheet.appendChild(document.createElement('button'));
    const holds = (el: Element) => sheet.contains(el);
    try {
      const dialog = Symbol('dialog');
      const confirm = Symbol('confirm');
      // The dialog under it still open: back to the button in it.
      pushDialog(dialog, page, holds);
      pushDialog(confirm, inside);
      expect(popDialog(confirm)).toBe(inside);
      expect(popDialog(dialog)).toBe(page);

      // The dialog under it closed first: back to where that one came from.
      pushDialog(dialog, page, holds);
      pushDialog(confirm, inside);
      expect(popDialog(dialog)).toBe(page);
      expect(popDialog(confirm)).toBe(page);

      // An opener no longer on the page: nowhere.
      pushDialog(confirm, inside);
      inside.remove();
      expect(popDialog(confirm)).toBeNull();
    } finally {
      page.remove();
      sheet.remove();
    }
  });
});

describe('lockBodyScroll', () => {
  it('leaves an overflow that something else set while it held the lock', () => {
    document.body.style.overflow = 'auto';
    const release = lockBodyScroll();
    document.body.style.overflow = 'unset';
    release();
    expect(document.body.style.overflow).toBe('unset');
  });

  it('counts each release once', () => {
    document.body.style.overflow = 'auto';
    const first = lockBodyScroll();
    const second = lockBodyScroll();
    first();
    first();
    expect(document.body.style.overflow).toBe('hidden');
    second();
    expect(document.body.style.overflow).toBe('auto');
  });
});

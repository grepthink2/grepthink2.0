import { createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cssRules } from '@/test/cssRules';
import { Dropdown, type DropdownProps } from '../Dropdown';

const SIZES = [{ value: '10', label: '10' }, { value: '25', label: '25' }, { value: '50', label: '50' }];

function Sizes({ onChange, ...rest }: Partial<DropdownProps>) {
  const [value, setValue] = useState('25');
  return (
    <>
      <button>Before</button>
      <Dropdown
        label="Rows per page"
        options={SIZES}
        {...rest}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <button>After</button>
    </>
  );
}

const button = () => screen.getByRole('button', { name: /^Rows per page/ });
const row = (name: string) => screen.getByRole('menuitemradio', { name });
const menu = () => screen.queryByRole('menu', { name: 'Rows per page' });

describe('Dropdown', () => {
  it('is a button named by its label and choice, which says whether its menu is open', async () => {
    const user = userEvent.setup();
    render(<Sizes />);
    expect(button()).toHaveAccessibleName('Rows per page: 25');
    expect(button()).toHaveAttribute('aria-haspopup', 'menu');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).not.toHaveAttribute('aria-controls');

    await user.click(button());
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(button().getAttribute('aria-controls')!)).toContainElement(menu());
    expect(row('25')).toHaveAttribute('aria-checked', 'true');
    expect(row('10')).toHaveAttribute('aria-checked', 'false');
    // Safari does not focus a clicked button: the component has to.
    button().addEventListener('mousedown', (e) => e.preventDefault());
    await user.click(button());
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it('picks a row, reports it and gives focus back to the button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    await user.click(button());
    await user.click(row('50'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('50');
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveAccessibleName('Rows per page: 50');
    expect(button()).toHaveFocus();
  });

  it('reports nothing when the current choice is picked again', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    await user.click(button());
    await user.click(row('25'));
    expect(menu()).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['{Enter}', ' ', '{ArrowDown}', '{ArrowUp}'])('opens on the current choice with the key "%s"', async (key) => {
    const user = userEvent.setup();
    render(<Sizes />);
    button().focus();
    await user.keyboard(key);
    expect(row('25')).toHaveFocus();
  });

  it('moves with the arrows, Home and End, and picks with Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    button().focus();
    await user.keyboard('{ArrowDown}{End}');
    expect(row('50')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(row('10')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(row('25')).toHaveFocus();
    await user.keyboard('{ArrowUp}{Enter}');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('10');
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it('closes on Esc without picking, before a dialog around it hears the key', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    render(<Sizes onChange={onChange} />);
    await user.click(button());
    await user.keyboard('{ArrowDown}');
    outer.mockClear();
    await user.keyboard('{Escape}');
    document.removeEventListener('keydown', outer);
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it('closes on Tab, which moves on from the button', async () => {
    const user = userEvent.setup();
    render(<Sizes />);
    await user.click(button());
    await user.tab();
    expect(menu()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
  });

  it('closes on a press outside, which keeps the focus it brings', async () => {
    const user = userEvent.setup();
    render(<Sizes />);
    await user.click(button());
    await user.click(screen.getByRole('button', { name: 'Before' }));
    expect(menu()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
  });

  it('starts open without taking focus with defaultOpen', () => {
    render(<Sizes defaultOpen />);
    expect(menu()).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('does not open while disabled, and passes over a disabled row', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Sizes disabled />);
    await user.click(button());
    expect(menu()).not.toBeInTheDocument();
    rerender(<Sizes options={[SIZES[0], SIZES[1], { ...SIZES[2], disabled: true }]} />);
    await user.click(button());
    await user.keyboard('{ArrowDown}');
    expect(row('10')).toHaveFocus();
  });

  it('shows its icon without naming it, and passes ref and native props to the button, className to the wrapper', () => {
    const ref = createRef<HTMLButtonElement>();
    const { container } = render(
      <Dropdown label="Size" options={SIZES} value="10" ref={ref} className="x" data-kind="size" icon={<svg data-testid="icon" />} />,
    );
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Size: 10' }));
    expect(ref.current).toHaveAttribute('data-kind', 'size');
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstChild).toHaveClass('gt-dropdown', 'x');
  });

  it('is at least 44px tall on phones, and still under reduced motion', () => {
    render(<Sizes compact />);
    const [phone] = cssRules('.gt-dropdown__button', 'max-width: 767px');
    expect(phone.getPropertyValue('min-height')).toBe('44px');
    const [reduced] = cssRules('.gt-dropdown__button', 'prefers-reduced-motion');
    expect(reduced.getPropertyValue('transition')).toBe('none');
  });
});

describe('Dropdown — inside the window', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** The panel's style in a 400 by 600 window, for a button at `left`, `top` (80 by 32) and a menu of 180 by `height`. */
  async function openAt(left: number, top: number, height = 120) {
    vi.stubGlobal('innerHeight', 600);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(left, top, 80, 32));
    render(<Sizes />);
    await userEvent.click(button());
    return document.querySelector<HTMLElement>('.gt-dropdown__panel')!.style;
  }

  it('opens under the button, at its left side', async () => {
    const style = await openAt(100, 100);
    expect(style.top).toBe('calc(100% + 6px)');
    expect(style.left).toBe('0px');
    expect(style.maxHeight).toBe('');
  });

  it('opens over a button near the bottom', async () => {
    const style = await openAt(100, 550);
    expect(style.bottom).toBe('calc(100% + 6px)');
    expect(style.top).toBe('auto');
    // It settles up from the button, not down onto it.
    expect(style.getPropertyValue('--gt-from-y')).toBe('1');
  });

  it('moves in from the right edge', async () => {
    expect((await openAt(310, 100)).left).toBe('-98px'); // ends 8px from the right edge
  });

  it('moves in from the left edge', async () => {
    expect((await openAt(2, 100)).left).toBe('6px');
  });

  it('scrolls on the roomier side when it fits on neither', async () => {
    const style = await openAt(100, 200, 900);
    expect(style.top).toBe('calc(100% + 6px)');
    expect(style.maxHeight).toBe('354px');
  });
});

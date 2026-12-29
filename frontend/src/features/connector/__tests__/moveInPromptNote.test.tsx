import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import MoveInPromptNote from '../components/MoveInPromptNote';

describe('MoveInPromptNote', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => {
    motion.restore();
    vi.restoreAllMocks();
  });

  it('folds the prompt in when the clipboard refuses, and out once a copy works, on one button', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    render(<MoveInPromptNote />);
    const copy = screen.getByRole('button', { name: 'Copy the prompt' });
    const held = Array.from(copy.querySelectorAll('.gt-swap__layer--reserve'), (label) => label.textContent);
    expect(held).toEqual(['Copy the prompt', 'Copied']);

    await user.click(copy);
    const field = await screen.findByRole('textbox', { name: 'Copy this prompt into your assistant' });
    expect(field.closest('.gt-fold')).toHaveAttribute('data-folding');
    await motion.finish();

    writeText.mockResolvedValue();
    await user.click(copy);
    expect(copy).toHaveAccessibleName('Copied');
    expect(copy).toHaveFocus();
    expect(field.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(field).not.toBeInTheDocument();
  });
});

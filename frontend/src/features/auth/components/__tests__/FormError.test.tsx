import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubMotion } from '@/test/motion';
import { FormError } from '../FormError';

const WRONG = 'Wrong password';
const fold = () => document.querySelector('.gt-fold');

describe('FormError', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  it('is there at once when the page starts with it, and folds in when it comes later', () => {
    const { unmount } = render(<FormError failure={{ message: WRONG }} />);
    expect(fold()).not.toHaveAttribute('data-folding');
    unmount();

    const { rerender } = render(<FormError failure={null} />);
    expect(fold()).toBeNull();
    rerender(<FormError failure={{ message: WRONG }} />);
    expect(fold()).toHaveAttribute('data-folding');
    expect(screen.getByRole('alert')).toHaveTextContent(WRONG);
  });

  it('keeps its words while it leaves, inert, and is then gone', async () => {
    const { rerender } = render(<FormError failure={{ message: WRONG }} />);
    rerender(<FormError failure={null} />);
    expect(screen.getByText(WRONG).closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(fold()).toBeNull();
  });

  it('is a new alert for the same words again, straight after or while the last one leaves', () => {
    const { rerender } = render(<FormError failure={{ message: WRONG }} />);
    const first = screen.getByRole('alert');
    rerender(<FormError failure={{ message: WRONG }} />);
    const second = screen.getByRole('alert');
    expect(second).not.toBe(first);

    rerender(<FormError failure={null} />);
    rerender(<FormError failure={{ message: WRONG }} />);
    expect(screen.getByRole('alert')).not.toBe(second);
    expect(screen.getByRole('alert').closest('[inert]')).toBeNull();
  });

  it('stays the same alert while the page renders again', () => {
    const failure = { message: WRONG };
    const { rerender } = render(<FormError failure={failure} />);
    const alert = screen.getByRole('alert');
    rerender(<FormError failure={failure} />);
    expect(screen.getByRole('alert')).toBe(alert);
  });
});

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PasswordEyeIcon from '../PasswordEyeIcon';

const pathOf = (container: HTMLElement) => container.querySelector('svg.eyeIcon path')!;

describe('PasswordEyeIcon', () => {
  it('is decorative, and crossed out while the password shows', () => {
    const { container, rerender } = render(<PasswordEyeIcon shown={false} />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const eye = pathOf(container).getAttribute('d');
    rerender(<PasswordEyeIcon shown />);
    expect(pathOf(container).getAttribute('d')).not.toBe(eye);
  });
});

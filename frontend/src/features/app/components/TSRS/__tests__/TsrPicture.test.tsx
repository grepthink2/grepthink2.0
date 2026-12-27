import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import TsrPicture from '../TsrPicture';

it('shows what a TSR asks for, with nothing to click, focus or type in', () => {
  const { container } = render(<TsrPicture />);
  const picture = screen.getByRole('complementary', { name: 'What a TSR looks like' });
  expect(within(picture).getAllByText('25%')).toHaveLength(4);
  expect(picture).toHaveTextContent('Team Member 1 (you)');
  expect(within(picture).getByText('Went well')).toBeInTheDocument();
  expect(within(picture).getByText('To improve')).toBeInTheDocument();
  expect(container.querySelectorAll('a, button, input, textarea, select, [tabindex]')).toHaveLength(0);
});

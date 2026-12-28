import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';

const preview = vi.hoisted(() => ({ isPreviewing: true, exitPreview: vi.fn() }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => preview }));

import PreviewBanner from '../PreviewBanner';

const app = () => <MemoryRouter><PreviewBanner /></MemoryRouter>;
const banner = () => document.querySelector('.preview-banner');
const toasts = () => screen.queryAllByText('Read-only preview — changes are disabled.');
const refuse = () => act(() => void window.dispatchEvent(new CustomEvent('preview:blocked')));

beforeEach(() => {
  preview.isPreviewing = true;
});

describe('PreviewBanner', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  it('leaves, inert, when the preview ends', async () => {
    const { rerender } = render(app());
    expect(banner()).not.toHaveClass('preview-banner--leaving');
    preview.isPreviewing = false;
    rerender(app());
    expect(banner()).toHaveClass('preview-banner--leaving');
    expect(banner()).toHaveAttribute('inert');
    await motion.finish();
    expect(banner()).toBeNull();
  });

  it("sits below a dialog, whose title and close button are at the window's top in a drawer", () => {
    render(app());
    expect(cssRules('.preview-banner')[0].getPropertyValue('z-index')).toBe('var(--gt-z-sidebar)');
  });

  it('says once that a change was refused, however many were, and only while previewing', async () => {
    const { rerender } = render(app());
    expect(toasts()).toHaveLength(0);
    refuse();
    refuse();
    await screen.findByText('Read-only preview — changes are disabled.'); // its code loads with the first
    expect(toasts()).toHaveLength(1);
    preview.isPreviewing = false;
    rerender(app());
    expect(toasts()).toHaveLength(0);
    refuse();
    expect(toasts()).toHaveLength(0);
  });
});

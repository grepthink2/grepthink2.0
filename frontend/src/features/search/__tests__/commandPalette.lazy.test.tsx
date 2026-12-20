import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CommandPalette } from '../components/CommandPalette';
import type { SearchIndexState } from '../hooks/useSearchIndex';

// Counts loads of a module only the open dialog needs: the ranking model. The closed palette (the
// hotkey) must not load it, so the shell's first download leaves the dialog out.
const loads = vi.hoisted(() => ({ model: 0 }));
vi.mock('../searchModel', async (importOriginal) => {
  loads.model += 1;
  return importOriginal();
});
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ visibleClasses: [], setSelectedClass: vi.fn() }) }));

const index: SearchIndexState = { items: [], status: 'ready', refresh: vi.fn() };

function Host() {
  const [open, setOpen] = useState(false);
  return <CommandPalette open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} userId="me" index={index} />;
}

describe('CommandPalette loading', () => {
  it('holds the hotkey without the dialog’s code, and loads the dialog on the first ⌘K', async () => {
    render(<MemoryRouter><Host /></MemoryRouter>);
    expect(loads.model).toBe(0);
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    });
    expect(await screen.findByRole('dialog', { name: 'Search' })).toBeInTheDocument();
    expect(loads.model).toBe(1);
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveFocus());
  });
});

/** The editor with the state its page holds, for the tests that work in it. */
import { useState } from 'react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ToastStack } from '@components/Toast/Toast';
import { useToasts } from '@components/Toast/useToasts';
import { changesOf } from '../../../model/changes';
import type { Block, FormUse, Person, Team } from '../../../model/types';
import { TIDEPOOL } from '../../../model/__tests__/sample';
import { Editor, type EditorProps } from '../Editor';

export interface HostOptions {
  use?: FormUse;
  published?: Block[] | null;
  answers?: Record<string, number>;
  team?: Team | null;
  people?: Person[];
  open?: string | null;
  seen?: string[];
  unit?: EditorProps['unit'];
}

export const TEAM: Team = { id: 'p-1', name: 'Tidepool', members: TIDEPOOL };

export function renderEditor(start: Block[], options: HostOptions = {}) {
  const latest = { blocks: start };
  const onRemoveAnswered = vi.fn<(block: Block) => void>();
  const { use = 'final_review', published = null, answers = {}, team = TEAM, people = team?.members ?? [] } = options;
  function Host() {
    const [blocks, setBlocks] = useState(start);
    const [openId, setOpenId] = useState<string | null>(options.open ?? null);
    const [seen, setSeen] = useState<ReadonlySet<string>>(new Set(options.seen));
    const { toasts, push, dismiss } = useToasts();
    latest.blocks = blocks;
    return (
      <>
        <Editor
          use={use}
          blocks={blocks}
          setBlocks={setBlocks}
          getBlocks={() => latest.blocks}
          team={team}
          people={people}
          published={published}
          changes={changesOf(published, blocks, answers)}
          answersByBlock={answers}
          unit={options.unit}
          openId={openId}
          setOpenId={setOpenId}
          seen={seen}
          setSeen={setSeen}
          toasts={{ push, dismiss }}
          evidence={{}}
          rail={<p>Facts</p>}
          onRemoveAnswered={onRemoveAnswered}
        />
        <button type="button">Elsewhere</button>
        <ToastStack toasts={toasts} onDismiss={dismiss} />
      </>
    );
  }
  const view = render(<MemoryRouter><Host /></MemoryRouter>);
  return {
    ...view,
    user: userEvent.setup(),
    onRemoveAnswered,
    blocks: () => latest.blocks,
    ids: () => latest.blocks.map((b) => b.id),
    said: () => view.container.querySelector('.fb-editor > [role="status"]')?.textContent,
    row: (id: string) => view.container.querySelector(`[data-block-id="${id}"]`) as HTMLElement,
  };
}

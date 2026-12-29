import { useState } from 'react';
import { Info, Plus } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Menu, MenuItem } from '@components/Menu/Menu';
import { Popover } from '@components/Popover/Popover';
import { KIND_ABOUT, KIND_ICON, KIND_LABEL } from '../../model/labels';
import { LIMITS } from '../../model/limits';
import type { BlockKind, FormUse } from '../../model/types';

export const FULL = `${LIMITS.blocks} blocks is the most a form can have.`;

const KINDS = Object.keys(KIND_LABEL) as BlockKind[];

export interface AddMenuProps {
  use: FormUse;
  onAdd: (kind: BlockKind) => void;
  /** The form has all the blocks it can. */
  full?: boolean;
  label?: string;
  variant?: 'ghost' | 'outline';
  /** False inside a Section: a Section is added at the form's end, or between two blocks. */
  sections?: boolean;
}

/** The kinds of block, from a button. */
export function AddMenu({ use, onAdd, full = false, label = 'Add a block', variant = 'outline', sections = true }: AddMenuProps) {
  const [open, setOpen] = useState(false);
  if (full) return <p className="fb-full"><Info size={16} aria-hidden="true" /> {FULL} Delete one to add another.</p>;
  const kinds = KINDS.filter((k) => (sections || k !== 'section') && (use === 'final_review' || k !== 'evidence'));
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      padded={false}
      className="fb-kinds"
      anchor={(
        <Button size="sm" variant={variant} iconLeft={<Plus size={14} aria-hidden="true" />} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          {label}
        </Button>
      )}
    >
      <Menu ariaLabel="Kinds of block" autoFocus>
        {kinds.map((kind) => {
          const Icon = KIND_ICON[kind];
          return (
            <MenuItem
              key={kind}
              icon={<Icon size={16} aria-hidden="true" />}
              description={KIND_ABOUT[kind]}
              onSelect={() => {
                setOpen(false);
                onAdd(kind);
              }}
            >
              {KIND_LABEL[kind]}
            </MenuItem>
          );
        })}
      </Menu>
    </Popover>
  );
}

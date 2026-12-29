import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Menu, MenuItem } from '@components/Menu/Menu';
import { Popover } from '@components/Popover/Popover';
import { ROLE_LABEL, ROLES } from '../../model/labels';
import type { Role } from '../../model/types';

export interface AnsweredByProps {
  value: Role[];
  onChange: (roles: Role[]) => void;
  label?: string;
  /** What the button says when `value` is empty: the questions of a Section that differ. */
  empty?: string;
}

/** Who answers: one, two or all three. The last one cannot be taken off. */
export function AnsweredBy({ value, onChange, label = 'Answered by', empty = '' }: AnsweredByProps) {
  const [open, setOpen] = useState(false);
  const names = ROLES.filter((r) => value.includes(r)).map((r) => ROLE_LABEL[r]).join(', ') || empty;
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      padded={false}
      anchor={(
        <Button
          size="sm"
          variant="outline"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`${label}: ${names}`}
          iconRight={<ChevronDown size={14} aria-hidden="true" />}
          onClick={() => setOpen(!open)}
        >
          {names}
        </Button>
      )}
    >
      <Menu ariaLabel={label} autoFocus>
        {ROLES.map((r) => (
          <MenuItem
            key={r}
            checked={value.includes(r)}
            disabled={value.length === 1 && value[0] === r}
            onSelect={() => onChange(ROLES.filter((x) => (x === r ? !value.includes(r) : value.includes(x))))}
          >
            {ROLE_LABEL[r]}
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}

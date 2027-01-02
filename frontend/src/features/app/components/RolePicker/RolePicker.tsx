import React, { useRef, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { FilterChipGroup } from '@/components/FilterChip/FilterChipGroup';
import { Input } from '@/components/Input/Input';
import { Tag } from '@/components/Tag/Tag';
import { addTypedRole, isListedRole, MAX_ROLES, ROLE_LABEL_MAX, ROLE_OPTIONS } from '../../lookingForRoles';
import './RolePicker.scss';

interface RolePickerProps {
  /** The chosen roles, as a project stores them: a listed role's id, or a typed label. */
  roles: string[];
  onChange: (roles: string[]) => void;
}

/**
 * The "Looking for" panel, on Create Project and in the edit dialog: the listed roles as toggles, then
 * your own labels, each with a ×, and the field that adds one. At the limit only a chosen role can be
 * pressed, and the count says why. The heading is the page's.
 */
const RolePicker: React.FC<RolePickerProps> = ({ roles, onChange }) => {
  const [typed, setTyped] = useState('');
  /** Why the last label was refused. `time` makes the same words a new alert, so they are said again. */
  const [refusal, setRefusal] = useState<{ words: string; time: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const full = roles.length >= MAX_ROLES;
  const own = [...new Set(roles.filter((role) => !isListedRole(role)))];

  const add = () => {
    inputRef.current?.focus();
    if (!typed.trim()) return;
    const result = addTypedRole(roles, typed);
    if ('error' in result) {
      setRefusal((last) => ({ words: result.error, time: (last?.time ?? 0) + 1 }));
      return;
    }
    setRefusal(null);
    setTyped('');
    if (result.roles !== roles) onChange(result.roles);
  };

  const remove = (role: string) => {
    onChange(roles.filter((other) => other !== role));
    setRefusal(null);
    inputRef.current?.focus(); // the × goes with its label
  };

  return (
    <div className="role-picker">
      <FilterChipGroup
        ariaLabel="Looking for"
        size="sm"
        value={roles}
        onChange={(next) => {
          onChange(next);
          setRefusal(null);
        }}
        options={ROLE_OPTIONS.map(({ id, label, Icon }) => ({
          value: id,
          label,
          icon: <Icon size={14} />,
          disabled: full && !roles.includes(id),
        }))}
      />
      {own.length > 0 && (
        <ul className="role-picker__own" aria-label="Your own roles">
          {own.map((role) => (
            <li key={role}>
              <Tag tone="green" onRemove={() => remove(role)}>{role}</Tag>
            </li>
          ))}
        </ul>
      )}
      <p className="role-picker__count" role="status">
        {roles.length > 0 && `${roles.length} of ${MAX_ROLES} chosen${full ? '. Remove one to add another.' : ''}`}
      </p>
      <Input
        ref={inputRef}
        label="Add your own"
        value={typed}
        maxLength={ROLE_LABEL_MAX}
        autoComplete="off"
        error={refusal && <span key={refusal.time} role="alert">{refusal.words}</span>}
        onChange={(e) => {
          setTyped(e.target.value);
          setRefusal(null);
        }}
        onKeyDown={(e) => {
          // An Enter that ends an input method's composition is not ours.
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          add();
        }}
        action={<Button size="sm" variant="ghost" onClick={add} aria-label="Add your own role">Add</Button>}
      />
    </div>
  );
};

export default RolePicker;

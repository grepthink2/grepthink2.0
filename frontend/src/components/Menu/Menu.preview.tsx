import { useState } from 'react';
import { Heading, Info, Link, ListChecks, LogOut, MoreHorizontal, Pencil, Plus, Settings, Trash2 } from 'lucide-react';
import type { PreviewMeta } from '@components/previewMeta';
import { Badge } from '@components/Badge/Badge';
import { IconButton } from '@components/IconButton/IconButton';
import { Popover } from '@components/Popover/Popover';
import { Menu, MenuGroup, MenuItem, MenuSeparator } from './Menu';

export const meta: PreviewMeta = { group: 'Feedback', height: 500, expects: '[role="menu"]' };

const SCHOOLS = [
  { id: 'ucsc', name: 'UC Santa Cruz' },
  { id: 'sjsu', name: 'San José State' },
];
const act = () => {};

export default function MenuPreview() {
  const [open, setOpen] = useState(true);
  const [profileOpen, setProfileOpen] = useState(true);
  const [addOpen, setAddOpen] = useState(true);
  const [current, setCurrent] = useState('ucsc');
  const close = () => setOpen(false);
  return (
    <div className="ds-stack" style={{ gap: 220 }}>
      <div className="ds-row" style={{ alignItems: 'flex-start', gap: 260 }}>
        <Popover
          open={open}
          onClose={close}
          padded={false}
          anchor={<IconButton ariaLabel="Task actions" onClick={() => setOpen(!open)}><MoreHorizontal size={16} /></IconButton>}
        >
          <Menu onClose={close} ariaLabel="Task actions">
            <MenuItem icon={<Pencil size={16} />} onSelect={act}>Edit</MenuItem>
            <MenuItem icon={<Link size={16} />} shortcut="⌘C" onSelect={act}>Copy link</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={16} />} destructive onSelect={act}>Delete</MenuItem>
          </Menu>
        </Popover>
        <Popover
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          padded={false}
          anchor={<IconButton ariaLabel="Profile menu" onClick={() => setProfileOpen(!profileOpen)}><Settings size={16} /></IconButton>}
        >
          <Menu onClose={() => setProfileOpen(false)} ariaLabel="Profile">
            <MenuGroup label="School">
              {SCHOOLS.map((s) => (
                <MenuItem key={s.id} radio checked={s.id === current} onSelect={() => setCurrent(s.id)}>{s.name}</MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
            <MenuItem icon={<Info size={16} />} trailing={<Badge status="release.new" size="sm" aria-hidden="true" />} onSelect={act}>
              What's new
            </MenuItem>
            <MenuItem icon={<LogOut size={16} />} destructive onSelect={act}>Log out</MenuItem>
          </Menu>
        </Popover>
      </div>
      <Popover
        open={addOpen}
        onClose={() => setAddOpen(false)}
        padded={false}
        anchor={<IconButton ariaLabel="Add a block" onClick={() => setAddOpen(!addOpen)}><Plus size={16} /></IconButton>}
      >
        <Menu onClose={() => setAddOpen(false)} ariaLabel="Add a block">
          <MenuItem icon={<Heading size={16} />} description="A title over the questions below it" onSelect={act}>Section</MenuItem>
          <MenuItem icon={<ListChecks size={16} />} description="One answer from a list you write, or several when you let them" onSelect={act}>Choice</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Link size={16} />} onSelect={act}>Paste questions</MenuItem>
        </Menu>
      </Popover>
    </div>
  );
}

import { useState } from 'react';
import { ListFilter } from 'lucide-react';
import type { PreviewMeta } from '@components/previewMeta';
import { Dropdown } from './Dropdown';

export const meta: PreviewMeta = { group: 'Primitives', height: 300, expects: '[role="menu"]' };

const STATUSES = [
  { value: 'all', label: 'All students' },
  { value: 'enrolled', label: 'Enrolled' },
  { value: 'waitlisted', label: 'Waitlisted' },
  { value: 'dropped', label: 'Dropped' },
];
const SIZES = [{ value: '10', label: '10' }, { value: '25', label: '25' }, { value: '50', label: '50' }];

export default function DropdownPreview() {
  const [status, setStatus] = useState('all');
  const [size, setSize] = useState('25');
  return (
    <div className="ds-row" style={{ alignItems: 'flex-start', gap: 48 }}>
      <section className="ds-section">
        <p className="ds-caption">With an icon</p>
        <Dropdown defaultOpen label="Course status" icon={<ListFilter size={15} />} value={status} onChange={setStatus} options={STATUSES} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">Compact</p>
        <Dropdown label="Rows per page" compact value={size} onChange={setSize} options={SIZES} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">Disabled</p>
        <Dropdown label="Term" disabled value="f26" options={[{ value: 'f26', label: 'Fall 2026' }]} />
      </section>
    </div>
  );
}

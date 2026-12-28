import React, { useState, useMemo, type Ref } from 'react';
import { Users, TrendingUp, Zap } from 'lucide-react';
import { Table, type TableColumn } from '@/components/Table/Table';
import type { RankedStaffingProject, StaffingSortKey, SortDir } from './assignTypes';
import './StaffingTable.scss';

interface StaffingTableProps {
  projects: RankedStaffingProject[];
  /** Skeleton rows under the headers. The table, and its sort, stay while a class is read again. */
  loading?: boolean;
  onAddSeat: (projectId: string) => void;
  onRemoveSeat: (projectId: string) => void;
  ref?: Ref<HTMLDivElement>;
}

/** Rank columns, where 1 is the most wanted project: they sort best first, ascending. */
const RANK_KEYS: ReadonlySet<StaffingSortKey> = new Set(['bRank', 'dRank', 'sRank', 'sumRanks', 'totalRank']);

const withIcon = (icon: React.ReactNode, label: string) => (
  <span className="staffing-table__label">{icon}{label}</span>
);

const metric = (key: 'breadth' | 'depth' | 'sumRanks', label: React.ReactNode): TableColumn<RankedStaffingProject> => ({
  key,
  label,
  sortable: true,
  className: 'staffing-table__center staffing-table__metric',
});

const rank = (key: 'bRank' | 'dRank' | 'sRank' | 'totalRank', label: string): TableColumn<RankedStaffingProject> => ({
  key,
  label,
  sortable: true,
  className: 'staffing-table__center',
  render: (project) => (
    <span className={`staffing-table__rank-pill staffing-table__rank-pill--${key === 'totalRank' ? 'total' : 'muted'}`}>
      {project[key]}
    </span>
  ),
});

const StaffingTable: React.FC<StaffingTableProps> = ({ projects, loading = false, onAddSeat, onRemoveSeat, ref }) => {
  // The server's order: total rank ascending, the most desirable project first.
  const [sortKey, setSortKey] = useState<StaffingSortKey>('totalRank');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const handleSort = (key: StaffingSortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      // A rank column starts ascending (rank 1 first); the others start
      // descending (the highest breadth, depth or strength first).
      setSortDir(RANK_KEYS.has(key) ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => [...projects].sort((a, b) => {
    if (sortKey === 'name') {
      const aVal = a.name.toLowerCase();
      const bVal = b.name.toLowerCase();
      if (sortDir === 'asc') return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
      return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
    }

    const getVal = (p: RankedStaffingProject): number => {
      switch (sortKey) {
        case 'breadth':   return p.breadth;
        case 'depth':     return p.depth;
        case 'strength':  return p.strength;
        case 'bRank':     return p.bRank;
        case 'dRank':     return p.dRank;
        case 'sRank':     return p.sRank;
        case 'sumRanks':  return p.sumRanks;
        case 'totalRank': return p.totalRank;
        default:          return 0;
      }
    };

    const diff = getVal(a) - getVal(b);
    return sortDir === 'asc' ? diff : -diff;
  }), [projects, sortKey, sortDir]);

  const columns: TableColumn<RankedStaffingProject>[] = [
    { key: 'name', label: 'Project name', sortable: true, rowHeader: true, className: 'staffing-table__name' },
    {
      key: 'seats',
      label: 'Seats',
      className: 'staffing-table__center',
      render: (project) => (
        <div className="staffing-table__stepper">
          <button
            className="staffing-table__step-btn staffing-table__step-btn--minus"
            onClick={() => onRemoveSeat(project.id)}
            aria-label={`Remove seat from ${project.name}`}
          >
            −
          </button>
          <span className="staffing-table__seat-count">{project.totalSeats}</span>
          <button
            className="staffing-table__step-btn staffing-table__step-btn--plus"
            onClick={() => onAddSeat(project.id)}
            aria-label={`Add seat to ${project.name}`}
          >
            +
          </button>
        </div>
      ),
    },
    metric('breadth', withIcon(<Users size={13} />, 'Breadth')),
    metric('depth', withIcon(<TrendingUp size={13} />, 'Depth')),
    {
      key: 'strength',
      label: withIcon(<Zap size={13} />, 'Strength'),
      sortable: true,
      className: 'staffing-table__center staffing-table__metric',
      render: (project) => project.strength.toFixed(2),
    },
    rank('bRank', 'B rank'),
    rank('dRank', 'D rank'),
    rank('sRank', 'S rank'),
    metric('sumRanks', 'Sum'),
    rank('totalRank', 'Total rank'),
  ];

  return (
    <Table
      ref={ref}
      className="staffing-table"
      caption="Projects by rank, with their seats"
      columns={columns}
      rows={sorted}
      loading={loading}
      skeletonRows={5}
      emptyText="No projects in this class yet."
      sort={{ key: sortKey, dir: sortDir }}
      onSort={(next) => handleSort(next.key as StaffingSortKey)}
    />
  );
};

export default StaffingTable;

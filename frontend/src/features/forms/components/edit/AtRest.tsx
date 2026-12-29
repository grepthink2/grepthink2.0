import { useState } from 'react';
import { Copy, GraduationCap, MoreHorizontal, Trash2 } from 'lucide-react';
import { Card } from '@components/Card/Card';
import { IconButton } from '@components/IconButton/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@components/Menu/Menu';
import { Popover } from '@components/Popover/Popover';
import { isQuestion, nameOf, summary } from '../../model/blocks';
import { KIND_LABEL } from '../../model/labels';
import type { Block, EvidenceMap, FormUse, Person } from '../../model/types';
import { AnswerInput } from '../read/AnswerInput';
import { EvidenceCard } from '../read/EvidenceCard';
import { Md } from '../read/Md';
import { Marks, type MarksProps } from './Marks';

const NO_VALUES = {};

export interface AtRestProps extends MarksProps {
  block: Block;
  use: FormUse;
  teamName: string;
  people: Person[];
  /** There is a team, of the one person who answers. */
  alone: boolean;
  evidence: EvidenceMap;
  onOpen: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function MoreMenu({ name, onDuplicate, onDelete }: { name: string } & Pick<AtRestProps, 'onDuplicate' | 'onDelete'>) {
  const [open, setOpen] = useState(false);
  const label = `Actions for ${name}`;
  return (
    <span className="fb-block__more">
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        align="end"
        padded={false}
        anchor={(
          <IconButton size="sm" ariaLabel={label} tooltip={false} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            <MoreHorizontal size={16} aria-hidden="true" />
          </IconButton>
        )}
      >
        <Menu ariaLabel={label} autoFocus>
          <MenuItem icon={<Copy size={16} aria-hidden="true" />} onSelect={() => { setOpen(false); onDuplicate(); }}>Duplicate</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={16} aria-hidden="true" />} destructive onSelect={() => { setOpen(false); onDelete(); }}>Delete</MenuItem>
        </Menu>
      </Popover>
    </span>
  );
}

/** What the block's reader will meet. */
function Reads({ block, teamName, people, alone, evidence }: Pick<AtRestProps, 'block' | 'teamName' | 'people' | 'alone' | 'evidence'>) {
  if (block.kind === 'section') return <Md>{block.intro_md}</Md>;
  if (block.kind === 'text') return <Md>{block.body_md.trim() ? block.body_md : 'Nothing written yet.'}</Md>;
  if (block.kind === 'evidence') return <EvidenceCard source={block.source} data={evidence[block.source]} teamName={teamName} people={people} />;
  return (
    <>
      <Md>{block.guidelines_md}</Md>
      {block.asked === 'each_member' && !people.length
        ? <p className="fb-what">{alone ? `An answer for each teammate. ${teamName} has one person.` : 'An answer for each student, once the class has a team.'}</p>
        : <AnswerInput block={block} people={people} values={NO_VALUES} />}
      {block.team_note_md?.trim() ? (
        <div className="fb-note">
          <GraduationCap size={16} aria-hidden="true" />
          <div><span className="fb-label">For the team</span><Md>{block.team_note_md}</Md></div>
        </div>
      ) : null}
    </>
  );
}

/** A block at rest: what its reader will meet, drawn inert. The whole of it is one button, which opens it. */
export function AtRest({ block, use, teamName, people, alone, evidence, onOpen, onDuplicate, onDelete, ...marks }: AtRestProps) {
  const section = block.kind === 'section';
  const blank = section ? !block.title.trim() : isQuestion(block) && !block.question.trim();
  const title = section || isQuestion(block) ? nameOf(block) : KIND_LABEL[block.kind];
  return (
    <Card
      bordered
      divided={false}
      className={`fb-block fb-block--${block.kind}${marks.error ? ' fb-block--error' : ''}`}
      titleAs={section ? 'h3' : 'h4'}
      onClick={onOpen}
      title={<span className={blank ? 'fb-blank' : undefined}><span className="gt-visually-hidden">Edit</span>{' '}{title}</span>}
      subtitle={isQuestion(block) ? <span className="fb-what">{summary(block, use)}</span> : undefined}
      actions={<><Marks {...marks} /><MoreMenu name={nameOf(block)} onDuplicate={onDuplicate} onDelete={onDelete} /></>}
    >
      <div inert className="fb-block__reads">
        <Reads block={block} teamName={teamName} people={people} alone={alone} evidence={evidence} />
      </div>
    </Card>
  );
}

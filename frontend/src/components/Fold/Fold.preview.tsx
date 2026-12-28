import { useRef, useState } from 'react';
import type { PreviewMeta } from '@components/previewMeta';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { OrderControls } from '@components/OrderControls/OrderControls';
import { Skeleton } from '@components/Skeleton/Skeleton';
import { useReorder } from '@components/hooks/useReorder';
import { useStagger } from '@components/hooks/useStagger';
import { Fold, FoldList } from './Fold';

export const meta: PreviewMeta = { group: 'Display', height: 860 };

interface Member { id: string; name: string }
const PEOPLE: Member[] = [
  { id: 'ana', name: 'Ana Ruiz' },
  { id: 'ben', name: 'Ben Okafor' },
  { id: 'chloe', name: 'Chloe Tran' },
  { id: 'dev', name: 'Dev Patel' },
];

function Arrivals() {
  const [ready, setReady] = useState(true);
  const [visit, setVisit] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useStagger(listRef, ready, { arrivalKey: String(visit) });
  const load = () => {
    setReady(false);
    setVisit(visit + 1);
    window.setTimeout(() => setReady(true), 500);
  };
  return (
    <>
      <div className="ds-row"><Button variant="outline" size="sm" onClick={load}>Load the list</Button></div>
      {ready
        ? <div ref={listRef}>{PEOPLE.map((person) => <div key={person.id} style={{ height: 28 }}>{person.name}</div>)}</div>
        : <div style={{ height: 28 * PEOPLE.length }}><Skeleton width={160} /></div>}
    </>
  );
}

function Order() {
  const [stories, setStories] = useState(['GT-12 Sign in', 'GT-15 Roster', 'GT-18 Search']);
  const [moved, setMoved] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  useReorder(boardRef, { order: stories.join('|'), moved });
  const move = (index: number, direction: 'up' | 'down') => {
    const next = stories.slice();
    const [story] = next.splice(index, 1);
    next.splice(direction === 'up' ? index - 1 : index + 1, 0, story);
    setStories(next);
    setMoved(story);
  };
  return (
    <div ref={boardRef}>
      {stories.map((story, i) => (
        <div key={story} data-reorder-id={story} className="ds-row" style={{ alignItems: 'center', padding: 6 }}>
          <OrderControls name={story} first={i === 0} last={i === stories.length - 1} onMove={(direction) => move(i, direction)} grip={false} />
          {story}
        </div>
      ))}
    </div>
  );
}

export default function FoldPreview() {
  const [open, setOpen] = useState(true);
  const [members, setMembers] = useState(PEOPLE.slice(0, 2));
  const next = PEOPLE.find((person) => !members.includes(person));
  const add = () => next && setMembers([...members, next]);
  const remove = (id: string) => setMembers(members.filter((member) => member.id !== id));
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">Fold: the space above the note is inside it, so it goes with it</p>
        <div className="ds-row">
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>Meeting notes</Button>
        </div>
        <Fold open={open}>
          <div style={{ paddingTop: 12 }}>
            <Card>Demo on Friday. Ben brings the test plan.</Card>
          </div>
        </Fold>
      </section>
      <section className="ds-section">
        <p className="ds-caption">FoldList: rows that come and go</p>
        <FoldList
          as="div"
          items={members}
          itemKey={(member) => member.id}
          empty="No members yet."
          renderItem={(member) => (
            <div className="ds-row" style={{ alignItems: 'center', paddingBottom: 8 }}>
              {member.name}
              <Button variant="outline" size="sm" onClick={() => remove(member.id)}>Remove</Button>
            </div>
          )}
        />
        <div className="ds-row"><Button size="sm" disabled={!next} onClick={add}>Add a member</Button></div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">useStagger: a list arriving, once</p>
        <Arrivals />
      </section>
      <section className="ds-section">
        <p className="ds-caption">useReorder: the neighbours glide, and the moved one settles last, ringed</p>
        <Order />
      </section>
    </div>
  );
}

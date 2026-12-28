import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Drawer } from '@components/Drawer/Drawer';
import { Scene } from '@components/Scene/Scene';
import type { DrawnScene, Guide } from '../guideTypes';
import { StepText } from './StepText';

interface GuidePlayerProps {
  guide: Guide;
  scenes: Record<string, DrawnScene>;
  /** The step on show, from 0, and one the guide has. */
  step: number;
  open: boolean;
  onStep: (step: number) => void;
  /** Done, the ×, Esc and the scrim. */
  onClose: () => void;
  /** "Take me there". */
  onGo: () => void;
}

/**
 * An opened guide, one step at a time: the sentence, then its scene, in the kit's Drawer.
 *
 * Next and Back are the foot, and nothing else is. "Take me there" stands under the picture of the place it opens; on
 * the last step it becomes the primary button, and Done, in Next's place, the outline one.
 *
 * Right and Left arrows change the step too. Focus goes to each new sentence, which begins, for a screen reader, with
 * its position. The guide and its step stay on show while the drawer leaves, so the caller keeps passing them.
 */
export function GuidePlayer({ guide, scenes, step, open, onStep, onClose, onGo }: GuidePlayerProps) {
  const sentence = useRef<HTMLParagraphElement>(null);
  // Which way the reader went, worked out as the new step arrives: the address changes a moment after the press, and
  // until then the old step must not move. A guide that has just opened came from neither side.
  const [seen, setSeen] = useState({ open, step });
  const [turn, setTurn] = useState<'next' | 'back'>();
  if (seen.open !== open || seen.step !== step) {
    setSeen({ open, step });
    if (open) setTurn(seen.open ? (step > seen.step ? 'next' : 'back') : undefined);
  }

  // The Drawer places the focus as it opens.
  useEffect(() => {
    if (turn) sentence.current?.focus({ preventScroll: true });
  }, [step, turn]);

  const count = guide.steps.length;
  const last = step === count - 1;
  const current = guide.steps[step];
  const drawn = scenes[current.scene];

  const go = (to: number) => {
    if (to >= 0 && to < count) onStep(to);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    go(event.key === 'ArrowRight' ? step + 1 : step - 1);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={guide.title}
      width={560}
      initialFocusRef={sentence}
      onKeyDown={onKeyDown}
      className="gt-guide-player"
      footer={(
        <div className="gt-guide-player__foot">
          {/* Hidden, not gone, so that Next never moves. */}
          <Button variant="outline" onClick={() => go(step - 1)} style={step === 0 ? { visibility: 'hidden' } : undefined}>
            Back
          </Button>
          {last
            ? <Button key="done" variant="outline" onClick={onClose}>Done</Button>
            : <Button key="next" onClick={() => go(step + 1)}>Next</Button>}
        </div>
      )}
    >
      <div className="gt-guide-player__where">
        <span className="gt-guide-player__marks" aria-hidden="true">
          {guide.steps.map((_, i) => (
            <span key={i} className={`gt-guide-player__mark${i <= step ? ' gt-guide-player__mark--on' : ''}`} />
          ))}
        </span>
        <span className="gt-guide-player__count" aria-hidden="true">{step + 1} of {count}</span>
        {current.only && <Badge projectRole="scrum master" size="sm">{current.only}</Badge>}
      </div>
      <p
        key={step}
        ref={sentence}
        tabIndex={-1}
        className={`gt-guide-player__sentence${turn ? ` gt-guide-player__sentence--${turn}` : ''}`}
      >
        <span className="gt-visually-hidden">
          Step {step + 1} of {count}. {current.only && `${current.only}. `}
        </span>
        <StepText text={current.text} />
      </p>
      {drawn && (
        <Scene place={drawn.place} spotlight={drawn.spotlight} anchor={drawn.anchor} sceneKey={String(step)} turn={turn}>
          {drawn.draw()}
        </Scene>
      )}
      <div className="gt-guide-player__go">
        <Button variant={last ? 'primary' : 'outline'} onClick={onGo} iconRight={<ArrowRight size={16} />}>
          Take me there<span className="gt-visually-hidden">: {guide.open.label}</span>
        </Button>
      </div>
    </Drawer>
  );
}

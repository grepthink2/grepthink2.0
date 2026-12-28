import React from 'react';
import { Badge, Button, Drawer, Icon } from '@gt/kit';
import { Scene } from './Scene.jsx';

/** "Press **Start** now" as text with the control's name in <strong>. */
export function StepText({ text }) {
  return text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

/**
 * GuidePlayer — an opened guide, one step at a time: the sentence, then its scene. In the kit's Drawer.
 *
 * Next and Back are the drawer's foot and nothing else is. "Take me there" is not in the foot: it stands under the
 * picture of the place it opens. On the last step it takes the primary look, and Done, in Next's place, steps down.
 *
 * Right and Left arrows move between steps. On a change of step focus goes to the new sentence, which begins, for a
 * screen reader, with its position. The Drawer gives focus back to the card when the guide closes.
 */
export function GuidePlayer({ guide, step = 0, onStep, onClose, onGo, scenes, open = true, still = false, portal = true }) {
  const sentence = React.useRef(null);
  const [turn, setTurn] = React.useState(null);
  const count = guide.steps.length;
  const at = Math.min(Math.max(step, 0), count - 1);
  const last = at === count - 1;
  const current = guide.steps[at];
  const drawn = scenes[current.scene];

  const go = (to) => {
    if (to < 0 || to >= count || to === at) return;
    setTurn(to > at ? 'next' : 'back');
    onStep(to);
  };

  React.useEffect(() => { if (turn) sentence.current?.focus({ preventScroll: true }); }, [at]);

  const onKeyDown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={guide.title}
      width={560}
      portal={portal}
      initialFocusRef={sentence}
      onKeyDown={onKeyDown}
      className="gt-guide-player"
      footer={(
        <div className="gt-guide-player__foot">
          <Button variant="outline" className="gt-guide-player__back" onClick={() => go(at - 1)} style={at === 0 ? { visibility: 'hidden' } : undefined}>Back</Button>
          {last
            ? <Button variant="outline" className="gt-guide-player__next" onClick={onClose}>Done</Button>
            : <Button className="gt-guide-player__next" onClick={() => go(at + 1)}>Next</Button>}
        </div>
      )}
    >
      <div className="gt-guide-player__where">
        <span className="gt-guide-player__marks" aria-hidden="true">
          {guide.steps.map((s, i) => <span key={s.scene} className={`gt-guide-player__mark${i <= at ? ' gt-guide-player__mark--on' : ''}`} />)}
        </span>
        <span className="gt-guide-player__count" aria-hidden="true">{at + 1} of {count}</span>
        {current.only ? <Badge projectRole="scrum master" size="sm">{current.only}</Badge> : null}
      </div>
      <p key={current.scene} ref={sentence} tabIndex={-1} className={`gt-guide-player__sentence${turn && !still ? ` gt-guide-player__sentence--${turn}` : ''}`}>
        <span className="gt-visually-hidden">Step {at + 1} of {count}. {current.only ? `${current.only}. ` : ''}</span>
        <StepText text={current.text} />
      </p>
      <Scene place={drawn.place} spotlight={drawn.spotlight} anchor={drawn.anchor} sceneKey={current.scene} turn={turn} still={still}>
        {drawn.draw()}
      </Scene>
      <div className="gt-guide-player__go">
        <Button variant={last ? 'primary' : 'outline'} onClick={onGo} iconRight={<Icon name="ArrowRight" size={16} aria-hidden="true" />}>
          Take me there<span className="gt-visually-hidden">: {guide.open.label}</span>
        </Button>
      </div>
    </Drawer>
  );
}

import { useState } from 'react';
import { useInView } from '../../hooks/useInView';
import { useMediaQuery } from '../../scroll/useMediaQuery';
import AccountScene from '../scenes/AccountScene';
import BuildScene from '../scenes/BuildScene';
import ObserveScene from '../scenes/ObserveScene';
import AccountSpotlight from './AccountSpotlight';
import BuildSpotlight from './BuildSpotlight';
import ObserveSpotlight from './ObserveSpotlight';
import './Trio.scss';

/** Where the three texts share one stage: wide enough for two columns, tall enough for the stage, motion allowed. */
export const PINNED_QUERY = '(min-width: 1080px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)';

const SCENES = [
  { step: 'Progress', stageClassName: 'observe-stage', Scene: ObserveScene },
  { step: 'Reviews', stageClassName: 'account-stage', Scene: AccountScene },
  { step: 'Connector', stageClassName: 'build-stage', Scene: BuildScene },
];

interface TrioProps {
  /** The text the reader is at: 0 Observe, 1 Account, 2 Build. */
  current: 0 | 1 | 2;
}

/**
 * Observe, Account and Build. Where they can pin, their three texts scroll past one stage that stays and shows
 * the current text's scene; everywhere else they are three ordinary bands, each with its own.
 */
export default function Trio({ current }: TrioProps) {
  const pinned = useMediaQuery(PINNED_QUERY);
  const [pinnedAtFirst] = useState(pinned);
  const [changed, setChanged] = useState(false);
  if (pinned !== pinnedAtFirst && !changed) setChanged(true);

  // The three keep their places in the tree in both layouts, so a change of layout remounts none of them and
  // what has arrived stays arrived.
  const layout = pinned ? 'caption' : 'band';
  return (
    <div className={pinned ? 'trio trio--pinned' : 'trio'}>
      <ObserveSpotlight layout={layout} />
      <AccountSpotlight layout={layout} />
      <BuildSpotlight layout={layout} />
      {pinned && <TrioStage current={current} still={changed} />}
    </div>
  );
}

interface TrioStageProps extends TrioProps {
  /** Everything is in its place from the first frame: the reader may have seen these scenes in the other layout. */
  still: boolean;
}

/** The shared stage. It arrives once; after that it changes scene in whole steps. Decoration: hidden and inert. */
function TrioStage({ current, still }: TrioStageProps) {
  const [ref, { seen }] = useInView<HTMLDivElement>();
  const arrived = seen || still;

  // A scene has been shown once it was the current one on a stage in view. A chart draws at that moment alone.
  const [shown, setShown] = useState<readonly number[]>([]);
  if (arrived && !shown.includes(current)) setShown([...shown, current]);

  const className = [
    'trio__stage spotlight__stage spotlight__stage--live',
    arrived && 'is-seen',
    still && 'trio__stage--still',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={className} aria-hidden="true" inert>
      {SCENES.map(({ stageClassName, Scene }, index) => (
        <div
          key={stageClassName}
          className={`trio__scene ${stageClassName}`}
          data-active={index === current || undefined}
          data-shown={shown.includes(index) || undefined}
        >
          <Scene />
        </div>
      ))}
      <ol className="trio__steps">
        {SCENES.map(({ step }, index) => (
          <li key={step} className="trio__step" data-active={index === current || undefined}>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

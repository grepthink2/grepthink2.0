import type { PreviewMeta } from '@components/previewMeta';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Scene } from '@components/Scene/Scene';
import { Slider } from '@components/Slider/Slider';
import type { SpotlightBox } from './Spotlight';

export const meta: PreviewMeta = { group: 'Display', height: 1450, expects: '.gt-spotlight' };

const noop = () => {};

/** The slider's 20px thumb. It has no element of its own, so its box is worked out from the range input. */
function thumb(world: HTMLElement): SpotlightBox | null {
  const range = world.querySelector<HTMLInputElement>('input[type="range"]');
  if (!range) return null;
  const { left, top, width, height } = range.getBoundingClientRect();
  const part = (Number(range.value) - Number(range.min)) / (Number(range.max) - Number(range.min));
  return { left: left + part * (width - 20), top: top + height / 2 - 10, width: 20, height: 20, radius: 10 };
}

const request = (
  <div style={{ alignContent: 'center', padding: 20 }}>
    <Card title="Tidepool" subtitle="3 members"><Button data-spot>Request to Join</Button></Card>
  </div>
);

export default function SpotlightPreview() {
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">Where the tag stands: beside the control, above it, below it</p>
        <div className="ds-grid">
          <Scene still place="Project page" spotlight={{ target: '[data-spot]', tag: 'Press', side: 'beside' }}>{request}</Scene>
          <Scene still place="Project page" spotlight={{ target: '[data-spot]', tag: 'Press' }}>{request}</Scene>
          <Scene still place="Project page" spotlight={{ target: '[data-spot]', tag: 'Press', side: 'bottom' }}>{request}</Scene>
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">On a field, with the tag at the far end, clear of the label; on a slider’s thumb, from a function; the ring alone</p>
        <div className="ds-grid">
          <Scene still place="Create Project" spotlight={{ target: 'input', tag: 'Type here', align: 'end' }}>
            <div style={{ alignContent: 'center', padding: 20 }}>
              <Card><Input label="Project name" value="Tidepool" onChange={noop} /></Card>
            </div>
          </Scene>
          <Scene still place="TSR 3" spotlight={{ target: thumb, tag: 'Drag', side: 'bottom' }}>
            <div style={{ alignContent: 'center', padding: 20 }}>
              <Card><Slider label="Contribution" value={30} onChange={noop} unit="%" /></Card>
            </div>
          </Scene>
          <Scene still place="Project page" spotlight={{ target: '[data-spot]' }}>{request}</Scene>
        </div>
      </section>
    </div>
  );
}

import { useState } from 'react';
import type { PreviewMeta } from '@components/previewMeta';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Scene } from './Scene';

export const meta: PreviewMeta = { group: 'Display', height: 1280, expects: '.gt-scene__stage .gt-spotlight' };

const noop = () => {};

const STEPS = [
  {
    id: 'open',
    sentence: 'Open Assignments and press Start.',
    place: 'Assignments',
    spotlight: { target: '[data-spot]', tag: 'Press', side: 'beside' },
    contents: (
      <div style={{ alignContent: 'center', padding: 20 }}>
        <Card title="TSR 3" subtitle="Tidepool" footer={<Button size="sm" data-spot style={{ marginRight: 'auto' }}>Start</Button>}>
          <Badge tone="warning">Due Soon</Badge>
        </Card>
      </div>
    ),
  },
  {
    id: 'write',
    sentence: 'Write what went well.',
    place: 'TSR 3',
    spotlight: { target: 'input', tag: 'Type here', align: 'end' },
    contents: (
      <div style={{ alignContent: 'center', padding: 20 }}>
        <Card title="Jonah Whitfield" subtitle="Scrum Master">
          <Input label="Went well" value="Kept our standups short" onChange={noop} />
        </Card>
      </div>
    ),
  },
] as const;

export default function ScenePreview() {
  const [step, setStep] = useState(0);
  const [turn, setTurn] = useState<'next' | 'back'>();
  const go = (to: number) => {
    setTurn(to > step ? 'next' : 'back');
    setStep(to);
  };
  const { id, sentence, place, spotlight, contents } = STEPS[step];
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">In a guide: the frame stays, and the contents settle from the side the reader goes to</p>
        <div style={{ maxWidth: 512 }}>
          <p>{sentence}</p>
          <Scene place={place} spotlight={spotlight} sceneKey={id} turn={turn}>
            {contents}
          </Scene>
          <div className="ds-row" style={{ marginTop: 16 }}>
            <Button variant="outline" size="sm" disabled={step === 0} onClick={() => go(step - 1)}>Back</Button>
            <Button size="sm" disabled={step === STEPS.length - 1} onClick={() => go(step + 1)}>Next</Button>
          </div>
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">Taller than the frame: the top of a dialog, and its foot</p>
        <div className="ds-grid">
          <Scene still place="Add Zoom link" anchor="top" spotlight={{ target: 'input', tag: 'Paste here', align: 'end' }}>
            <ZoomDialog />
          </Scene>
          <Scene still place="Add Zoom link" anchor="bottom" spotlight={{ target: '[data-spot]', tag: 'Press' }}>
            <ZoomDialog />
          </Scene>
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">280px wide, the narrow form; and a picture that is not a step, with no mark</p>
        <div className="ds-row" style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 280 }}>
            <Scene still place="Assignments" spotlight={{ target: '[data-spot]', tag: 'Press', side: 'beside' }}>{STEPS[0].contents}</Scene>
          </div>
          <div style={{ width: 280 }}>
            <Scene place="Assignments">{STEPS[0].contents}</Scene>
          </div>
        </div>
      </section>
    </div>
  );
}

function ZoomDialog() {
  return (
    <Modal
      open
      portal={false}
      onClose={noop}
      title="Add Zoom link"
      subtitle="Tidepool sees it on the team page"
      footer={<><Button variant="outline">Cancel</Button><Button data-spot>Save</Button></>}
    >
      <div className="ds-stack">
        <Input label="Zoom link" value="https://ucsc.zoom.us/j/5550100" onChange={noop} />
        <Input label="Note for the team" value="The waiting room opens early" onChange={noop} />
      </div>
    </Modal>
  );
}

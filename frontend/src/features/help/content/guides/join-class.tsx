import { CodeInput } from '@components/CodeInput/CodeInput';
import { Modal } from '@components/Modal/Modal';
import type { DrawnScene, Guide } from '../../guideTypes';
import { SidebarScene } from '../parts/SidebarScene';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'join-class',
  title: 'Join your class',
  outcome: 'You are in your class and can see its pages.',
  icon: 'LogIn',
  open: { dialog: 'join-class', label: 'Join Class' },
  steps: [
    { text: 'Press **Join Class**, under **Classes** in the sidebar.', scene: 'join-class-1' },
    { text: 'Type your instructor\'s 8-character code; it joins by itself.', scene: 'join-class-2' },
  ],
};

const SUBTITLE = 'Enter the 8-character class code provided by your instructor';

export const scenes: Record<string, DrawnScene> = {
  'join-class-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'Classes'", 'My Classes', 'Join Class', "title: 'Team'", "title: 'Coursework'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="student" from="Classes" to="Coursework" mark="Join Class" />,
  },
  'join-class-2': {
    place: 'Join Class',
    from: 'features/app/components/Classes/JoinClassModal.tsx',
    says: ['Join Class', SUBTITLE],
    spotlight: { target: `${SPOT} [role="group"]`, tag: 'Type here', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} variant="message" title="Join Class" subtitle={SUBTITLE} width={520}>
        {/* As wide as the eight boxes (44px, 8px between them), so that the ring closes on the last one. */}
        <div data-spot="" style={{ maxWidth: 408, margin: '0 auto', padding: '12px 0 16px' }}>
          {/* The app's boxes have no visible label. */}
          <CodeInput
            label={<span className="gt-visually-hidden">Class code</span>}
            length={8}
            value={sample.class.code.slice(0, 5)}
            onChange={noop}
          />
        </div>
      </Modal>
    ),
  },
};

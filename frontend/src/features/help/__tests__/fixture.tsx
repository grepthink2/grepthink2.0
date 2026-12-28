import type { DrawnScene, Guide, HelpContent } from '../guideTypes';

const scene = (place: string): DrawnScene => ({
  place,
  from: 'features/help/__tests__/fixture.tsx',
  says: [place],
  spotlight: { target: '[data-spot]', tag: 'Press' },
  draw: () => <button type="button" data-spot="">Drawn {place}</button>,
});

const guide = (id: string, title: string, open: Guide['open'], steps: Guide['steps']): Guide => ({
  id, title, outcome: `${title}, done.`, icon: 'LogIn', open, steps,
});

/** Made-up guides for each role, and planned ids whose guides are not written. */
export const fixture: HelpContent = {
  sets: {
    student: { start_here: ['join', 'unwritten', 'report'], more: ['chat', 'also-unwritten'] },
    ta: { start_here: ['meet'], more: [] },
    instructor: { start_here: ['create'], more: ['no-steps'] },
  },
  guides: {
    join: guide('join', 'Join your class', { dialog: 'join-class', label: 'Join Class' }, [
      { text: 'Press **Join Class** in the sidebar.', scene: 'one' },
      { text: 'Type the code.', scene: 'two' },
    ]),
    report: guide('report', 'Submit a TSR', { to: '/app/assignments', label: 'Assignments' }, [
      { text: 'Press **Start** on the TSR.', scene: 'one' },
      { text: 'Move the sliders.', scene: 'two' },
      { text: 'Rate the week.', scene: 'three', only: 'Scrum masters only' },
    ]),
    chat: guide('chat', 'Message someone', { to: '/app/messages', label: 'Messages' }, [
      { text: 'Open **Messages**.', scene: 'one' },
      { text: 'Press **New**.', scene: 'two' },
    ]),
    meet: guide('meet', 'Set your meeting', { to: '/app/ta-meetings', label: 'TA Meetings' }, [
      { text: 'Open **TA Meetings**.', scene: 'one' },
      { text: 'Press **Add**.', scene: 'two' },
    ]),
    create: guide('create', 'Create a class', { dialog: 'create-class', label: 'Create Class' }, [
      { text: 'Press **Create Class**.', scene: 'one' },
      { text: 'Name it.', scene: 'two' },
    ]),
    'no-steps': guide('no-steps', 'Not written', { to: '/app/home', label: 'Home' }, []),
  },
  scenes: { one: scene('Place one'), two: scene('Place two'), three: scene('Place three') },
};

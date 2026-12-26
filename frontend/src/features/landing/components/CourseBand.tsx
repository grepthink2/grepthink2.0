import { Link } from 'react-router-dom';
import { useInView } from '../hooks/useInView';
import { SECTION_IDS } from '../landing.config';
import './arrival.scss';
import './CourseBand.scss';

const ITEMS = [
  { title: 'Rosters', text: 'Import the class list, invite by email, or share a join code.' },
  { title: 'Team placement', text: 'Students rank the projects. You place them with their choices in front of you.' },
  { title: 'TA meetings', text: 'Give each team a TA and a weekly slot, and take attendance there.' },
  {
    title: 'Office hours and schedule',
    text: 'Weekly office hours, and one schedule for meetings, reviews and deadlines.',
  },
  { title: 'Final reviews', text: 'Give each team a second reviewer. Both TAs score the team and write notes.' },
  { title: 'Messages', text: 'Three channels for every team: its own, one with its TA, one with you.' },
];

/** The dark band: what else a course needs, and the page's main call to action. */
export default function CourseBand() {
  const [ref, { seen }] = useInView<HTMLElement>();
  return (
    <section
      id={SECTION_IDS.course}
      ref={ref}
      className={`course-band${seen ? ' is-seen' : ''}`}
      aria-labelledby="course-band-title"
    >
      <span className="course-band__sheet" aria-hidden="true" />
      <div className="course-band__inner arrives">
        <h2 id="course-band-title" className="course-band__title">
          Everything else a project course needs
        </h2>
        <ul className="course-band__items">
          {ITEMS.map(({ title, text }) => (
            <li key={title}>
              <h3 className="course-band__item-title">{title}</h3>
              <p className="course-band__item-text">{text}</p>
            </li>
          ))}
        </ul>
        <div className="course-band__actions">
          <Link to="/instructorsignup" className="course-band__primary">
            Start a class
          </Link>
          <Link to="/contact" className="course-band__secondary">
            Talk to us
          </Link>
        </div>
      </div>
    </section>
  );
}

import { useId } from 'react';
import { User } from 'lucide-react';
import { PREVIEW_MEMBERS } from './previewMembers';
import './TsrPicture.scss';

const SHARE = `${Math.floor(100 / PREVIEW_MEMBERS.length)}%`;
const TEAMMATE = PREVIEW_MEMBERS.find((member) => !member.isCurrentUser)!;

const QUESTIONS = [
  { label: 'Went well', prompt: 'What did this person do well this week?' },
  { label: 'To improve', prompt: 'What is one thing this person can improve for next week?' },
];

/**
 * A greyed-out picture of the TSR form, for a student who has no team to fill one in for: the even
 * split of the contributions, then the two questions about one teammate. Plain markup, not the form's
 * own fields, so there is nothing to click, focus or type in.
 */
export default function TsrPicture() {
  const titleId = useId();
  return (
    <aside className="tsr-picture" aria-labelledby={titleId}>
      <h2 id={titleId} className="tsr-picture__title">
        What a TSR looks like
      </h2>
      <div className="tsr-picture__card">
        <h3 className="tsr-picture__heading">Contributions</h3>
        <ul className="tsr-picture__members">
          {PREVIEW_MEMBERS.map((member) => (
            <li key={member.id}>
              <div className="tsr-picture__member">
                <span>
                  {member.name}
                  {member.isCurrentUser && ' (you)'}
                </span>
                <span>{SHARE}</span>
              </div>
              <div className="tsr-picture__track" aria-hidden="true">
                <div className="tsr-picture__share" style={{ width: SHARE }} />
              </div>
            </li>
          ))}
        </ul>

        <h3 className="tsr-picture__heading">Team Feedback</h3>
        <div className="tsr-picture__teammate">
          <span className="tsr-picture__avatar" aria-hidden="true">
            <User size={16} />
          </span>
          {TEAMMATE.name}
        </div>
        {QUESTIONS.map(({ label, prompt }) => (
          <div key={label} className="tsr-picture__question">
            <p className="tsr-picture__label">{label}</p>
            <p className="tsr-picture__box">{prompt}</p>
          </div>
        ))}
      </div>
    </aside>
  );
}

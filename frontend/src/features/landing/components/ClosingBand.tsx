import { Link } from 'react-router-dom';
import './ClosingBand.scss';

interface ClosingBandProps {
  title: string;
  text: string;
  primary: { to: string; label: string };
  secondary?: { to: string; label: string } | null;
}

/** Last call to action before the footer of the project showcase. */
export default function ClosingBand({ title, text, primary, secondary = null }: ClosingBandProps) {
  return (
    <section className="closing-band" aria-labelledby="closing-band-title">
      <div className="closing-band__inner">
        <h2 id="closing-band-title" className="closing-band__title">{title}</h2>
        <p className="closing-band__text">{text}</p>
        <div className="closing-band__actions">
          <Link to={primary.to} className="closing-band__primary">
            {primary.label}
          </Link>
          {secondary && (
            <Link to={secondary.to} className="closing-band__secondary">
              {secondary.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

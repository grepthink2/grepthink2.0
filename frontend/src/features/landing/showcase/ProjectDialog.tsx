import { useRef } from 'react';
import { Modal } from '@components/Modal/Modal';
import type { ShowcaseProject } from './showcase.config';
import './ProjectDialog.scss';

interface ProjectDialogProps {
  project: ShowcaseProject;
  open: boolean;
  onClose: () => void;
}

export default function ProjectDialog({ project, open, onClose }: ProjectDialogProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const { title, sponsor, sponsorLogo, term, course, summary, outcome, poster, team, links } = project;
  const subtitle = [sponsor, term, course].filter(Boolean).join(' · ');

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      tone="dark"
      title={title}
      subtitle={subtitle}
      bodyLabel="Project details"
      bodyRef={bodyRef}
      initialFocusRef={bodyRef}
    >
      <div className="showcase-dialog">
        {sponsor && sponsorLogo && (
          <div className="showcase-dialog__sponsor">
            <img src={sponsorLogo} alt={sponsor} />
          </div>
        )}

        {summary.length > 0 && (
          <div className="showcase-dialog__summary">
            {summary.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
        )}

        {outcome && (
          <div className="showcase-dialog__outcome">
            <h3>Outcome</h3>
            <p>{outcome}</p>
          </div>
        )}

        {poster && (
          <div className="showcase-dialog__poster">
            <a href={poster.src} target="_blank" rel="noreferrer">
              <img src={poster.src} alt={poster.alt} />
            </a>
            {poster.pdfUrl && (
              <a href={poster.pdfUrl} target="_blank" rel="noreferrer">Poster (PDF)</a>
            )}
          </div>
        )}

        {team.length > 0 && (
          <div>
            <h3>Team</h3>
            <ul className="showcase-dialog__team">
              {team.map((member) => <li key={member}>{member}</li>)}
            </ul>
          </div>
        )}

        {links.length > 0 && (
          <ul className="showcase-dialog__links">
            {links.map(({ href, label }) => (
              <li key={href}><a href={href} target="_blank" rel="noreferrer">{label}</a></li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

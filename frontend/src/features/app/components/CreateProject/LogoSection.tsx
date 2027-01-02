import React, { useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar/Avatar';
import { Button } from '@/components/Button/Button';
import { FieldShell } from '@/components/FieldShell/FieldShell';

interface LogoSectionProps {
  projectTitle: string;
  /** The picked picture's address, or null when there is none. */
  logoUrl: string | null;
  onLogoChange: (file: File | null) => void;
}

/** The project's logo as its page will show it: the picked picture, or the title's initials. */
const LogoSection: React.FC<LogoSectionProps> = ({ projectTitle, logoUrl, onLogoChange }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const pickButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file');
      return;
    }
    setError(null);
    onLogoChange(file);
  };

  return (
    <div className="create-project__section">
      <h3 className="create-project__section-title">Project Logo</h3>
      <FieldShell label="Project logo" hideLabel error={error}>
        {({ id, describedBy }) => (
          <div className="create-project__logo-row">
            <Avatar name={projectTitle.trim() || 'Project Title'} src={logoUrl ?? undefined} size="xl" square decorative />
            <div className="create-project__logo-actions">
              <Button
                ref={pickButton}
                variant="outline"
                size="sm"
                onClick={() => fileInput.current?.click()}
                aria-describedby={describedBy}
              >
                {logoUrl ? 'Change logo' : 'Upload logo'}
              </Button>
              {logoUrl && (
                <Button
                  variant="danger-ghost"
                  size="sm"
                  aria-label="Remove logo"
                  onClick={() => {
                    setError(null);
                    onLogoChange(null);
                    pickButton.current?.focus(); // this button goes with the picture
                  }}
                >
                  Remove
                </Button>
              )}
            </div>
            <input ref={fileInput} id={id} type="file" hidden accept="image/*" onChange={handlePick} />
          </div>
        )}
      </FieldShell>
    </div>
  );
};

export default LogoSection;

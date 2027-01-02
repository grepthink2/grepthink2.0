import React, { useRef, useState } from 'react';
import { Camera, FolderKanban } from 'lucide-react';
import { FieldShell } from '@/components/FieldShell/FieldShell';
import { Fold } from '@/components/Fold/Fold';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import RolePicker from '../RolePicker/RolePicker';

/** A field's error, said as it appears: Save may bring you here from another tab. */
const said = (error: string | null, time = 0) => error && <span key={time} role="alert">{error}</span>;

const UPLOAD_LABEL = <><Camera size={16} aria-hidden />Upload logo</>;
const CHANGE_LABEL = <><Camera size={16} aria-hidden />Change logo</>;

interface DetailsTabProps {
  name: string;
  onNameChange: (value: string) => void;
  nameError: string | null;
  description: string;
  onDescriptionChange: (value: string) => void;
  teamSize: string;
  onTeamSizeChange: (value: string) => void;
  teamSizeError: string | null;
  lookingFor: string[];
  onLookingForChange: (roles: string[]) => void;
  logoPreview: string | null;
  logoUrl: string | null;
  onLogoFileChange: (file: File | null) => void;
  onRemoveLogo: () => void;
}

const DetailsTab: React.FC<DetailsTabProps> = ({
  name,
  onNameChange,
  nameError,
  description,
  onDescriptionChange,
  teamSize,
  onTeamSizeChange,
  teamSizeError,
  lookingFor,
  onLookingForChange,
  logoPreview,
  logoUrl,
  onLogoFileChange,
  onRemoveLogo,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  /** How many files were refused: each one is said, though the words are the same. */
  const [refusals, setRefusals] = useState(0);
  const displayLogo = logoPreview ?? logoUrl;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFileError('Please upload an image file');
      setRefusals((n) => n + 1);
      e.target.value = '';
      return;
    }
    setFileError(null);
    onLogoFileChange(file);
    e.target.value = '';
  };

  return (
    <>
      <section className="edit-project__section">
        <h3 className="edit-project__section-title">Project Logo</h3>
        <p className="edit-project__section-hint">
          Shown on Browse Projects when set. Leave empty to use the default icon.
        </p>
        <FieldShell error={said(fileError, refusals)}>
          {({ describedBy }) => (
            <div className="edit-project__logo-row">
              <div className="edit-project__logo">
                <SwapLabel name={displayLogo ?? 'none'}>
                  {displayLogo ? (
                    <img src={displayLogo} alt="Project logo preview" className="edit-project__logo-img" />
                  ) : (
                    <FolderKanban size={28} className="edit-project__logo-icon" aria-hidden />
                  )}
                </SwapLabel>
              </div>
              <div className="edit-project__logo-actions">
                <button
                  type="button"
                  className="edit-project__logo-change"
                  onClick={() => fileInputRef.current?.click()}
                  ref={changeRef}
                  aria-describedby={describedBy}
                >
                  <SwapLabel name={displayLogo ? 'change' : 'upload'} widest={[UPLOAD_LABEL, CHANGE_LABEL]}>
                    {displayLogo ? CHANGE_LABEL : UPLOAD_LABEL}
                  </SwapLabel>
                </button>
                <Fold open={Boolean(displayLogo)}>
                  <button
                    type="button"
                    className="edit-project__logo-remove"
                    onClick={() => {
                      onRemoveLogo();
                      changeRef.current?.focus(); // this button goes with the picture
                    }}
                  >
                    Remove
                  </button>
                </Fold>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="edit-project__logo-input"
                  onChange={handleFileChange}
                  aria-label="Upload project logo"
                />
              </div>
            </div>
          )}
        </FieldShell>
      </section>

      <section className="edit-project__section">
        <h3 className="edit-project__section-title">Project Name</h3>
        <FieldShell error={said(nameError)}>
          {({ describedBy, invalid }) => (
            <input
              type="text"
              className={`edit-project__input${invalid ? ' edit-project__input--error' : ''}`}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Enter project name"
              aria-label="Project name"
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
            />
          )}
        </FieldShell>
      </section>

      <section className="edit-project__section">
        <h3 className="edit-project__section-title">Description</h3>
        <textarea
          className="edit-project__textarea"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          placeholder="Describe your project..."
          rows={6}
          aria-label="Project description"
        />
        <p className="edit-project__section-hint edit-project__section-hint--after">
          Markdown supported: headings, lists, tables, code and links.
        </p>
      </section>

      <section className="edit-project__section">
        <h3 className="edit-project__section-title">Max Team Size</h3>
        <p className="edit-project__section-hint">
          Maximum number of members allowed on this project.
        </p>
        <FieldShell error={said(teamSizeError)}>
          {({ describedBy, invalid }) => (
            <input
              type="number"
              className={`edit-project__input edit-project__input--short${invalid ? ' edit-project__input--error' : ''}`}
              value={teamSize}
              onChange={(e) => onTeamSizeChange(e.target.value)}
              min={1}
              placeholder="e.g. 5"
              aria-label="Max team size"
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
            />
          )}
        </FieldShell>
      </section>

      <section className="edit-project__section">
        <h3 className="edit-project__section-title">Looking for</h3>
        <p className="edit-project__section-hint">
          The teammates this project needs, shown on its page under Roles needed.
        </p>
        <RolePicker roles={lookingFor} onChange={onLookingForChange} />
      </section>
    </>
  );
};

export default DetailsTab;

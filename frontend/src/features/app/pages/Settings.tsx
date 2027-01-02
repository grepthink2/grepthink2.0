import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { Camera, UserPen, Mail, CalendarDays, AlertCircle, Plug, Settings as SettingsIcon } from 'lucide-react';
import { LinkedinIcon as Linkedin, GithubIcon as Github } from '@/components/icons/BrandIcons';
import { useAuth } from '@/lib/auth';
import { useClass } from '@/lib/classContext';
import { useInstitutions } from '@/lib/institutions';
import type { SettingsSection } from '@/lib/openSettings';
import { announceProfileSaved } from '@/lib/profileSaved';
import { isSchoolEmail } from '@/lib/schoolEmail';
import { supabase } from '@/lib/supabaseClient';
import { apiRequest, api, type ApiProfile } from '@/lib/api';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { Input } from '@/components/Input/Input';
import { Modal } from '@/components/Modal/Modal';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { Textarea } from '@/components/Textarea/Textarea';
import { GapFold } from '@features/app/components/Classes/GapFold';
import EduVerifyModal from '@features/app/components/Settings/EduVerifyModal';
import ChangeEmailModal from '@features/app/components/Settings/ChangeEmailModal';
import EmailPreferences from '@features/app/components/Settings/EmailPreferences';
import ConnectedApps from '@features/app/components/Settings/ConnectedApps';
import GeneralPreferences from '@features/app/components/Settings/GeneralPreferences';
import './Settings.scss';

// Its own chunk, loaded when the section opens: what it needs stays out of the list of files the
// first download carries for Settings.
const CalendarFeed = lazy(() => import('@features/app/components/Settings/CalendarFeed'));

interface SettingsProps {
  isOpen: boolean;
  onClose: () => void;
  /** The section to open on. @default 'profile' */
  initialSection?: SettingsSection;
}

const SECTIONS = [
  { id: 'profile', label: 'Profile', Icon: UserPen },
  { id: 'general', label: 'General', Icon: SettingsIcon },
  { id: 'email', label: 'Email', Icon: Mail },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'apps', label: 'Connected apps', Icon: Plug },
] as const satisfies readonly { id: SettingsSection; label: string; Icon: unknown }[];

const SAVE = 'Save Changes';

// The API's limits (app/profiles/models.py), which count what is saved: the text without the space
// around it, in code points, so an emoji is one where `length` has two.
const BIO_MAX = 500;
const LOCATION_MAX = 100;
const savedLength = (text: string) => [...text.trim()].length;

/** What a field past its limit says; nothing within it. */
const tooLong = (length: number, max: number) =>
  length > max ? `Shorten this by ${length - max} ${length - max === 1 ? 'character' : 'characters'}.` : undefined;

/** What the Settings dialog holds: new each time Settings opens (see `Settings` below). */
const SettingsContent: React.FC<{ open: boolean; initialSection: SettingsSection }> = ({ open, initialSection }) => {
  const { user, canCreateClasses } = useAuth();
  const { classes } = useClass();
  // undefined while loading, null when it could not load: either way not known yet.
  const institutions = useInstitutions();
  // The roster email and portfolio fields are for accounts that are a student or TA
  // somewhere, even if the account can also create classes elsewhere.
  const enrolledSomewhere = classes.some((c) => c.my_role !== 'instructor');
  const showStudentFields = !canCreateClasses || enrolledSomewhere;
  const primaryIsSchool = isSchoolEmail(user?.email, institutions ?? []);

  // The Profile fields and their save state live here, not in the section, so edits survive a
  // look at another section.
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [linkedIn, setLinkedIn] = useState('');
  const [github, setGithub] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const bioRef = useRef<HTMLTextAreaElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const bioLength = savedLength(bio);
  const locationLength = savedLength(location);
  const [eduEmail, setEduEmail] = useState('');
  const originalEduEmailRef = useRef('');

  // A new roster address is only saved by the server once a code sent to it comes back.
  const [verifyingEduEmail, setVerifyingEduEmail] = useState<string | null>(null);
  // The login email is changed through Supabase Auth, in its own modal.
  const [changingEmail, setChangingEmail] = useState(false);
  const [codeWasLogged, setCodeWasLogged] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  // Save sends every Profile field, so it waits for the saved profile: a form filled from
  // anything else would overwrite the photo and links with what it guessed.
  const [profileLoad, setProfileLoad] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiRequest<ApiProfile>('/api/profiles/me')
      .then((profile) => {
        if (cancelled) return;
        setFirstName(profile.first_name ?? '');
        setLastName(profile.last_name ?? '');
        setAvatarUrl(profile.image_url ?? null);
        setLinkedIn(profile.linkedin ?? '');
        setGithub(profile.github ?? '');
        setBio(profile.bio ?? '');
        setLocation(profile.location ?? '');
        setEduEmail(profile.edu_email ?? '');
        originalEduEmailRef.current = profile.edu_email ?? '';
        setProfileLoad('loaded');
        setSaveStatus('idle');
      })
      .catch(() => {
        if (cancelled) return;
        setProfileLoad('error');
      });
    return () => { cancelled = true; };
  }, [user, loadAttempt]);

  const retryProfileLoad = () => {
    setProfileLoad('loading');
    setLoadAttempt((n) => n + 1);
  };

  // The picked photo stays on show until another takes its place, or Settings has left the page.
  useEffect(() => {
    if (!avatarPreview) return undefined;
    return () => URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingFile(file);
    setSaveStatus('idle');
    setAvatarPreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleRemoveAvatar = () => {
    setPendingFile(null);
    setSaveStatus('idle');
    setAvatarPreview(null);
    setAvatarUrl(null);
  };

  const handleSave = async () => {
    if (!user || profileLoad !== 'loaded') return;
    // The field says what is wrong; nothing is saved until it fits.
    const pastItsLimit = bioLength > BIO_MAX ? bioRef : locationLength > LOCATION_MAX ? locationRef : null;
    if (pastItsLimit) {
      pastItsLimit.current?.focus();
      return;
    }
    setSaving(true);
    setSaveStatus('idle');
    setErrorMessage('');

    try {
      let resolvedAvatarUrl = avatarUrl;

      if (pendingFile) {
        const ext = pendingFile.name.split('.').pop() ?? 'jpg';
        const path = `${user.id}/avatar.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('profile')
          .upload(path, pendingFile, { upsert: true, contentType: pendingFile.type });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from('profile').getPublicUrl(path);
        resolvedAvatarUrl = urlData.publicUrl;
        setAvatarUrl(resolvedAvatarUrl);
        setAvatarPreview(null);
        setPendingFile(null);
      }

      const isStudent = showStudentFields;
      const newEduEmail = isStudent && !primaryIsSchool ? eduEmail.trim() : '';
      const origEduEmail = isStudent && !primaryIsSchool ? originalEduEmailRef.current : '';
      const eduEmailChanged = isStudent && !primaryIsSchool && newEduEmail !== origEduEmail;

      if (eduEmailChanged && newEduEmail) {
        // Refused here only against a known schools list. Without one (still loading, or it
        // could not load) the server decides: send-edu-verification answers 400 for an
        // address that is not a school's.
        if (institutions && !isSchoolEmail(newEduEmail, institutions)) {
          throw new Error('Enter your school email address.');
        }
        const checkData = await api.checkEmail(newEduEmail);
        if (checkData && !checkData.available) {
          throw new Error('This school email is already linked to another account.');
        }
      }

      const updateData: Record<string, string | null> = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        image_url: resolvedAvatarUrl ?? null,
        bio: bio.trim(),
        location: location.trim(),
      };

      if (showStudentFields) {
        updateData.linkedin = linkedIn.trim();
        updateData.github = github.trim();
      }

      // Removing the address needs no proof; setting one does (see below).
      if (eduEmailChanged && !newEduEmail) {
        updateData.edu_email = null;
      }

      await apiRequest('/api/profiles/me', {
        method: 'PATCH',
        body: JSON.stringify(updateData),
      });
      // The name, photo and links are saved, whatever happens to a new school email below.
      announceProfileSaved();

      if (eduEmailChanged && newEduEmail) {
        const sent = await apiRequest<{ delivery?: 'email' | 'log' }>(
          '/api/profiles/send-edu-verification',
          { method: 'POST', body: JSON.stringify({ edu_email: newEduEmail }) },
        );
        setCodeWasLogged(sent?.delivery === 'log');
        setVerifyingEduEmail(newEduEmail);
        return;
      }

      if (eduEmailChanged) {
        originalEduEmailRef.current = '';
      }

      setSaveStatus('success');
    } catch (err) {
      setSaveStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleEduVerified = () => {
    if (verifyingEduEmail) originalEduEmailRef.current = verifyingEduEmail;
    setSaveStatus('success');
    // The school email changed only now, with the code.
    announceProfileSaved();
  };

  const leaveEduVerify = (shownAddress: string) => {
    if (verifyingEduEmail && originalEduEmailRef.current !== verifyingEduEmail) {
      setEduEmail(shownAddress);
      setSaveStatus('error');
      setErrorMessage('Your school email was not changed because it was not verified.');
    }
    setVerifyingEduEmail(null);
  };

  const displayAvatar = avatarPreview ?? avatarUrl;

  return (
    <>
      <nav className="settings-modal__nav">
        <h2 className="settings-modal__nav-title">Settings</h2>
        <ul className="settings-modal__nav-list">
          {SECTIONS.map(({ id, label, Icon }) => (
            <li key={id}>
              <button
                type="button"
                className={`settings-modal__nav-item${activeSection === id ? ' settings-modal__nav-item--active' : ''}`}
                aria-current={activeSection === id ? 'true' : undefined}
                // Where the dialog opens: not in a field, which would bring up a phone's keyboard.
                data-autofocus={activeSection === id || undefined}
                onClick={() => setActiveSection(id)}
              >
                <Icon size={16} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* Right body */}
      <div className="settings-modal__body">
        {activeSection === 'profile' && (
          <>
            <div className="settings-modal__section">
              <h3 className="settings-modal__section-title">Profile</h3>

              <GapFold open={profileLoad === 'error'}>
                <Alert
                  tone="error"
                  title="Couldn't load your profile"
                  actions={
                    <Button size="sm" variant="outline" onClick={retryProfileLoad}>
                      Try again
                    </Button>
                  }
                >
                  Saving is off until it loads, so nothing you saved before is overwritten.
                </Alert>
              </GapFold>

              {/* Avatar */}
              <div className="settings-modal__avatar-row">
                <div className="settings-modal__avatar">
                  {displayAvatar ? (
                    <img src={displayAvatar} alt="Profile avatar" className="settings-modal__avatar-img" />
                  ) : (
                    <Camera size={26} className="settings-modal__avatar-icon" />
                  )}
                </div>
                <div className="settings-modal__avatar-actions">
                  <button
                    type="button"
                    className="settings-modal__avatar-change"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Change Avatar
                  </button>
                  <button
                    type="button"
                    className="settings-modal__avatar-remove"
                    onClick={handleRemoveAvatar}
                  >
                    Remove Avatar
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="settings-modal__file-input"
                  onChange={handleFileChange}
                />
              </div>

              {/* Name */}
              <div className="settings-modal__row">
                <div className="settings-modal__field">
                  <label className="settings-modal__label" htmlFor="sm-first-name">First Name</label>
                  <input
                    id="sm-first-name"
                    type="text"
                    className="settings-modal__input"
                    value={firstName}
                    onChange={(e) => { setFirstName(e.target.value); setSaveStatus('idle'); }}
                    placeholder="First name"
                  />
                </div>
                <div className="settings-modal__field">
                  <label className="settings-modal__label" htmlFor="sm-last-name">Last Name</label>
                  <input
                    id="sm-last-name"
                    type="text"
                    className="settings-modal__input"
                    value={lastName}
                    onChange={(e) => { setLastName(e.target.value); setSaveStatus('idle'); }}
                    placeholder="Last name"
                  />
                </div>
              </div>

              {/* Email: the login address lives in Supabase Auth, so it is changed through it */}
              <div className="settings-modal__field">
                <label className="settings-modal__label" htmlFor="sm-email">Email Address</label>
                <div className="settings-modal__inline">
                  <input
                    id="sm-email"
                    type="email"
                    className="settings-modal__input settings-modal__input--readonly"
                    value={user?.email ?? ''}
                    readOnly
                  />
                  <button
                    type="button"
                    className="settings-modal__change"
                    onClick={() => setChangingEmail(true)}
                  >
                    Change
                  </button>
                </div>
              </div>

              {/* Roster school email — students and TAs */}
              {showStudentFields && (
                primaryIsSchool ? (
                  <div className="settings-modal__field">
                    <label className="settings-modal__label" htmlFor="sm-school-email">School email</label>
                    <input
                      id="sm-school-email"
                      type="email"
                      className="settings-modal__input settings-modal__input--readonly"
                      value={user?.email ?? ''}
                      readOnly
                    />
                  </div>
                ) : (
                  <div className="settings-modal__field">
                    <label className="settings-modal__label" htmlFor="sm-edu-email">
                      School email (roster email)
                    </label>
                    <input
                      id="sm-edu-email"
                      type="email"
                      className="settings-modal__input"
                      value={eduEmail}
                      onChange={(e) => { setEduEmail(e.target.value); setSaveStatus('idle'); }}
                      placeholder="you@university.edu"
                    />
                  </div>
                )
              )}

              {/* Portfolio — students only, no subtitle */}
              {showStudentFields && (
                <>
                  <div className="settings-modal__field">
                    <label className="settings-modal__label" htmlFor="sm-linkedin">LinkedIn Username</label>
                    <div className="settings-modal__input-group">
                      <span className="settings-modal__prefix">
                        <Linkedin size={13} />
                        linkedin.com/in/
                      </span>
                      <input
                        id="sm-linkedin"
                        type="text"
                        className="settings-modal__input settings-modal__input--grouped"
                        value={linkedIn}
                        onChange={(e) => { setLinkedIn(e.target.value); setSaveStatus('idle'); }}
                        placeholder="your-username"
                      />
                    </div>
                  </div>

                  <div className="settings-modal__field">
                    <label className="settings-modal__label" htmlFor="sm-github">GitHub Username</label>
                    <div className="settings-modal__input-group">
                      <span className="settings-modal__prefix">
                        <Github size={13} />
                        github.com/
                      </span>
                      <input
                        id="sm-github"
                        type="text"
                        className="settings-modal__input settings-modal__input--grouped"
                        value={github}
                        onChange={(e) => { setGithub(e.target.value); setSaveStatus('idle'); }}
                        placeholder="your-username"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* About the person: every account */}
              <Textarea
                ref={bioRef}
                className="settings-modal__kit-field"
                label="Bio"
                value={bio}
                onChange={(e) => { setBio(e.target.value); setSaveStatus('idle'); }}
                maxLength={BIO_MAX}
                count={bioLength}
                error={tooLong(bioLength, BIO_MAX)}
              />
              <Input
                ref={locationRef}
                className="settings-modal__kit-field"
                label="Location"
                value={location}
                onChange={(e) => { setLocation(e.target.value); setSaveStatus('idle'); }}
                maxLength={LOCATION_MAX}
                count={locationLength}
                error={tooLong(locationLength, LOCATION_MAX)}
              />
            </div>

            {/* Sticky footer */}
            <div className="settings-modal__footer">
              <Fold open={saveStatus === 'error'}>
                <p className="settings-modal__feedback" role="alert">
                  <AlertCircle size={15} />
                  {errorMessage}
                </p>
              </Fold>
              <Button
                onClick={handleSave}
                disabled={profileLoad !== 'loaded'}
                loading={saving}
                loadingLabel="Saving…"
              >
                <SwapLabel
                  name={saveStatus === 'success' ? 'saved' : 'save'}
                  widest={[SAVE, <React.Fragment key="saved"><DrawnCheck still />Changes saved</React.Fragment>]}
                >
                  {saveStatus === 'success' ? <><DrawnCheck />Changes saved</> : SAVE}
                </SwapLabel>
              </Button>
              <span className="gt-visually-hidden" role="status">
                {saveStatus === 'success' && 'Changes saved.'}
              </span>
            </div>
          </>
        )}
        {activeSection === 'general' && (
          <div className="settings-modal__section">
            <GeneralPreferences />
          </div>
        )}
        {activeSection === 'email' && (
          <div className="settings-modal__section">
            <EmailPreferences />
          </div>
        )}
        {activeSection === 'calendar' && (
          <div className="settings-modal__section">
            <Suspense
              fallback={
                <p className="settings-modal__pref-status" role="status">
                  Loading…
                </p>
              }
            >
              <CalendarFeed />
            </Suspense>
          </div>
        )}
        {activeSection === 'apps' && (
          <div className="settings-modal__section">
            <ConnectedApps />
          </div>
        )}
      </div>

      <ChangeEmailModal
        isOpen={open && changingEmail}
        currentEmail={user?.email ?? ''}
        onClose={() => setChangingEmail(false)}
      />
      <EduVerifyModal
        isOpen={open && verifyingEduEmail !== null}
        eduEmail={verifyingEduEmail ?? ''}
        codeWasLogged={codeWasLogged}
        onVerified={handleEduVerified}
        // Closed without a valid code: the saved address is still the old one, so show that.
        onClose={() => leaveEduVerify(originalEduEmailRef.current)}
        // Back to the form: the address stays as typed, to put right and send again.
        onBack={() => leaveEduVerify(eduEmail)}
      />
    </>
  );
};

/**
 * Settings is always mounted (AppView), and what it holds only from when it opens until it has left. Each
 * opening is a new one, also while the last is still leaving: it starts from the saved profile and reads the
 * schools list again, so a list that could not load at one opening is asked for again at the next (a list that
 * loaded is kept for the page load).
 */
const Settings: React.FC<SettingsProps> = ({ isOpen, onClose, initialSection = 'profile' }) => {
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setOpening(opening + 1);
  }
  return (
    <Modal open={isOpen} onClose={onClose} ariaLabel="Settings" width={860} className="settings-modal">
      <SettingsContent key={opening} open={isOpen} initialSection={initialSection} />
    </Modal>
  );
};

export default Settings;

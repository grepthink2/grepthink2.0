import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ProjectView from '../components/Project/ProjectView';
import { Alert } from '@/components/Alert/Alert';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import ProjectHeader from '../components/CreateProject/ProjectHeader';
import DescriptionEditor from '../components/CreateProject/DescriptionEditor';
import LogoSection from '../components/CreateProject/LogoSection';
import TeamSidePanel from '../components/CreateProject/TeamSidePanel';
import ProjectFooter from '../components/CreateProject/ProjectFooter';
import { PRESET_SKILLS } from '../components/CreateProject/constants';
import { useProjectDescription, type DescriptionMode } from '../hooks/useProjectDescription';
import { api } from '@/lib/api';
import { uploadProjectLogo } from '@/lib/projectLogo';
import { useClass, useSelectedClassRole, type Class, type ClassRole } from '@/lib/classContext';
import './CreateProject.scss';

const CreateProject: React.FC = () => {
  const [projectTitle, setProjectTitle] = useState('');
  const [isPreview, setIsPreview] = useState(false);
  const [teamSize, setTeamSize] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [showSkillSuggestions, setShowSkillSuggestions] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [showClearDescriptionModal, setShowClearDescriptionModal] = useState(false);
  const [showSwitchToTemplateWarningModal, setShowSwitchToTemplateWarningModal] = useState(false);
  // The picked logo and the address the page shows it at, until the project exists to upload it to.
  const [logo, setLogo] = useState<{ file: File; url: string } | null>(null);
  // The project was created but its logo was not saved: the page says so instead of creating another.
  const [createdWithoutLogo, setCreatedWithoutLogo] = useState<{ id: string; name: string } | null>(null);
  /** The class in which Create Project stopped on a required prompt: only its prompts are marked. */
  const [stoppedIn, setStoppedIn] = useState<string | null>(null);
  /** The first of the marked prompts is to take focus. */
  const [focusPrompt, setFocusPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [classError, setClassError] = useState<string | null>(null);
  const [teamSizeError, setTeamSizeError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  // Latest membership check: the class and role it ran for, and what it found.
  const [membership, setMembership] = useState<{
    forClass: Class;
    forRole: ClassRole | null;
    existingProject: { id: string; name: string } | null;
  } | null>(null);

  // A field's error is said by the field, so it takes focus when Create Project finds one.
  const titleRef = useRef<HTMLInputElement>(null);
  const teamSizeRef = useRef<HTMLInputElement>(null);

  const navigate = useNavigate();
  const { selectedClass } = useClass();
  const classRole = useSelectedClassRole();
  const description = useProjectDescription(selectedClass?.id);

  // A student or TA already on a project in this class may not create another one.
  const checksMembership =
    selectedClass !== null && classRole !== undefined && classRole !== 'instructor';
  const membershipLoading =
    checksMembership && (membership?.forClass !== selectedClass || membership?.forRole !== classRole);
  // While another class is being checked, the previous answer stays up.
  const existingProject = checksMembership ? (membership?.existingProject ?? null) : null;

  useEffect(() => {
    if (!selectedClass || classRole === undefined || classRole === 'instructor') return;

    let isMounted = true;

    const checkMembership = async () => {
      let found: { id: string; name: string } | null = null;
      try {
        const [{ projects: myMemberships }, { projects: classProjects }] = await Promise.all([
          api.getProjects(),
          api.getClassProjects(selectedClass.id),
        ]);
        const myIds = new Set(myMemberships.map((p) => p.id));
        const mineInClass = classProjects.filter((p) => myIds.has(p.id));
        if (mineInClass.length > 0) {
          found = { id: mineInClass[0].id, name: mineInClass[0].name };
        }
      } catch {
        // A failed check does not block creating a project.
      }
      if (isMounted) setMembership({ forClass: selectedClass, forRole: classRole, existingProject: found });
    };

    void checkMembership();
    return () => {
      isMounted = false;
    };
  }, [selectedClass, classRole]);

  useEffect(() => {
    if (!logo) return undefined;
    return () => URL.revokeObjectURL(logo.url);
  }, [logo]);

  const filteredSkills = PRESET_SKILLS.filter(
    (skill) =>
      skill.toLowerCase().includes(skillInput.toLowerCase()) &&
      !skills.includes(skill)
  );

  const handleAddSkill = (skill: string) => {
    if (!skills.includes(skill)) {
      setSkills([...skills, skill]);
    }
    setSkillInput('');
    setShowSkillSuggestions(false);
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    setSkills(skills.filter((s) => s !== skillToRemove));
  };

  const promptFocused = useCallback(() => setFocusPrompt(false), []);

  const clearDescriptionContent = () => {
    description.clear();
    setStoppedIn(null);
  };

  const switchMode = (mode: DescriptionMode) => {
    if (mode === 'template' && description.mode === 'markdown' && !description.fits()) {
      setShowSwitchToTemplateWarningModal(true);
      return;
    }
    description.setMode(mode);
  };

  const handleCreateProject = async () => {
    setTitleError(null);
    setClassError(null);
    setTeamSizeError(null);
    setApiError(null);

    if (existingProject || createdWithoutLogo) {
      return;
    }

    const name = projectTitle.trim();
    if (!name) {
      setTitleError('Project title is required');
      titleRef.current?.focus();
      return;
    }
    if (!selectedClass) {
      setClassError('Please select a class in the sidebar');
      return;
    }

    const teamSizeNum = parseInt(teamSize.trim(), 10);
    if (!Number.isFinite(teamSizeNum) || teamSizeNum < 1) {
      setTeamSizeError('Team size must be a number greater than 0');
      teamSizeRef.current?.focus();
      return;
    }

    if (description.missing.length > 0) {
      // Live Preview has no prompts to mark.
      setIsPreview(false);
      setStoppedIn(selectedClass.id);
      setFocusPrompt(true);
      return;
    }

    setSubmitting(true);
    try {
      const project = await api.createProject({
        class_id: selectedClass.id,
        name,
        description: description.text || undefined,
        team_size: teamSizeNum,
        looking_for_roles: selectedRoles.length > 0 ? selectedRoles : undefined,
        skills: skills.length > 0 ? skills : undefined,
      });
      if (logo) {
        // The logo is stored under the project's id, so it can only follow the project.
        try {
          await api.updateProject(project.id, { image_url: await uploadProjectLogo(project.id, logo.file) });
        } catch {
          setCreatedWithoutLogo({ id: project.id, name: project.name });
          return;
        }
      }
      navigate(`/app/projects/${project.id}`, { replace: true });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="create-project">
      {/* One block, so that a banner brings its own gap and leaves none behind. */}
      <div>
        <Alert open={classError !== null} tone="error" className="create-project__banner">{classError}</Alert>
        {/* An error, not a warning: it stops the form, and has to be read out as it arrives. */}
        <Alert open={existingProject !== null} tone="error" className="create-project__banner">
          {existingProject && (
            <>
              You are already a member of <strong>{existingProject.name}</strong>.{' '}
              <Link to={`/app/projects/${existingProject.id}`}>Go to your project</Link>{' '}
              and leave the team before creating a new one.
            </>
          )}
        </Alert>
        <Alert open={apiError !== null} tone="error" className="create-project__banner">{apiError}</Alert>
        <Alert open={createdWithoutLogo !== null} tone="error" className="create-project__banner">
          {createdWithoutLogo && (
            <>
              <strong>{createdWithoutLogo.name}</strong> was created, but its logo couldn’t be saved.{' '}
              <Link to={`/app/projects/${createdWithoutLogo.id}`} replace>Go to your project</Link>{' '}
              and add it with Edit Project/Roles.
            </>
          )}
        </Alert>

        <ProjectHeader
          projectTitle={projectTitle}
          onTitleChange={setProjectTitle}
          titleError={titleError}
          titleRef={titleRef}
          isPreview={isPreview}
          onTogglePreview={() => setIsPreview(!isPreview)}
        />
      </div>

      {isPreview ? (
        <ProjectView
          projectTitle={projectTitle}
          logoUrl={logo?.url}
          teamSize={teamSize}
          descriptionMarkdown={description.text}
          skills={skills}
          selectedRoles={selectedRoles}
        />
      ) : (
        <div className="create-project__content">
          <DescriptionEditor
            mode={description.mode}
            onMode={switchMode}
            onClear={() => setShowClearDescriptionModal(true)}
            blocks={description.blocks}
            values={description.values}
            onChange={description.setValues}
            markdown={description.markdown}
            onMarkdown={description.setMarkdown}
            errors={stoppedIn !== null && stoppedIn === selectedClass?.id ? Object.fromEntries(description.missing.map((id) => [id, 'Answer this prompt'])) : {}}
            focusError={focusPrompt}
            onErrorFocused={promptFocused}
            status={description.status}
            onRetry={description.retry}
            carriedOver={description.carriedOver}
            canEditTemplate={classRole === 'instructor'}
          />

          <TeamSidePanel
            teamSize={teamSize}
            onTeamSizeChange={setTeamSize}
            teamSizeError={teamSizeError}
            teamSizeRef={teamSizeRef}
            skills={skills}
            skillInput={skillInput}
            onSkillInputChange={setSkillInput}
            onAddSkill={handleAddSkill}
            onRemoveSkill={handleRemoveSkill}
            showSkillSuggestions={showSkillSuggestions}
            onShowSuggestionsChange={setShowSkillSuggestions}
            filteredSkills={filteredSkills}
            selectedRoles={selectedRoles}
            onRolesChange={setSelectedRoles}
          >
            <LogoSection
              projectTitle={projectTitle}
              logoUrl={logo?.url ?? null}
              onLogoChange={(file) => setLogo(file && { file, url: URL.createObjectURL(file) })}
            />
          </TeamSidePanel>
        </div>
      )}

      <ProjectFooter
        submitting={submitting}
        isDisabled={submitting || !selectedClass || membershipLoading || description.status === 'loading' || !!existingProject || !!createdWithoutLogo}
        onCreateProject={handleCreateProject}
      />

      <ConfirmDialog
        open={showClearDescriptionModal}
        destructive
        title="Clear project description?"
        message="This will clear all content in the project description. This cannot be undone."
        confirmLabel="Clear"
        onCancel={() => setShowClearDescriptionModal(false)}
        onConfirm={() => {
          clearDescriptionContent();
          setShowClearDescriptionModal(false);
        }}
      />

      {/* Cancel ("Stay") is the safe choice, so it takes focus; switching drops content. */}
      <ConfirmDialog
        open={showSwitchToTemplateWarningModal}
        destructive
        title="Switch to Template?"
        message="Some of this text does not fit the template’s prompts: a heading or an introduction was changed, or text stands outside every prompt. Switching to Template keeps what is under the prompts’ headings and drops the rest."
        confirmLabel="Switch to template"
        cancelLabel="Stay"
        onCancel={() => setShowSwitchToTemplateWarningModal(false)}
        onConfirm={() => {
          description.setMode('template');
          setShowSwitchToTemplateWarningModal(false);
        }}
      />
    </div>
  );
};

export default CreateProject;

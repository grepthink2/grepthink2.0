import { ClipboardList } from 'lucide-react';
import ProjectActionButton from './ProjectActionButton';

/** The instructor's way to what Create Project asks in the class. */
const EditTemplateButton = () => <ProjectActionButton icon={ClipboardList} label="Edit template" to="/app/forms/project" />;

export default EditTemplateButton;

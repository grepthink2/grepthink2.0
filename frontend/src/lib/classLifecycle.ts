import type { Class } from './classContext';
import type { ClassLifecycleStatus, ClassPreferenceMap } from './classPreferences';

/** The class's stored status (`classes.status`, never null in the database), active when absent. */
export function getClassDisplayStatus(classItem: Class): ClassLifecycleStatus {
  return classItem.status ?? 'active';
}

export function isClassHidden(classId: string, preferences: ClassPreferenceMap): boolean {
  return Boolean(preferences[classId]?.hidden);
}

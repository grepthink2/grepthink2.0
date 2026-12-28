import {
  Blocks, BookOpen, CalendarCheck, CirclePlus, CircleQuestionMark, ClipboardCheck, ClipboardList, Compass, FolderKanban,
  FolderPlus, LayoutDashboard, ListChecks, LogIn, MessageSquare, Settings, UserCog, Users, type LucideIcon,
} from 'lucide-react';

/** The icons a guide can name. Listed one by one: a lookup in all of lucide would load all of lucide. */
export const GUIDE_ICONS: Record<string, LucideIcon> = {
  Blocks, BookOpen, CalendarCheck, CirclePlus, ClipboardCheck, ClipboardList, Compass, FolderKanban, FolderPlus,
  LayoutDashboard, ListChecks, LogIn, MessageSquare, Settings, UserCog, Users,
};

/** What a card shows for a name that is not in the list. */
export const FALLBACK_ICON = CircleQuestionMark;

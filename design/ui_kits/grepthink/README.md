# GrepThink UI Kit

Interactive recreation of the GrepThink 2.0 app shell and core screens, composed from the
design-system components (`window.GrepThinkDesignSystem_36e7e3`).

- The app shell (`app.html`, `Shell.jsx`, `Screens.jsx`, `App.jsx`) and the Scrum Board (`scrum-board.html`) moved to `templates/grepthink-app/` and `templates/scrum-board/` on 2026-10-21.
- (was `scrum-board.html`) Scrum Board screen: sprint stories, 3-column DnD board with move audit, burnup charts (sprint + cumulative), backlog, story modal (markdown + comments + AI draft). Composes `components/scrum/`.
- `schedule.html` — Schedule: Student Home with the Today's Schedule card, the `/app/schedule` agenda week, every state, Student / TA / Instructor lenses, another time zone, phone. Composes `components/schedule/` (`ScheduleScreen.jsx`).
- `whats-new.html` — What's new (2026-10-23): the landing page (the header's ⓘ tab, the modal in the dark look) and the app shell (the profile menu on the kit, the modal in the light look); the demo bar switches context, header state, width (1280 · 768 · 560 · 375 · 320), seen state, persona and the modal. Composes `components/releases/`, `marketing/LandingHeader` and `navigation/ProfileMenu` (`WhatsNewScreen.jsx`).
- `notifications.html` — Header notifications (2026-11-19): the app shell with the header family (bell · search · profile, one 36px family) and the notifications panel; the demo bar switches role, unread count (0 · 1 · 9 · 12), data (ready · loading · failed · empty), width (1280 · 768 · 375) and the panel; opening a row shows where it would go. Composes `components/notifications/` and `navigation/HeaderActions` (`NotificationsScreen.jsx`).
- `profile.html` — Profile pages (2026-11-19): `/app/people/:userId` in the app shell for a classmate, a TA, the instructor of two shared classes and the person themself; sparse and long profiles, not visible, loading, failed; the demo bar switches viewer, person, data and width. Composes `components/people/` (`ProfileScreen.jsx`).
- `templates/grepthink-app/Shell.jsx` — green sidebar (class selector, sections, dark-mode row) + top header (title, search, bell).
- `templates/grepthink-app/Screens.jsx` — Home, Projects, Assignments, TSR, Messages, Roster, Meetings.
- `templates/grepthink-app/App.jsx` — persona switcher (Student / TA / Instructor) + navigation state.

One design language, three permission lenses: the persona picker only changes which nav items
and screens are available — never the look.

Faithful to: Figma Student/TA/Instructor pages + the codebase's Sidebar/Header/table SCSS.
The gradient "Get Started" tiles from the Figma home are exploration-only and intentionally
omitted (flat token surfaces per the token spec).

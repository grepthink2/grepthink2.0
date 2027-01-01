# GrepThink 2.0 Frontend

React 19, TypeScript and Vite 8. The repo-root [AGENTS.md](../AGENTS.md) covers architecture and roles, and [docs/agents/frontend.md](../docs/agents/frontend.md) the frontend rules and gotchas.

## Table of Contents

- [Getting Started](#getting-started)
- [Editor](#editor)
- [Project Structure](#project-structure)
- [Talking to the backend](#talking-to-the-backend)
- [Performance](#performance)
- [Styling](#styling)

## Getting Started

Use Node 26 (what CI runs; `engines` requires >= 22.22). The app reads `VITE_*` variables from the repo-root `.env` (see `.env.example`).

```bash
npm ci               # install from the lockfile
npm run dev          # dev server on :5173; proxies /api to the backend on :5001
npm run lint         # oxlint: any finding fails; the react-hooks and React Compiler rules are errors
npm run lint:design  # no raw hex outside the token files, no copied kit classes, kit names match the design manifest, each kit folder has its guide and preview
npm run build        # tsc -b && vite build (the type-check gate)
npm run size         # after a build: fails when the first download is larger than first-download.json allows
npx vitest run       # unit and component tests
npm run test:coverage  # the same with coverage; thresholds in vite.config.ts fail the run when missed
npm run design:build # the Design System artifact's files from the kit, in .design-system/ (build output)
npm run design:test  # the kit's tests on React 18, through the ref adapter
npm run design:check # the built tree against the artifact's format; renders every preview on React 18
```

The gates are `lint`, `lint:design`, `build` and `test:coverage`, then the three `design:*` commands ([AGENTS.md](../AGENTS.md), "Before you commit").

## Editor

In VS Code:

- Lint: the oxc extension (`oxc.oxc-vscode`) reads `.oxlintrc.json`. Disable the ESLint extension for this workspace: the frontend has no ESLint any more.
- Types: the "TypeScript 7" extension (`TypeScriptTeam.native-preview`) runs its own build of TypeScript 7; it does not pick up the workspace's copy yet.

## Project Structure

```
src/
├── App.tsx              # Routes (lazy-loaded pages) inside an ErrorBoundary
├── features/            # One folder per product area
│   ├── auth/            # Sign-in, sign-up, password reset (loaded on demand)
│   ├── app/             # The signed-in app: pages, components, hooks, utils, config
│   ├── landing/  messages/  notifications/
├── lib/
│   ├── api.ts           # `api` facade and re-exported types: import from '@/lib/api'
│   ├── api/             # client.ts (fetch wrapper, ApiError), types.ts, one file per domain
│   ├── auth.tsx         # AuthProvider / useAuth
│   ├── classContext.tsx # Selected class, and your role in a class (useSelectedClassRole / useClassRole)
│   └── lazyModal.ts     # Load a modal's code the first time it opens
├── components/          # The shared UI kit, one folder per component with its guide and preview (docs/agents/frontend.md)
├── assets/
└── styles/              # Design tokens
```

## Talking to the backend

- Call endpoints through `api` from `@/lib/api`. Add new methods to the matching `lib/api/<domain>.ts`; the client is hand-maintained, so confirm the route exists first.
- A failed request throws `ApiError` with `status`, `detail` and `code` (for example `database_unavailable`); its `message` is the server's detail. A 401 dispatches `auth:unauthorized`, and `AuthProvider` signs out locally.
- "View class as student" preview (offered only in a class you teach) is read-only: `apiRequest` refuses writes (`lib/previewGuard.ts`).
- Prefer one request per screen to one request per row. Batch endpoints exist for the common cases, for example `GET /api/assignments/my-submissions`, `GET /api/projects/incoming-join-requests` and `GET /api/classes/attention-summary`. A loop of `api.*` calls is a sign a batch endpoint is missing.
- Read the caller's class role with `useSelectedClassRole()` or `useClassRole(classId)` from `lib/classContext.tsx`; it comes with the class list, so it costs no request. The account role only decides who may create a class (`useAuth().canCreateClasses`).
- Times arrive as instants. Show them in the viewer's zone, with the campus time beside them when the two differ (`features/schedule/scheduleModel.ts` `zoneDiffers` / `viewerZone`); the full rule is in `docs/agents/meetings-and-time.md` ("Times").

## Performance

- Every page under `/app` except Home is a `React.lazy` route inside AppView's `<Suspense>`; the auth pages and the contact page load on demand too. Keep it that way: a page imported statically in `App.tsx`, or anything the shell (`AppView`, `Header`, `Sidebar`) imports statically, lands in the entry chunk every visitor downloads.
- Heavy modals use `lazyModal(() => import('./SomeModal'), (p) => p.isOpen)`; Settings is one.
- A stylesheet loads with the code that imports it, so a lazy page's or modal's styles arrive only once it has been opened. A component that uses classes from another component's stylesheet imports that stylesheet itself (`ProjectList` imports `Modules/AssignmentList.scss`); without the import, those classes stay unstyled until the other page or modal has loaded.
- The header's notifications panel is its own chunk (`features/notifications/loadNotificationsPanel.ts`): the bell loads it the first time it opens and starts loading it on hover or focus. Only the bell, its `bellModel.ts` and `useNotifications` are in the entry; import nothing from `notificationsModel.ts` or the panel into the shell, or the bundler moves the shared module into the entry.
- The floating message widget's open popover is its own chunk (`MessageWidgetPanel.tsx`, with the inbox, the thread and `Messages.scss`): the collapsed tab (`MessageWidget.tsx` and its `MessageWidget.scss`) loads it on first open and starts loading it on hover or focus. The command palette's dialog (`PaletteDialog.tsx`) loads the same way: `CommandPalette` keeps only the hotkey and the close timer in the entry, and AppView starts the import when the header's search trigger is hovered or focused. Import neither panel's pieces (`ConversationList`, `ConversationThread`, `searchModel`, `recents`, `ResultRow`) into the shell.
- The Markdown renderer is its own chunk, and only lazy code loads it: the notifications panel's message previews (`lazy` + `Suspense` in `NotificationItem.tsx`), the Messages page and the message widget's panel; nothing in the entry may import `react-markdown` or `MarkdownText` statically.
- `vite.config.ts` splits `react` and `@supabase` into long-lived vendor chunks. Run `npm run size` after a build when adding a dependency or a route; `docs/agents/frontend.md` ("The entry chunk stays lean") says what it checks.
- Memoise context provider values with `useMemo`, and keep expensive list work out of the render body.

## Styling

- SCSS with design tokens: `@use '@styles/index.scss' as *;`
- Component styles sit next to their components (`Login.scss` beside `Login.tsx`).
- Use the `--gt-*` tokens instead of raw hex colours; `npm run lint:design` enforces it.
- Icons come from `lucide-react`.

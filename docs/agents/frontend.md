# Frontend: rules and gotchas

Read this before changing anything under `frontend/`. The root [AGENTS.md](../../AGENTS.md) holds the rules for every change; `frontend/README.md` covers the layout and conventions, and "The design system, built from the kit" below how the Design System artifact is built and published.

## Components, lint and the bundle

- **Preview / "View class as student"** (offered only in a class you teach) is a frontend-only
  read-only simulation of that class as its students see it (`previewContext` + `previewGuard`) —
  no backend act-as, so it does not show a specific student's real data.
- **Shared UI components.** Basic elements (buttons, fields, dialogs, alerts, badges, avatars, cards,
  tabs) come from `frontend/src/components/`, which the Design System artifact is built from; today
  the kit holds Button, IconButton (ghost, solid, danger, and raised: the app header's raised surface), Spinner, the fields (FieldShell, Input, Textarea (`autoGrow`: as tall as its text), MarkdownField (a Textarea with four marks and their reading), Select,
  SearchField, PasswordField, CodeInput, Checkbox, Toggle, RadioGroup, DatePickerField, Slider), Dropdown (one choice from a menu, for
  a filter or a pager; Select stays the browser's own control, for a form), the
  dialogs (Modal, with a dark tone for the landing page, Drawer, ConfirmDialog with InlineConfirm), Alert,
  EmptyState with NoClassSelected, InfoPopover, Badge (with a small size), CountBadge, UnreadBadge, NewDot
  (the blue "something new" dot, never the red unread count), Tag, FilterChip with FilterChipGroup, Avatar
  with AvatarGroup, Card, StatCard, ProgressBar, PieChart, Stepper, Tabs with TabPanel, SegmentedControl,
  Pagination with `usePagination`, Table with
  SortableHeader and `useTableSort`, Popover, Menu (with MenuGroup, and a `trailing` slot and a `description` line on MenuItem),
  Tooltip, Toast, Skeleton, Markdown (`marks="inline"` renders bold, italics, code and links only), PersonLink with PersonHoverCard, OrderControls, Fold with FoldList,
  SwapLabel with DrawnCheck, Slug (below, "The slug"), and Scene with Spotlight (an inert picture of a piece of the
  interface, with the one control it is about marked). Tabs switch
  panels of different content, a SegmentedControl the view of the same content, and a FilterChip narrows
  a list. A table row that opens something carries a link or button in its first cell (Table's
  `rowHref` / `onRowClick`), never `<tr onClick>`. A status pill names its status
  (`<Badge status="attendance.late" />`), never a colour: `components/Badge/badgeStatus.ts` maps it. Avatars
  take their colour from the one palette and hash in `components/Avatar/avatarHelpers.ts`.
  A person's name that leads to their page
  (`/app/people/<id>`) is a PersonLink; its hover card shows only what the row already holds, and never
  fetches. A field's `maxLength` is a soft
  limit: the text past it is kept and flagged, so the form's own validation must refuse it. The dialogs
  share `useDialog` (`components/Modal/`): Esc and the scrim close only the topmost, so a layer inside a
  dialog that handles Esc itself (a popover, a calendar, an inline form) must take it first: in the
  capture phase, or with `stopPropagation()` in its own handler. A
  feature stylesheet never re-declares a shared component's classes, and feature markup never renders
  them by hand: `npm run lint:design` fails if either happens. Adjust a shared component from your
  feature's own class (`.my-feature__head .gt-button`). Until an element has its shared component,
  build it with your feature's own class names; never copy a design component's CSS block. A kit
  component takes the name `design/_ds_manifest.json` gives it, at `src/components/<Name>/<Name>.tsx`
  (an export the design ships inside another component's file may sit in that component's folder);
  `lint:design` fails otherwise, and a deliberate difference goes in `NAMES_ALLOWLIST`
  (`frontend/scripts/names.mjs`) with its reason. A new kit component lands with its guide and its
  preview (below, "Guides and previews"): `lint:design` fails for a component folder without them.
- **The frontend lints with oxlint and type-checks with TypeScript 7.** `frontend/.oxlintrc.json`
  lists the rules it runs, each as an error; nothing is enabled by category (its `off` entries are
  typescript-eslint's overlay, which turns core rules off on TypeScript files). The rule names are
  `typescript/*` and `react/*` (`react/only-export-components` is the old `react-refresh` rule, and
  the output prints the classic hooks rules as `react-hooks(...)`). The React rules are native ports
  of `eslint-plugin-react-hooks`, the React Compiler rules included; they run on every TypeScript
  file, tests too, and find more than the ESLint plugin did (a clock read during render, a ref
  written during render). A component reads the clock through `lib/useNow.ts`, never with
  `new Date()` in render. A suppression is `// oxlint-disable-next-line <rule> -- <reason>` and
  hides one finding; a reason that wraps needs a block comment, because the directive covers the
  line after the comment ends. Never suppress `react/exhaustive-deps` or `react/rules-of-hooks`
  inside a component: such a directive also hides (seen in oxlint 1.89) every React Compiler finding in
  that component. Restructure the effect instead: a value that must not re-run it is read from a
  ref that an earlier effect keeps current. `npm run lint` also fails on a suppression that hides
  nothing.
  oxlint is pinned to an exact version: its minor releases add rules and make existing ones
  stricter, so an upgrade is a change of its own. TypeScript 7 has no stable JavaScript API
  (`require("typescript")` returns only its version; the rest is under `typescript/unstable/*`), so
  a tool that loads the compiler API, such as typescript-eslint, cannot be added without
  TypeScript 6 beside it (Microsoft's `@typescript/typescript6` package, under an `npm:` alias).
- **The header family.** The bell, the search trigger and the profile button sit in `.gt-header-actions`
  (`Layout/Header.tsx`, `Header.scss`): one height (36px), radius, surface (`--gt-surface-raised` with the
  card shadow, `--gt-surface-raised-hover` on hover and while open) and 18px icon, and 44 × 44 together at the header's 768px breakpoint.
  A new control there joins the family: the bell is `IconButton variant="raised"`, and the other two carry the
  same values in their own stylesheets. The bell's panel (`features/notifications/`) is a lazy chunk, a
  non-modal dialog in the kit's Popover, and a sheet under the header on phones; its rows' keyboard and
  focus rules are in `NotificationsPanel.tsx`.
- **On phones the header is one 64px row** (to 768px). Its title is the page's name alone, the last crumb, in up to
  two lines; `parentCrumb` (`Layout/breadcrumbs.ts`) gives the back button beside it, never the class itself. An
  instructor's class description and access code (`Layout/ClassDetails.tsx`) are on the Dashboard there, not in the header.
- **The sidebar's groups** are data, in `features/app/config/sidebar.ts`: a group has an id, a title, an icon and its pages;
  pages in no group are always in sight. An id is one group in every role that has it (`team` is Team and Teams), because
  what is open is kept by id. No two icons in one sidebar are the same, the groups' included. `Layout/Sidebar.tsx` draws a
  group as a `FoldingGroup`, a title over a `Fold`.
  What is open comes from `useSidebarGroups`, over `lib/sidebarGroups.ts`: kept in `sessionStorage` for this tab and this
  person, forgotten at sign-out. A session starts with the current page's group open. After that only a press on a title
  opens or closes a group, so don't open one for a page that search or a link leads to: its title lights up instead.
  Closed, the sidebar shows an open group's icons on one panel, `--gt-sidebar-group`. Every row is as tall closed as open, so
  nothing moves under the pointer. The panel goes as the sidebar opens: a white label on it is 3.6:1 in light, too little
  for text. The Help Center's pictures of the sidebar (`SidebarScene`) read the same data.
- **A borderless field drops the global focus ring.** `index.css` draws the ring as a `box-shadow`, and a
  text field matches `:focus-visible` on a click too, so a field with no border of its own gets a blue
  square around it. Set `box-shadow: none` on the field's `:focus` (`outline: none` does nothing here), and
  show the focus on the box around it with `:focus-within`, as `components/Input/Input.scss` does.
- **Nothing opens with the keyboard up on a touch screen.** Focus in a text field brings up the on-screen
  keyboard, so there (`touchScreen()`, `lib/touchScreen.ts`) `useDialog` skips the first field and focuses the sheet.
  Mark a field `data-autofocus` or `autoFocus` only when typing in it is the one thing to do (a class code, the search
  palette, a rename). A popover with a list under its search takes `autoFocus={!touchScreen()}` on the search and
  `focusOnTouch` on its panel, and `initialFocusRef` never names a form's first field. Tests: `onTouchScreen()`
  (`src/test/touch.ts`). In a browser: a Playwright context with `hasTouch: true` matches `(pointer: coarse)`.
- **A field shows one focus mark.** Use the kit's fields. A field that a feature still draws itself takes
  `@include gt-field-focus` on its `:focus` (`gt-field-focus-error` while in error, `gt-underline-focus` when it
  has only a line under it; `src/styles/_mixins.scss`): the kit's accent border and tight ring. A border colour
  with no `box-shadow` leaves the global ring outside it, two marks at once, and
  `scripts/__tests__/fieldFocus.test.mjs` fails. In a scrolling box, leave the ring 2px of room at the edges.
- **A field's text is 16px or more on phones.** iOS zooms the page in when a smaller one takes focus, and leaves it
  zoomed. Use the kit's fields. A field that a feature still draws itself, a `contentEditable` too, writes its size as
  `font-size: max(14px, var(--gt-field-text-min))`: the token (`styles/tokens/typography.css`) is 0px from 768px up and
  16px below. `scripts/__tests__/fieldTextSize.test.mjs` fails on a field sized any other way, `inherit` included.
  Larger text also widens a field that keeps the browser's own width: give it `min-width: 0` or `width: 100%`.
  Never `maximum-scale=1` on the viewport, which takes pinch zoom away.
- **Links from emails open from a fresh sign-in.** `ProtectedRoute` sends a signed-out reader through
  `/login` and back, its query string and hash included (a password login only: a Google sign-in
  lands on Home, since `lib/returnTo.ts` remembers only the consent page). `/app/assignments/<id>` (a deadline reminder) loads the assignment by its id and
  selects its class (`AssignmentDetail`), so the class route guard lets that path through whatever class
  is selected and the page holds itself to the class's students and TAs. `/app/settings/<section>` (an
  email's "Email settings") is a lazy route that goes Home and calls `openSettings`: lazy, so the shell
  is already listening when it asks. `/app/settings` alone opens Settings on Profile.
- **What an assignment is comes from `assignmentKind(type)`** (`features/app/assignmentKind.ts`), never from comparing
  `assignment_type` in place: no type is a TSR, and a type this client does not know is `unknown` and opens nothing.
- **Everything under `/app` belongs to one person.** `ProtectedRoute` keys it by the user's id, so another
  account signing in from another tab starts the app afresh, and a page needn't clear its own state for
  that. A renewed token changes nothing. What outlives a visit in `localStorage` still has to carry the
  user's id in its key when it holds someone's answers (`Interest/draftStorage.ts`).
- **Unsent messages stay with their conversation.** `useConversations` keeps the text by conversation
  (`draftOf`, `keepDraft`), in memory, and `MessageComposer` is keyed by it.
- **The entry chunk stays lean.** Every `/app` page except Home is a `lazy()` route in
  `frontend/src/App.tsx`, heavy modals (Settings among them) go through `lib/lazyModal.ts`, and the
  shell (`AppView`, `Header`, `Sidebar`) imports no page and no Markdown renderer statically: whatever
  they import lands in the chunk every visitor downloads. After a build,
  `npm run size` measures every file of the site that `frontend/dist/index.html` loads, not only `index-*.js`:
  rolldown can split a shared module out of it into a chunk that is still preloaded. It fails when their
  gzipped total is above the budget in `frontend/first-download.json`, and CI runs it and puts the sizes in
  the job summary. The budget is a ceiling, not a target: keep new code out of the first download even
  while there is room. Only the maintainer raises it. The floating message widget's popover and the
  command palette's dialog are lazy too (`frontend/README.md`, Performance).

- **The React Compiler compiles what loads after the first download.** `scripts/react-compiler.ts`
  gives it to the dev server, the tests and the build alike, through Babel. It makes files larger, so
  every file `src/main.tsx` reaches without a lazy import stays as it is written (a kit component that
  the shell uses, too); the dev server reads that list once, as it starts. Keep writing `useMemo`,
  `useCallback` and `memo` where a value must stay the same: those files have nothing else, nor does a component
  the compiler skips. It skips one without a word, most often for a `try` with a `finally`;
  `REACT_COMPILER_LOG=1 npx vite build` lists them with the reasons.
  Compiled code renders again only when a prop, a state or a context changes: a value changed in
  place, or read from outside React during render, stays old on the page. That includes a helper that
  reads the clock itself, which oxlint does not see: give it `now`, from `lib/useNow.ts`. `@babel/core` stays on
  version 7: with 8, the compiler skips most components (`src/test/__tests__/reactCompiler.test.tsx`
  fails then).
  React 18 has no `react/compiler-runtime`, so the design system's configs (`design:build`,
  `design:test`, `design:check`) never take the app's plugins: the published kit is not compiled.

## Themes

- **Use semantic aliases for colours.** The ramps are primitives with a fixed value across themes.
  Aliases in `src/styles/tokens/colors.css` give each role its light and dark values. Composite
  aliases such as focus rings re-resolve in each theme scope. Shadows live in
  `src/styles/tokens/spacing.css`, which loads after colours. Menus, popovers, dialogs and toasts
  use `--gt-surface-raised` so they step lighter in dark. Use `--gt-fill-hover` for hovered rows
  on raised surfaces and `--gt-fill-quiet` for quiet chips, counts and tracks.
- **Pair labels with fills.** Use `--gt-on-primary` on `--gt-primary` and its hover, and
  `--gt-on-fill` on other solid fills such as danger buttons, solid badges and avatars. Status
  solids keep their white labels, while their soft fills and text change with the theme.
  `--gt-text-inverse` pairs with `--gt-surface-inverse`.
- **`npm run lint:design` enforces the theme rules.** In feature CSS, SCSS, TS and TSX, outside
  `features/landing/`, use tokens in place of Sass colour variables and colour functions. A
  deliberate fixed ramp step needs a comment on the line, for example
  `/* theme-constant: white initials on an avatar */`. Raw `rgb()`/`rgba()` and hex kept on purpose
  need the file's colour ledger marker (see `frontend/scripts/hexLedger.mjs`). Feature
  stylesheets outside landing cannot use `[data-theme]` selectors. Put theme-specific values
  in the token files.
- **`src/lib/theme.ts` owns the preference.** Settings → General applies System, Light or Dark
  immediately with `useThemeMode()`. A pick that changes the theme on screen wipes down the window in a view
  transition (`src/styles/theme-wipe.css`); the system, another tab and a held light page change it at once.
  System is the default and follows the device's colour scheme.
  The boot script in `index.html` resolves `localStorage['gt-theme']` before styles load and sets
  `data-theme` on `<html>` and the `theme-color` meta tag. `startThemeSync()` keeps both current
  when the system setting or another tab changes. The theme blocks set `color-scheme` for native controls.
- **The landing, contact and showcase pages stay light.** Their roots carry `data-theme="light"` and the
  pages call `useForceLightTheme()` to hold `<html>` at light while mounted, so portaled dialogs and
  popovers also stay light. On exit the module restores the resolved theme. Their paths are also in the
  boot script (`index.html`) and in `lib/theme.ts`, so a new public page that stays light goes in both. The
  public not-found page is the exception: it is light once it has loaded, and no list can name its addresses.
  All other routes, including login and sign-up, follow the preference.
- **Motion has tokens too,** in `src/styles/tokens/spacing.css`: `--gt-transition-fast` and
  `--gt-transition-medium` for a control's change of state, and the motion grammar's twelve for everything
  else: five durations (`--gt-dur-*`), three curves (`--gt-ease-*`), two distances (`--gt-travel`,
  `--gt-travel-sm`), the first gap of a stagger (`--gt-stagger-base`) and the reduced-motion switch
  (`--gt-motion`, which the page's scrollbar reads). The rules for using them are the brand book's Motion section
  (`design-system/README.md`), which also says which moves the kit already makes. Switch a drawing or a
  travel off under `prefers-reduced-motion: reduce`.
- **A card or label that opens and leaves uses the shared parts,** never keyframes, a duration or a curve of its own.
  - In a stylesheet: `gt-settle($x, $y)` and `gt-settle-leave` for a card, `gt-fade` and `gt-fade-leave` for a label
    or a scrim (`styles/_motion.scss`). They move `translate`, not `transform`, which several cards centre themselves
    with. They also repeat their duration with `!important` under reduced motion, so the cut in `index.css`, the net
    under everything else, leaves them their fades.
  - In a component: `usePresence(open, ref)` keeps the card mounted, and inert, until the browser says its own
    animations are over; never write a timer for it. Give it the element that carries the leaving animation.
    `useHeld` keeps what a leaving card shows when its item has been cleared. The hooks and `motion.ts` are in
    `components/hooks/`.
  - Popover, Modal and Drawer do this for their callers. Keep a dialog's `open` and its content apart: a dialog
    rendered as `{item && <Modal open …>}` goes in one frame, and one whose title comes from a cleared item goes
    blank as it leaves. `glideKey` (Modal, Popover) glides the height when the named content changes. The
    search palette, which is neither, calls `useGlideHeight` itself, with a key that names its rows.
  - A dialog that moves on to a view of its own calls `useModalTurn({ view, turn, open })` and gives the Modal its ref,
    the view as `glideKey` and `onBack` for the arrow left of its title. Set the turn (`'next' | 'back'`) in the same
    update as the view, and none for a skeleton giving way to content: `OfficeHoursModal` is the example. The hook is
    apart from Modal, which the landing page loads, so that the entry chunk has none of it. A card that is not a Modal calls `useTurn` itself (`MessageWidgetPanel`),
    says which elements settle and gives focus its place. A form opened over another dialog takes `onBack` too.
  - Content that opens in the page is a `Fold`, and a list whose items come and go a `FoldList`. A gap goes inside the
    fold, or it stays behind. Mount a FoldList when its data is there, and give a sort, a filter or a page as
    its `resetKey`; its empty message is its `empty`, so the message and the last row never stand together.
  - A table's rows and chips on a line cannot fold: `useKeptItems` (`features/app/hooks/`) keeps one that left until it has
    faded. A row stays in the page until its list drops it, or `useReorder` has no old places to glide the others from
    (`Modules/AssignmentList.tsx`).
  - `Alert` and `InlineConfirm` fold with `open`: render them always, with `open={error !== null}`. FieldShell folds
    its own error line. Without animations (the unit tests) all of them come and go in one commit, as before.
  - A label that changes is a `SwapLabel`. A screen reader has the new one from the first frame.
  - `useStagger(ref, ready)` plays a list's arrival. Call it where the skeleton is, above the list: a list ready on the
    first render does not play. Its `arrivalKey` is the class of the rows on show, not of the selection. `useReorder(ref, { order, moved })` glides `[data-reorder-id]` elements; it reads the
    old places while rendering the new `order`, so the order must be in the state of the component that calls it, or
    above. Measure from a root whose top left corner stays put: one that shrinks from the top hides the move.
  - A sort glides the rows it keeps on screen: `Table` does it by itself. A table drawn by hand gives its rows
    `data-reorder-id` and calls `useReorder(ref, { order: 'name asc', sorted: true })`, with `order` naming the sort and
    not the rows, so that a filter or a page still swaps them at once (`RosterList`, `StudentAssignmentsTable`).
  - A chart draws once, on its first data and on screen: `PieChart` by itself, a page's own SVG marks as
    `features/analytics/utils/useDrawIn.ts` does (a clip over each mark; the page remembers what has drawn, so a table
    toggle does not replay it). Show a skeleton until the first answer, or the drawing is spent on zeros.
  - `ToastStack` draws into `<body>`: look for a toast with `screen`, not in the render's container.
- **A page gets its arrival from the shell,** and does nothing for it: `usePageArrival` (called in `AppView`) plays it on
  the children of `<main>` but the header, as the address commits. `arrivalFor` (`features/app/pageArrival.ts`) decides
  which, from the two paths, the router's navigation type and where the last press was: a fade from the sidebar, the
  header or a dialog; from the right for a press in the page that goes deeper; nothing for Back, a breadcrumb, the header's back button, a link up,
  a redirect (`replace`) or a change of `?…` or `#…` alone.
  - A path is as deep as its parts under `/app`, so a new page needs an entry only when its path does not say how it
    relates to the others. `pageOf` there lists the paths that are one page, whose tabs or panes have addresses: Modules
    and `modules/tsr/…`, TA Review and `ta-review/<assignment>` (Final Reviews is a page beside it), Messages, and
    the Help Center and its guides. Add a new one there.
  - Use `navigate(…, { replace: true })` for a redirect, or the page it leads to arrives a second time.
  - A row of a menu that switches the class carries `data-switches-class`: the page then fades though its address stays.
  - Never leave a `transform`, a `translate` or an animation that fills forwards on a page's root: it becomes the frame
    of everything `position: fixed` in the page. The arrival itself fills backwards only.
- **The sign-in pages' background drifts in CSS** (`features/auth/components/GradientBackGroundWrapper`), by `transform`
  alone, so the page's thread stays idle: animate nothing there that paints (a gradient's stops, `background-position`,
  `filter`). Reduced motion pauses it, with `!important` over the cut in `index.css`, which would send every disc back to
  its start. An error above a form there is a `FormError`: give it a new object for each failure, or the same words twice
  in a row are announced once.
- **The sign-in pages share one wrapper,** `.pageWrapper` in `GradientBackGroundWrapper.scss` (`.embeddedWrapper` inside
  sign-up's sliding panels). It grows with its card and the window scrolls. A page's stylesheet never declares its own:
  they are all global, and the one loaded last would win.
- **The slug crosses the foot of a page once per visit.** Put the kit's `Slug` last in a `position: relative` box with
  24px free at its foot, and give it the router's `location.key` as `visit`. It remembers the visits it has begun, in
  memory, so a skeleton or a refetch does not start it again; leaving the page and coming Back does. Under reduced motion
  it renders nothing. It reads that query itself: importing `lib/useMediaQuery` from a part that loads on demand splits
  the hook out of the entry into one more file for every visitor.
- **An unknown address has a page** (`features/notFound/`), two lazy `*` routes in `App.tsx`: `NotFound` inside the shell
  under `/app`, and `NotFoundPage`, the same between the landing header and footer, everywhere else. A new route needs
  nothing for it. A project, an assignment or a document that is missing keeps its own page's words.
- **The landing page asks where the reader is once,** in `useSectionScroll` (`features/landing/scroll/`). It
  says which section the reader is in, and keeps the reader's place when a change of layout moves that section.
  Take the current section from it, and add no second listener for it. The header, the
  hero's hold (`scroll/useHold.ts`) and the dots (`components/DotField.tsx`) each have a listener of their own.
  The rules they serve are the brand book's "Marketing surface" section.
- **`DotField` (a lazy chunk) draws the landing header** while `data-drawn` is on it: the attribute turns the
  header's CSS morph and the CSS dot grid off, so the two never drive it at once. Change the bar's or the pill's
  size in `components/_header-shape.scss`, never in one stylesheet alone.
- **The app draws the page's scrollbar,** on every route (`features/scrollbar/`). The window is what scrolls on every
  page but Messages, whose two panes scroll: give a new page no scroller of its own, so it gets the bar. `App.tsx` mounts
  `PageScrollBar` once, after the pages, so that it is drawn over their headers; it fetches `ScrollBar`, a chunk of
  its own, from 768px with a mouse or trackpad and outside forced colours. `index.css` hides the browser's bar in the same windows from the first paint, by the same media
  query, so the page is one width with or without a dialog. If the chunk fails, `browser-bar` on `<html>` brings the
  browser's back. WebKit reads `::-webkit-scrollbar` rules when it makes a bar, not when they change, so
  `remakeBrowserBar` has it make the bar again whenever they start or stop applying.
  - The bar is out of sight, and takes no pointer, until `data-shown`: while the page scrolls, while it is held, with
    the mouse in the last 32px of the window, and for a second after. It stays away while `body` has `overflow:
    hidden` (a dialog's lock), because a script can scroll a locked page. For half a second after a change of path a
    scroll is the page being put in its place, and does not show it.
  - What is drawn on it reads `--gt-bar-speed`, `data-direction` and `data-held` from its root: the slug's head does,
    from the same stylesheet, and has no script of its own.
  - `index.css` ends every transition at once under reduced motion, with `!important`. A fade that should keep its time
    there, as this bar's does, sets `transition-duration` with `!important` too.
- **Scrollers inside a page share one thin style,** a rule for everything in `body` in `index.css` (the kit's
  bundle carries it in its base layer). A stylesheet never styles a scrollbar; it may hide one with `scrollbar-width: none`, and
  `scrollStyle.test.ts` lists the four that do.
- **A sheet of dots on the landing page is fixed to the window** (`components/_sheet.scss`: a stage's,
  the course band's and the footer's). Its holder cuts it down to the box with a clip or a mask, which reach a fixed box where
  `overflow` does not. A transform on anything a sheet is in makes that thing the sheet's frame, and the dots jump:
  move what is beside or inside the sheet's holder, never the holder or what it is in.
- **jsdom applies media queries, at its own 1024px by 768px.** What a stylesheet hides there has no role or name
  for Testing Library: query it with `{ hidden: true }`, or by selector.

## The design system, built from the kit

The Design System artifact's code-derived files come from the shared kit and its tokens, not from
design copies. In `frontend/`:

- `npm run design:build` writes `.design-system/project/` (git-ignored build output) as it is
  published: `README.md` (the brand book, below), `tokens.json`, `tokens.css` (tokens.json compiled
  as the format lays it out), `components/bundle.js` (the kit, its hooks and helpers, and `Icon`, as one
  classic script assigning `window.GrepThinkDesignSystem_36e7e3` for a page that supplies React 18),
  `components/bundle.css`, `components/index.d.ts`, React and React DOM 18.3.1 under `components/lib/`, and each card's guide
  and preview, plus `.design-system/report.json` and a summary (the tokens kept in `bundle.css` and why).
  The bundle's `@ds-bundle` header names only the cards, the components with a guide and a preview: the
  page draws a card for every name in it. Companions, hooks and helpers stay on the namespace and in
  `index.d.ts`, each named in the guide of the component it belongs to. The build never writes
  `manifest.json` or `api/`, which are the page's. The scripts are in `scripts/design-system/`, the
  runtime the bundle carries in `design-system/runtime/`, the build config in `vite.design.config.ts`.
- `npm run design:test` runs the kit's own tests on React 18 (`vitest.design.config.ts`): React and
  React DOM 18 from the `react18` / `react-dom18` packages, the ref adapter's JSX runtime, and
  `design-system/runtime/react.ts` for every `react` import (React 19's `ref` prop and
  `useEffectEvent` on React 18). `react-router` stays the real package there.
- `npm run design:check` holds the built tree to the artifact's format, and renders every preview in
  jsdom on React 18 against the built bundle, in both themes for the kit. It also fails when the header names a component without a
  preview or leaves out one with a preview, when an export without a card is named in no guide, when
  `tokens.css` is not `tokens.json` compiled, when the brand book misses an icon or the fonts link, and
  when a published file holds the build machine's path.

Kit source never changes for React 18: a difference belongs in the adapter or the runtime. A kit test
that cannot pass on React 18 for a reason the adapter does not cause goes in
`design-system/react18-skips.json` as `{ "file", "test", "reason" }` (its file is left out of
`design:test`), only once you have shown the adapter is not the cause; the list is empty today and each
entry is reviewed. A kit stylesheet's root classes start with `gt-`; DatePickerField's `dpf` block is the
one other, and the base layer's scope follows whatever the compiled CSS uses.

### Guides and previews

Every folder of `src/components/` (but `ErrorBoundary`, `hooks` and `icons`), and Icon in
`design-system/runtime/`, carries two files beside the component, published as
`components/<Name>/README.md` and `components/<Name>/preview.html`:

- `README.md`, the guide, for a designer or an agent composing a screen. It opens with a one-sentence
  summary (no `#` title: the page adds the name), then `## Use` with `jsx` examples, `## Props that
  matter`, `## The consumer supplies`, `## Do and don't` and `## Themes`, and a `## <Name>` section for each
  companion the folder exports (`AvatarGroup`, `TabPanel`). Plain words, second person, the app's
  vocabulary; invented names and `example.edu` emails. Every element in an example is a bundle export
  or a lucide icon the preview imports, and its opening tag, props and all, is in the preview as
  written: copy examples from the preview, which is type-checked. No `design/` paths and no pull
  request numbers.
- `<Folder>.preview.tsx`, the preview: `export const meta: PreviewMeta = { group, height }` (an object
  literal of strings and numbers; `subtitle`, `component` when the card's export is not the folder's
  name, `expects` for a selector the render must find, as an overlay's role) and
  `export default function <Folder>Preview()`. It imports the kit, lucide-react and react only, shows
  the states a designer picks between with small `ds-caption` captions (the document also styles
  `ds-stack`, `ds-section`, `ds-row` and `ds-grid`), holds state so controls work, renders overlays open
  and in place (`portal={false}`), takes no focus on its own (it would pull focus out of the page
  around the card), and reads no clock. Set `height` to what the card needs at 800px wide, where the
  kit draws its desktop sizes. The preview document adds the Light/Dark control and includes it in
  the generated card height.

The design build compiles each preview against the bundle's namespace (`vite.design-preview.config.ts`),
so a preview proves the published bundle. Previews are left out of the app's build, its coverage, the
icon list and the `react/only-export-components` rule. `lint:design` fails when a component folder lacks
either file, when a preview's `meta` breaks the contract, or when a guide's example is not in its
preview; `design:check` fails when a preview throws, logs an error, renders nothing, misses its
`expects`, or renders differently with the clock a year apart.

### Email cards

The Email group's cards are not kit components. Each is an email the backend renders
(`backend/app/emails/`, `docs/agents/backend.md`), shown from the renders the backend commits to
`frontend/design-system/emails/` (every sample case as HTML and text, the parts sheet, and
`index.json`): the frontend's build runs under Node alone, so it reads those files and never the
templates. `scripts/design-system/emails.mjs` writes `components/Email<Name>/preview.html` and
`README.md` for each email the index lists, and `EmailParts`. A preview is one static document: its
script holds the cases as strings and mounts the chosen one in a shadow root, so the email's own
`<style>` block reaches nothing else, with controls for the case, the width, the look (light, Apple
Mail's dark rules, a simulated inverting client), blocked images, the font and the plain text. The
mark is inlined; nothing is fetched. Its guide has the email sections (`## When it's sent`, `## Copy`,
`## Data`, `## Cases`), not a component's.

The bundle header never names an email card: the page lists it from its folder. `design:check` allows
a folder under `components/` when the header or the email index names it, holds each email preview to
the `Email` group (which a kit preview cannot claim), and fails when one mounts no email, fetches
anything, or shares its name with an export. Never edit the files under `design-system/emails/`: change
the template or `samples.json` and run `python -m app.emails.previews --write` in `backend/`. A backend
test fails while they differ from a fresh render.

### The brand book

`design-system/README.md` is the brand book, published as the artifact's `README.md`: the rules a
designer or an agent follows (content, visual foundations, the marketing surface, iconography, fonts),
with no title (the page shows the system's name) and no index of files. Its Email section holds the
email family's rules. Its "Using this system" section
says what to load and where everything is, since the page of a system synced from code appends nothing.
The build replaces its `<!-- icons -->` line with the icons `Icon` carries. Name a token, a component or
a path in it only when the build has it, or, under `assets/`, when the artifact keeps it.

### Publishing to the artifact

The GrepThink Design System artifact (`https://claude.ai/code/artifact/96b68559-7d84-4da1-b9bd-dbeed3238b0d`)
is synced from code: its index carries `"editing": "code"`, so its page is read-only and generates
nothing, and a change reaches it as a change here and a new publish. `/design-sync` cannot publish this
build (it sends only what its own converter built), so a sync is these steps, in Claude Code with the
Artifact tool, from a clean checkout of `beta` or `main` unless the maintainer says otherwise:

1. Run the frontend gates, then `npm run design:build && npm run design:test && npm run design:check`.
   Stop on any failure.
2. Read the artifact (`action: "read"` with its link alone), list its files (`scope: "files"`), and read
   `_files.json`, the service's list of its files with their sha256. Keep both.
3. Publish every built file whose sha256 differs, from `root` `frontend/.design-system`, each at
   `project/<its path>`, at most 255 paths a call. A card that left the kit moves aside in the same
   call: its files go to `project/archived/components/<Name>/`, exactly as you last read them, and their
   old paths are sent as `null`.
4. Last and alone, `project/design-system.json`, read again right before: every key kept but
   `lastChange` (`by` the maintainer, `via` `Claude Code · grepthink2.0@<short sha>`, `at` now, a
   `note` of at most 280 characters), `libraries`, `namespace` and `editing` (`"code"`).
5. Read `_files.json` again and compare each built file's sha256, then open the page: no card says
   "No preview yet". Report what changed, by path, and the commit published.

A sync owns `README.md`, `tokens.json`, `tokens.css`, `components/bundle.js`, `components/bundle.css`,
`components/index.d.ts`, `components/lib/**`, `components/<Name>/**` for the cards (the Email cards too), and those
keys of the index.
It leaves everything else as it is: `archived/`, `assets/`, `explorations/`, `uploads/`,
`design_handoff_*/`, `PORTING.md`, and the `api/` cards the page wrote while it was editable.

## The staff TSR viewer

`features/app/components/TSRS/viewer/` is the one view of TSR responses for staff: Modules' "TSRs by
team" and TA Review both render `TsrViewer`, and `useTsrAddress` keeps the team and the TSR in the address.

- **The browser compares the answers,** in `viewer/labels.ts`: one team, one TSR and one question at a
  time. Its rules and limits were measured on answers read by hand
  ([the spec](../superpowers/specs/2026-12-22-tsr-view-design.md), "Labels"). Change one only with a new
  measurement, never to make a graph look better. `viewer/__tests__/fixtures/` holds made-up teams with
  every label they should get.
- **No text calls an answer copied,** a duplicate, plagiarized or cheating, in the code either: "shared
  text" and "reworded" say what two answers have in common, not who wrote first or why. The sentences
  live in `viewer/words.ts`, and a test searches the viewer's source for those words.
- **`useTsrStore` has two ways in.** A team's own route (`GET /api/projects/{id}/tsrs`) fills that team's
  part of every TSR; a TSR's overview (`GET /api/assignments/{id}/tsr-overview`) fills every team's part
  of that TSR. The page reads parts from the store, whichever read brought them, and nothing is read
  twice except by "Try again". So whatever changes an assignment outside the viewer must start it
  afresh: Modules does when its Assignments tab creates, saves or deletes one (`onChanged`), and the
  team stays. The overviews of all TSRs are read only once the Team menu needs its
  counts, three at a time.
- **The check on close calls** (`useTextChecks`) is off until the server says `text_checks: true`. It is
  asked only about what is on screen, and only about close calls the words leave as own words. It can
  add "reworded" from 70% sure, and never changes a label the words gave. When it doesn't answer, the words decide and the page says nothing.
- **What moves, once.** The TSRs arrive with the viewer's first answer, and with no other (a team, a view, a filter, a
  retry). The first graph's lines draw when their card has arrived and they are on screen; anything pressed ends that,
  and `onDrawn` says it is over when the browser does, at once with no lines. After a wait for the check, the lines
  fade in together and do not draw. A TSR closed from its stuck header scrolls to its own top in the same frame, so the
  header stays under the pointer while the body folds.

## Help Center

`features/help/` is `/app/help-center/:guideId?`: short guides for the reader's role in the selected class, each step one
sentence and one picture ([the spec](../superpowers/specs/2026-12-28-help-center-design.md)). Its content is code, in the
page's lazy chunk.

- **When a page a guide shows changes, look at the Help Center.** A step's picture is a **scene**: a piece of that page
  drawn again from the kit with invented data, not a screenshot. Search `content/guides/` for the file you changed (a
  scene's `from`), and open those guides at `/app/help-center/<guide id>`, signed in as
  their role.
- **The scene test** (`content/__tests__/content.test.tsx`) fails when a word in a scene's `says` is no longer in its
  `from` file: correct the scene and the step's sentence, not only `says`. It cannot see a control that moved, or a word
  that is still in the file and no longer shown.
- **A guide is one file,** `content/guides/<id>.tsx`, which exports `guide` and `scenes`. To add one:
  1. Its id is in `content/sets.ts`, under one role. An id there with no file yet is not listed on the page. A task that
     two roles do has an id, and a guide, for each.
  2. Write two to four steps, each one sentence of at most 14 words with the control's name in bold, as the screen names
     it. The title is at most four words. Open the real page while you write.
  3. Draw a scene for each step from the kit, the parts in `content/parts/` and the people in `content/sample.ts`, with
     `data-spot` on the one control the step is about. The rules are in
     [SCENES.md](../superpowers/handoffs/2026-12-28-help-center/design-answer/SCENES.md).
  4. An icon that `guideIcons.ts` does not list goes there.
  5. Look at every step at desktop width and at 375px, light and dark: one ring, on the right control, with a tag that
     covers no words.
- **"Take me there"** opens a page by its address, or Join Class and Create Class through `lib/openClassDialogs.ts`, which
  have none. The shell closes its dialogs when the path changes, so ask for one only once the new address is in place.

## Tests

- Vitest runs in its `vmThreads` pool (`vite.config.ts`): one jsdom per worker, a fresh `window`
  per file. Objects that come from Node APIs or jsdom internals live in another realm there, so
  `toStrictEqual` on a `Response.json()` result or `structuredClone` output, or `instanceof Error`
  on an error a Node built-in threw, can fail where `toEqual` passes; compare with `toEqual` or
  check the shape. `isolate` has no effect in that pool, and a worker is recycled past
  `vmMemoryLimit` rather than garbage-collected.
- Shared helpers are in `src/test/`; use them instead of a copy. `Where` shows the router's address,
  `deferred` is a promise the test settles (for what happens while a request is open), and
  `jsonResponse` is what `fetch` answers. jsdom has no animations, so a leaving card goes in the commit that closes it;
  `stubMotion()` (`src/test/motion.ts`) gives the document the motion tokens and running animations, `finish()` ends
  them, and `played` holds every `element.animate()` call. Call its `restore()`. `findBy…` and `waitFor` wait up to 4 seconds (`setup.ts`), so
  a busy machine doesn't fail a test.
- `features/messages/__tests__/fakeRealtime.ts` stands in for Supabase's live connection: a test sends a
  row or a status through it, and only the channels whose filter fits receive it.
- Vitest keeps compiled modules on disk (`frontend/node_modules/.vitest-cache`), and that cache misses
  a change to a Sass partial: a stylesheet that `@use`s the partial keeps its old CSS. After changing a
  partial, run `npx vitest --clearCache` in `frontend/` before trusting a test that reads styles. CI
  starts from a clean install.
- A stylesheet test (`cssRules()`) checks what protects usability: phone touch targets, reduced motion,
  focus rings, what stays visible, reachable or scrollable, which of two rules wins, or a TypeScript
  constant that matches the sheet. It never restates a look (a colour, border, font or spacing).
- A new text and background pair goes into `scripts/__tests__/contrast.test.mjs`, which measures the
  tokens' WCAG contrast in both themes.

## Checking the signed-in UI locally

- **Local preview pages** (`frontend/<name>-mock.html` and their entry file in `frontend/src/`) stay
  local:
  - list them in `.git/info/exclude`;
  - never commit them;
  - move them out before switching to a branch that lacks what they import, or lint and build fail
    there.
- **Reuse a harness before building one.** `ls frontend/*-mock.html` on the machine you are on: a harness renders
  the real pages with the class context, auth and `api` stubbed, a pinned clock and `?role=` / `?case=` switches.
  Open its own page (`/<name>-mock.html`), not `/`. Under StrictMode the first request is made twice, so a stub
  that fails "the first call" never shows its error state. A MemoryRouter harness cannot test the browser's Back.

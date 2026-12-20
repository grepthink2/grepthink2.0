# Project showcase page: design

Date: 2026-12-19. Status: approved by the maintainer on 2026-12-19.

## Intent

GrepThink's public site gets a second page, `/projects`, that shows what CSE 115 teams have built:
industry-sponsored projects from CSE 115B/C and student-led projects from CSE 115A.

The reader is a prospective sponsor: an engineer or manager at a Bay Area tech company deciding
whether to bring a project to the course. The page has done its job when that reader sees real
outcomes for companies like theirs and follows the call to action to get in touch.

## Goals

- A public page with two tabs, "Sponsored projects" and "Student projects", opening on Sponsored.
- Each project is a card: thumbnail, title, sponsor or term, one-line description.
- Opening a card shows the project in a dialog built from the shared kit: summary, outcome, poster,
  team, links. Every project has its own URL.
- Launch content: five sponsored projects and DAWLab (listed under "Launch content").
- A closing call to action, "Sponsor a project", that goes to `/contact`.
- A note that states the UC Santa Cruz affiliation.

## Non-goals

- No backend, table, endpoint or storage. Content is a file in the repo.
- No instructor authoring and no second university. Both are wanted later; see "Later".
- No search, filters, video, or per-project pages beyond the dialog.
- No change to the contact form.

## Anti-goals

- The landing page's entry download must not grow: nothing from this page is imported statically by
  `App.tsx`, `LandingPage` or the landing `Header`.
- The page must not claim something the source does not say. Every outcome line comes from the
  team's poster or the CSSPP project page. In particular, it never says a past project was built
  with AI agents unless its poster says so.
- No copy of a shared component's markup or CSS (`npm run lint:design` enforces this).

## Constraints

- Public route, no sign-in, no API call. It renders with the backend down.
- The landing surface has its own marketing tokens (`features/landing/_landing-tokens.scss`); the
  page chrome (header, footer, bands) uses them, and cards and the dialog use the shared kit.
- The gates in `AGENTS.md` ("Before you commit"), including the `index-*.js` size check.

## Approaches

1. **Static page first (chosen by the maintainer).** Projects live in a typed config file; adding
   one is a pull request. Fastest to ship, no database change. Instructor authoring later replaces
   the data source and migrates the content.
2. **Database now, form later.** A projects table scoped by institution, images in storage, a public
   read endpoint; the instructor form follows. Settles the data shape early at the cost of a
   hand-applied migration and a page that depends on the API.
3. **Everything at once.** Table, endpoint, page and instructor form in one change. Largest review;
   the company-facing page waits on the form.

The maintainer picked 1. To keep the later move cheap, the config's record type is shaped like the
future table row (see "Data").

## Decided with the maintainer

- Audience: prospective Bay Area sponsor companies.
- Two tabs on one page.
- A card opens to details that use the current design system.
- All sponsored projects on the CSSPP showcase are CSE 115B/C.
- Posters, sponsor names and student names may be shown; the page carries a UCSC affiliation note.
- DAWLab's source is `github.com/omrynskyi/DAWLab`; more student projects will follow.
- Static page first.
- An institution select on the page, with UC Santa Cruz as its only option for now.
- Five sponsored cards in a three-column grid, with the gap left as it is.

## The design (the author's calls unless marked above)

### Routes

- `/projects`: the page. `?tab=student` selects the Student tab; no parameter means Sponsored.
- `/projects/:slug`: the same page with that project's dialog open, on that project's tab.
  An unknown slug redirects to `/projects`.
- Both are `lazy()` routes inside the existing public `Suspense` group in `App.tsx`.
- Closing the dialog navigates to `/projects` (with `?tab=student` for a student project). Opening a
  card pushes a history entry, so Back closes the dialog.
- `ScrollToTop` in `App.tsx` scrolls up on every path change; it skips moves within `/projects`, so
  the grid behind the dialog keeps its place.
- `/app/projects` (the signed-in list) is unrelated and unchanged.

### Page, top to bottom

```
[ landing Header: Features · Projects · Contact · Sign in · Get started ]

  Eyebrow    PROJECT SHOWCASE
  Headline   Built by UC Santa Cruz students. Shipped for real teams.
  Lead       one or two sentences (proposed copy below)

  [ Sponsored projects (5) ]  [ Student projects (1) ]     [ UC Santa Cruz v ]
        ^ kit Tabs                                          ^ kit Select

  +-----------+  +-----------+  +-----------+
  | thumbnail |  | thumbnail |  | thumbnail |                 <- kit Card, 16:10 image
  | Title     |  | Title     |  | Title     |
  | Sponsor · 2024-25        |  ...
  | One-line description     |
  +-----------+  +-----------+  +-----------+

  [ closing band: "Bring a project to CSE 115"  ( Sponsor a project ) ]
  Affiliation note
[ landing Footer ]
```

- Institution select: the shared `Select`, compact, at the right end of the tab row, level with
  the tabs. It scopes the list the way the tabs do, so it sits with them and the intro stays clean.
  Its accessible label is "Institution"; it shows the institution's name with no visible label.
  On a phone it sits on its own line above the tabs, left-aligned at its natural width.
  Its options come from an `institutions` list in the config (`{ id, name }`), one entry today, and
  the page shows the records whose `institution` matches. With one institution the URL carries no
  institution parameter; when a second arrives, `?institution=<id>` selects it and the intro copy
  moves into the institution's entry. Neither is built now.
- Grid: three columns on desktop, two on tablet, one on phone.
- Header and footer are the landing's own, each with a new "Projects" link to `/projects`.
- The closing band reuses `ClosingBand`'s look; its button goes to `/contact`.

### Card

- A showcase card built with the feature's own classes: one router link (`to="/projects/<slug>"`)
  wrapping the image, then the text. The kit `Card` has no media slot and its interactive form
  takes no custom header, so it cannot put an image above the title without overriding its header
  rules. Radius, border, shadow and type come from the design tokens, so it reads as a kit card.
  The alternative, a `media` prop on the kit `Card`, is a design-system change and is not part of
  this work.
- Thumbnail: a 16:10 image cropped ahead of time from the poster's main figure (or a product
  screenshot where one exists), with descriptive alt text.
- Sponsor shown as its logo, at one height above the title, with the sponsor's name as alt text.
  Logos come from the sponsor's own site (SVG where it has one) or its CSSPP project page, and live
  under `assets/showcase/logos/`. A sponsor without a logo falls back to its name in a `Tag`. In the
  dark dialog the logo sits on a light plate, since the logos are drawn for light backgrounds.
- Meta line: sponsor and academic year for sponsored projects; term for student projects.
- Tagline: one sentence, at most 110 characters, saying what the product does.

### Detail dialog

- The shared `Modal`, `size="lg"`, loaded lazily (its code and the poster image load on first open).
- Title: project name. Subtitle: sponsor · academic year · course.
- Body, in order: summary (one or two short paragraphs); "Outcome" (one highlighted line, when the
  source states one); the poster image, which opens full size in a new tab, with a "Poster (PDF)"
  link; "Team" (student names); links (live site, repository, CSSPP page).
- Sponsor staff named on posters are not listed.
- Esc, the scrim and the close button close it, through `useDialog` as everywhere else.

### Data

`frontend/src/features/landing/showcase/showcase.config.ts` exports the list. One record:

| Field | Notes |
| --- | --- |
| `slug` | unique, URL-safe |
| `kind` | `'sponsored'` or `'student'` |
| `institution` | `'ucsc'` for every record now; the future row's institution |
| `title`, `tagline`, `summary` | `summary` is a list of paragraphs |
| `sponsor` | name; absent for student projects |
| `term` | `'2024-25'` and the like |
| `course` | `'CSE 115B/C'` or `'CSE 115A'` |
| `outcome` | optional one line, sourced |
| `team` | student names |
| `thumbnail` | imported image, with alt text |
| `poster` | optional: imported image, alt text, PDF URL |
| `links` | label and URL pairs |

- Images live under `frontend/src/assets/showcase/` and are imported, so the build hashes them and
  the browser fetches each only when it is shown. Thumbnails are WebP about 800 px wide; posters are
  WebP at 1920 px.
- Poster images are copied into the repo. Poster PDFs stay where they are (CSSPP or Google Drive)
  and are linked.

### Launch content

Sponsored (CSE 115B/C), text taken from each poster and CSSPP page:

1. Attack of the LLMs: Brinqa, 2024-25
2. Experiment Visualization Tool: Arsenal Bio, 2024-25
3. X-Ray Artifact Detection Automation: Oxford Instruments, 2023-24
4. Dell LCBot: Dell Technologies, 2023-24
5. Island Earth Odyssey: See Change Now, 2023-24

Student (CSE 115A):

1. DAWLab: version control for music producers. Text and screenshot from the repository README.

### Who produces the content

The builder does, as part of this change: summaries, outcome lines, team names and PDF links from
each poster and CSSPP page; poster images downloaded, converted and cropped; DAWLab's text and
screenshot from its README. Each record carries a `source` comment naming the poster or page its
text came from. The maintainer reviews the text in the pull request. Downloading the posters needs
the maintainer's go-ahead when the work starts.

The Student tab means CSE 115A, student-led projects; DAWLab is its first entry.

### Proposed copy (for the maintainer to edit)

- Lead: "Every year, companies bring real problems to UC Santa Cruz's CSE 115 software engineering
  series, and student teams ship working software for them. Today's teams plan and build with AI
  agents from the first sprint."
- Affiliation note: "Projects shown here were built by UC Santa Cruz students in the CSE 115 series.
  Sponsored projects ran through the Baskin Engineering Corporate Sponsored Senior Projects Program.
  Company names belong to their owners."

The lead's second sentence is the author's reading of "a focus on agentic-led development". It is a
statement about current teams only.

### Tests

- Config: slugs are unique, every record has a thumbnail with alt text, taglines fit the limit,
  sponsored records have a sponsor.
- Page: opens on Sponsored; `?tab=student` selects Student; switching tabs updates the URL.
- Dialog: `/projects/<slug>` opens it on the right tab; closing returns to the list; an unknown slug
  redirects.
- Header and footer link to `/projects`.
- The institution select lists every configured institution and shows UC Santa Cruz.

## Left to the builder

- File layout under `features/landing/showcase/`, class names and spacing.
- How the tab state maps to the URL (`useSearchParams` or equivalent).
- Whether the header's five items fit on a phone or "Projects" joins "Features" in what hides.
- Checking the kit `Card` and `Modal` on the marketing surface in light and dark themes.
- A line for the page in `frontend/public/llms.txt`.

## Open content (needed before launch, not before building)

- DAWLab's team and term.
- The other student projects.
- The maintainer's edits to the proposed copy.

## Later

When instructors add projects themselves, each config record becomes a row keyed by institution,
images move to storage, and the page reads a public endpoint. Other universities then get their own
list by institution. Neither is part of this change.

# Prompt for Claude Code — dark theme for the app, 2026-12-17

Paste the text below into Claude Code at the repo root (`grepthink2.0`). Work in a new worktree from `origin/beta`,
and copy this folder into it if it is not on that branch yet.

---

Read `docs/superpowers/handoffs/2026-12-17-dark-theme/README.md` and open `preview.html` beside it in a browser
(switch Theme to Dark, then try the three greens). Then give the signed-in app a dark theme.

This is a feature (AGENTS.md). Write one spec first, under `docs/superpowers/specs/`:

- §2's decisions are agreed: §10 records my answers. The few marked ⚑ are yours to settle; say what you chose.
- §5's token names and values are exact. `preview.html`'s first four style rules are the reference for how the
  light block, the dark block and the aliases of aliases are laid out.
- Run Appendix B again and correct §6's counts in the spec: the code has moved since `2a023cb6`.
- Decide what the handoff leaves to you (the lint ratchet's shape, the theme module's name and API, where the
  Settings control sits, how dark stays off until the sweep is done, how a public page keeps its portals light)
  and say what you decided.

Wait for my approval of the spec. Then build §7 in order, one pull request per step into `beta`. Steps 1 to 4 must
leave the light theme pixel-identical: compare screenshots of the kit cards and the main screens before and after,
at 1280 and 390 wide. From step 5 on, check §11 in a browser, reading contrast from computed styles. Ask me before
publishing to the Design System artifact and before merging.

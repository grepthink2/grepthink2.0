# Prompt for Claude Design — the landing page's slug scrollbar, 2026-12-25

Attach `README.md` from this folder, then paste the text below into the GrepThink design project.

---

Read the attached brief. Design the scrollbar for GrepThink's landing page as a banana slug: a green body that
stretches longer and a little thicker the faster the reader scrolls, with a yellow head at its leading end whose
two eye stalks ("antlers") come out while it moves, in either direction, and go back in when it rests.

The green body already exists and works; §2 of the brief says exactly what it does and what it exposes
(`--gt-bar-speed`, `data-direction`, `data-held`, and an empty element at the leading end for the head). Design
the head, the antlers and their motion on top of that.

Three things matter most:

1. It must read as one animal, not a bar with a sticker on it. The head, the stretch and the antlers should move
   as parts of the same body.
2. Turning round. Readers reverse direction constantly. Show me the frames in between, not only the two ends.
3. It must stay inside the product's motion grammar: the tokens in §3.4 of the brief, `transform` and `opacity`
   only, and nothing moving while the reader is still.

Use the slug mark in this project (`assets/slug.svg`) for the stalks and the colours, and only `--gt-*` tokens.
Keep the whole thing within 14px of the page's right edge.

Send back what §5 of the brief lists: a working preview page with a speed slider and a direction switch, a frame
sheet on light and dark, the SVG, a table of every value by state, and your answers to §3. Tell me what you are
unsure of, and anything in the existing body you would change.

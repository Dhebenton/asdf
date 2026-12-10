# Project brief

## Scope
- Repository: `daniilveylorn/ETR`, branch: `slight-changes`.
- Follow `CLAUDE.md`. Work on one instructed task at a time. Never merge into main or deploy.

## Completed changes
- Contact team slider, category order, page alignment and service map labels were committed in `a5a7f21`.
- Refined shared team cards with slightly larger type, improved padding and spacing, aligned contact details, a larger and darker plus icon, and no repeated position heading at the top.
- Converted the repository instructions from `AGENTS.md` to `CLAUDE.md`.

## Testing
- Used Playwright with Chromium to compare team card screenshots before and after the typography changes at 1440, 768 and 390 pixel widths. Checked contact alignment and content fit for all three cards at each width.
- Captured the plus icon update at the same widths and visually inspected the mobile result. `git diff --check` passed.
- The local preview previously ran at `http://127.0.0.1:18765/pages/contact.html`; restart it if needed.

## Implementation notes
- Shared team card rules are in `styles.css` and `breakpoint.css`. Cards appear on the home, about and contact pages; `about-page.js` renders the team slider content.
- The upper position label remains in markup but is hidden by CSS. The position beneath the card remains visible.

## Outstanding tasks
- No known outstanding implementation task. Wait for the user's next instruction.

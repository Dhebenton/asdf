# ETR Tehnika

## Scope
- Work only on `daniilveylorn/ETR-Tehnika:side`.
- `live` is the operational baseline; merge only after testing and approval.
- Never modify reference repositories or production.

## References (read-only)
- `ETR-Tehnika:live` — existing functionality and visual identity.
- `daniilveylorn/etr-codex:main` — Figma redesign.
- `etr-codex:responsive` — responsive reference.
- `etr-codex:ai-design`, `etr-codex:temp/catalogue-filter-variants`, `daniilveylorn/temp-etr` — experiments.
- `Dhebenton/asdf` — original production repository.

## Implementation
- Improve the live site incrementally, one component at a time.
- Use the redesign for layout, proportions and hierarchy, not pixel-perfect replication.
- Retain existing blue brand identity; use Archivo globally.
- Derive dimensions, spacing and styling from existing site conventions.
- Reuse components, classes and design tokens; inspect existing code before editing.
- Use semantic, accessible, responsive markup and minimal CSS. Remove redundant Figma wrappers and unnecessary absolute positioning.
- Preserve Sanity integration, translations, stable ID-based filtering and existing business functionality.
- Never invent Sanity fields, mappings or filter logic. Clarify unknown data structures.
- Avoid unrelated refactors, dependencies and unsolicited styling.

## Verification
- Run applicable existing checks and browser-test affected functionality.
- Keep diffs focused; report changes, test results and blockers concisely.

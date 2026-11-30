# UI/UX Refinement — Decision Record

Applied using the `web-design-engineer` skill (ConardLi/garden-skills).

## Design Read

```yaml
artifact: internal operational dashboard (hotel purchasing / requisitions)
audience: purchasing admins + department staff on desktop and Lenovo Tab M8 tablets
visual-language: quiet-luxury hospitality operations — maroon/gold identity, editorial serif
  page titles, Inter UI text, hairline surfaces, one severity colour scale
mode: redesign-preserve
visual-variance: 4     # current 6; stabilise the grid, calm the competition between cards
motion-intensity: 3    # current 6; state feedback only, no decorative pulses
information-density: 8 # keep; this is a scanning tool
asset-dependence: 3    # existing logo + background photo are enough
brand-fidelity: 9      # maroon #4a0404, gold #c5a028, Playfair Display, "Sunlight Hotel, Coron"
```

## Preserve

- Maroon + gold brand identity, serif page titles, the Sunlight wordmark.
- All navigation labels, routes/views, filters, table columns, form fields and order.
- All business logic, data fetching, permissions and print workflows.
- User-configurable background image, Lightest Mode, dark mode.

## Improve

- **Typography**: 385 uses of `font-black` (900) and 108+ uses of 8–9px labels were
  unreadable; normalised to 800 weight and a 10px floor. Page titles get a real scale.
- **Hierarchy**: every screen now opens with the same header rhythm — serif title,
  one-line purpose, actions right-aligned.
- **Colour discipline**: one severity scale (maroon = brand, gold = attention,
  rose = critical, emerald = healthy). Removed indigo/navy/purple accents that
  competed with the brand.
- **Surfaces**: 32/24px radii and heavy glass reduced to a radius grammar
  (cards 16px, controls 12px, pills full), hairline borders, quieter elevation.
- **States**: consistent hover / focus-visible / active / disabled / loading / empty.
- **Motion**: decorative pulse/ping removed; state transitions 150–200 ms with a
  `prefers-reduced-motion` path.
- **Accessibility**: readable label sizes, focus rings, contrast-safe gold for text,
  touch targets ≥ 40px in the mobile dock.

## Remove

- Decorative maroon bar + 9px uppercase section labels.
- Emoji used as icon substitutes (⚡, ✓, ★) in product chrome.
- White text-shadows used to rescue low-contrast headings over the photo background.
- Two competing header action clusters on the requisitions screen.
- 12 font-weight-900 labels competing on one card.

## Protected contracts

Views/routes (`dashboard`, `requisitions`, `print-studio`, `new-request`, `inventory`,
`department-head`, `settings`), localStorage keys, Supabase/service calls, print
selectors (`#printable-area`, `.page-sheet-container`), form field names and order,
`id=` attributes used by selectors, and the whole server (`server.ts`, `services/`).

## Not changed

- `server.ts`, `services/*`, `api/*` — no server-side edits.

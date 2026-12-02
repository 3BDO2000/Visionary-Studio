# Project memory

## Product intent & audience

- AI-powered photo editor web app focused on background replacement and image retouching.
- Users issue text-based commands for continuous AI processing of image edits.
- Audience spans desktop and mobile; mobile experience is a first-class requirement.
- Background replacement engine is a core feature with a large built-in preset library.

## Brand personality & voice

- Technical, task-oriented communication style.
- Status updates emphasize verification (typecheck, build pass) and honest caveats about untested UI.

## Visual design & UX direction

- **Layout**: Desktop uses side-by-side editor (canvas + tool panel). Mobile enforces single-column, canvas-first with tool panel hidden behind a toggle button; tapping a tool reveals the panel below the canvas.
- **Canvas**: Height-capped to stay fully visible on small screens; appears at top on mobile.
- **Background Studio UI**: Searchable, category-filtered preset grid with categories: Studio, Nature, Water, Urban, Sky, Abstract, Floral, Seasonal, Textures, Travel, Digital, Monochrome (~180 presets).
- **Apply modes**: Instant local blend (subject segmentation + lighting match), AI seamless composite (backend route), manual backdrop layer.
- **Lighting-match**: Toggle switch available in background panel.
- **Editor structure**: Tabbed/paneled tool interface (retouch panel, background panel).

## Decisions, constraints & rationale

- **Backend route**: Background replacement lives at `/api/ai/bg-replace` with full validation; rebuilt to eliminate prior 404s.
- **Preset library fully local**: 184 presets compiled in-app; all thumbnails/backgrounds generated on canvas — no external fetching, preventing network failures.
- **Preset data integrity**: Earlier data corruption in preset definitions was repaired.
- **Mobile responsiveness**: Hard-enforced single-column on small screens; canvas-first ordering; toggle-based panel visibility.
- **Tech stack**: Vite + React; TypeScript (typecheck required); production build verified.
- **i18n**: Translation keys used in UI components, indicating multi-language support infrastructure exists.

## Open questions & assumptions

- Mobile canvas-first layout and panel toggle have not been visually verified in a browser — needs hands-on device testing.
- Continuous AI processing for subsequent text commands: integration depth and command parsing flow not yet detailed.
- Subject segmentation implementation (local vs. model-based) not fully specified.
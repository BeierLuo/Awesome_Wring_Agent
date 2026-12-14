# Caret changelog

## 2026-12-12-04 — Build local installable macOS release package Caret.dmg (0.3.23)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.23` via `python3 macos/build.py --release --version 0.3.23`, including clearing cross-library reference selections via「全不选」(`2026-12-12-03`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.23), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-12-03 — Make Deselect All clear reference selections across all libraries

- Updated `#strategy-clear-visible`（「全不选」）in `ui/writing-strategy.js` so it is enabled whenever any reference paper is selected across any library (`strategySelected.size > 0`) and clears the entire `strategySelected` set in one click instead of leaving hidden cross-library selections behind.
- Verified `test_localization.py` and `test_writing_strategy_ui.cjs` (if present) / `git diff --check`.
- Status is source only.

## 2026-12-12-02 — Build local installable macOS release package Caret.dmg (0.3.22)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.22` via `python3 macos/build.py --release --version 0.3.22`, including the hardened LaTeX compile-error repair engine and registered `latex_fixer.py` bundle manifest (`2026-12-12-01`).
- Verified `dist/Caret.app/Contents/Resources/app/latex_fixer.py` exists, `codesign --verify --deep --strict dist/Caret.app` passed, and `hdiutil verify dist/Caret.dmg` checksum VALID.
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.22), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-12-01 — Harden LaTeX compile-error repair

- Preserve multiple local repairs to the same source file and clean all duplicate BibTeX entries in a reported file, retaining the first entry for each key. Add repairs for common missing packages, uniquely matching project paths, pdfLaTeX Unicode math symbols, and unescaped characters in obvious prose contexts.
- Track nested files and wrapped paths in compiler diagnostics. Give AI diagnosis log excerpts around errors and check the selected assistant configuration before offering the AI action.
- Validate patch checksums and original spans before writing, reject overlapping or stale edits, and reopen the affected source after applying fixes. Updated `latex_fixer.py`, `server.py`, `ui/split-workspace.js`, `ui/translations-en.json`, and regression tests. Registered the fixer in `.gitignore`, `macos/build.py`, and `windows/build.py`.
- Passed 43 targeted Python tests, `test_split_workspace.cjs`, and `git diff --check`. On temporary projects, pdfLaTeX built a PDF after applying the combined patch and BibTeX succeeded after removing two duplicate keys from a single reported entry. Tectonic logs and AI responses were verified with fixtures.
- Status is source only.

## 2026-12-11-43 — Fix verbatim-duplicate BibTeX entry removal in latex_fixer.py

- Updated `_extract_bib_entry_at_line` and added `_make_unique_deletion_patch` in `latex_fixer.py` so verbatim-identical duplicate BibTeX entries automatically expand surrounding context lines to build a unique deletion patch instead of being skipped when `count > 1`.
- Added unit test `test_local_fix_verbatim_identical_bib_duplicate` in `tests/test_latex_fixer.py` (4/4 passing) and verified against a real `Repeated entry` build log.
- Status is source only.

## 2026-12-11-42 — Build local installable macOS release package Caret.dmg (0.3.21)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.21` via `python3 macos/build.py --release --version 0.3.21`, including Mode A LaTeX compile-error diagnosis, diff preview, and one-click fix & recompile (`2026-12-11-41`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.21), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-41 — Add Mode A LaTeX compile-error diagnosis, diff preview, and one-click fix & recompile

- Added `latex_fixer.py` with structured `pdflatex`/`latexmk`/`bibtex`/`tectonic` error parsing, Layer 1 instant local rule fixes (missing `\best`/`\second`/`\first`/`\third` macros, missing theorem/proposition environments, `algorithmic` vs `algpseudocode`, `algorithm` vs `algorithm2e` conflicts, BibTeX repeated entries), Layer 2 AI deep diagnosis via strict JSON Schema, and atomic `apply_fixes` with `.latex/history` backup and rollback.
- Wired `POST /api/latex/diagnose-fix` and `POST /api/latex/apply-fix` in `server.py`.
- Added `#pdf-fix-compile`（「修复编译错误」）in the PDF toolbar (auto-shown on failed builds) and `#compile-fix-dialog` in `ui/index.html`, `ui/split-workspace.js`, `ui/project-browser.css`, `ui/claude-theme.css`, and `ui/translations-en.json` with clickable jump-to-error-line, per-patch checkboxes, red/green diff preview, optional「改用 AI 深度诊断」, and「应用修复并重新编译」.
- Added `tests/test_latex_fixer.py` (3/3 passing) and UI coverage in `tests/test_split_workspace.cjs`; verified `test_latex_fixer.py`, `test_latex.py` (15/15), `test_http.py` (15/15), `test_localization.py` (3/3), and `test_split_workspace.cjs` (PASS).
- Status is source only.

## 2026-12-11-40 — Build local installable macOS release package Caret.dmg (0.3.20)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.20` via `python3 macos/build.py --release --version 0.3.20`, including inline file rename, drag-and-drop upload, and delete in the LaTeX project file tree (`2026-12-11-39`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.20), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-39 — Support inline file rename, drag-and-drop upload, and delete in the LaTeX project file tree

- Added `rename_file`, `upload_files`, and `delete_file` in `latex_project.py` with path safety checks, collision/main-document guards, `.latex/history` backups, atomic rollback, and automatic section/main-file sync; wired `/api/latex/rename`, `/api/latex/upload-files`, and `/api/latex/delete-file` in `server.py`.
- Upgraded the left file tree (`ui/project-browser.js`, `ui/project-browser.css`, `ui/claude-theme.css`, `ui/split-workspace.js`, `ui/translations-en.json`) with per-file hover actions (`✎` inline rename with `Enter`/`✓`/`Esc` and `×` delete with confirmation), a `+ 添加文件` toolbar picker, and drag-and-drop upload onto either the project root or any subfolder (e.g. `figs/`).
- Added unit tests in `tests/test_latex.py` and `tests/test_split_workspace.cjs`; verified `test_latex.py` (15/15), `test_http.py` (15/15), `test_localization.py` (3/3), and `test_split_workspace.cjs` (PASS).
- Status is source only.

## 2026-12-11-38 — Build local installable macOS release package Caret.dmg (0.3.19)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.19` via `python3 macos/build.py --release --version 0.3.19`, including blank-line paragraph splitting inside inserted/deleted diff blocks (`2026-12-11-37`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.19), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-37 — Split blank lines inside inserted/deleted diff ops into separate paragraphs

- Updated `renderDiff` in `ui/latex-preview.js` so `ins` and `del` operations split on blank lines (`\n\n`) and call `flushNewPara()`, rendering newly inserted paragraphs and following revised paragraphs as distinct `<p>` blocks instead of running them together.
- Added unit test #15 in `tests/test_latex_preview_ui.cjs` (15/15 passing) and verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-36 — Build local installable macOS release package Caret.dmg (0.3.18)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.18` via `python3 macos/build.py --release --version 0.3.18`, including the duplicate diff-card fix and unequal-length per-paragraph alignment (`2026-12-11-35`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.18), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-35 — Fix duplicate diff cards from hidden markdown-source pre and split unequal-length full rewrites per paragraph

- Skipped `.markdown-source` and `.reading-trace` `<pre>` elements in `enhanceChatEntry` (`ui/latex-preview.js`) so full-section diff cards are never rendered twice for the same reply.
- Upgraded `splitEditByParagraphs` with `alignChangedSlice` (paragraph word-overlap DP alignment) so even when a full-section rewrite modifies every paragraph and adds/removes paragraphs around an unchanged `figure`, each revised paragraph splits cleanly into its own interactive card instead of collapsing into 2 giant blocks.
- Added unit tests #13–#14 in `tests/test_latex_preview_ui.cjs` (14/14 passing) and verified `test_latex_preview_ui.cjs`, `test_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-34 — Build local installable macOS release package Caret.dmg (0.3.17)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.17` via `python3 macos/build.py --release --version 0.3.17`, including all Codex-reviewed hardening fixes for interactive logical-paragraph diff cards (`2026-12-11-33`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.17), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-33 — Harden interactive diff cards per Codex review (role/mode/snippet guards, Markdown coverage, baseVersion & rollback)

- Fixed all 4 P1 findings from Codex's code review of `ui/latex-preview.js`:
  1. Passed `entry` into `enhanceChatEntry` to ignore user messages, `discuss` replies, and incomplete (`canAdopt === false`) replies, and added length/lexical-overlap guards in `looksLikeFullSectionRewrite` so short formula/code snippets are never mistaken for full-section rewrites.
  2. Resolved full-rewrite diff baseline from `entry.baseVersion` (when present in `section.versions`), bound cards to `ownerSectionId` to prevent cross-section writes, and rolled back in-memory `section.text` / `versions` whenever `persist()` fails.
  3. Extended full-section rewrite coverage to `markdown` / `md` blocks alongside `latex` / `tex` and `latex-edit` JSON.
  4. Included trailing separators on whole-paragraph deletion, guarded empty-text undo, and restricted inline blockquote replacement to unique exact matches.
- Added unit tests #11–#12 in `tests/test_latex_preview_ui.cjs` (12/12 passing), closed all 4 follow-up P1 review items from Codex (pure math block rejection on short sections, strict missing-baseVersion / missing-ownerSectionId rejection, exception-safe persist rollback, and trailing-paragraph deletion separator cleanup), and verified full Python/frontend suites + `git diff --check`.
- Status is source only.

## 2026-12-11-32 — Build local installable macOS release package Caret.dmg (0.3.16)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.16` via `python3 macos/build.py --release --version 0.3.16`, including interactive logical-paragraph diff cards for full-section LaTeX rewrite blocks (`2026-12-11-31`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.16), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-31 — Upgrade full-section LaTeX rewrite blocks into interactive logical-paragraph diff cards

- Extended `enhanceChatEntry` in `ui/latex-preview.js` to also convert full-section `latex` / `tex` rewrite code blocks into interactive per-paragraph red/green diff cards (`Copy`, `Edit`, `Accept`, `Undo`, `Apply selected`, `View LaTeX source`), automatically skipping unchanged paragraphs and intact LaTeX environments like `figure` / `table`.
- Added English translation (`ui/translations-en.json`) and unit test #10 in `tests/test_latex_preview_ui.cjs` (10/10 passing).
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-30 — Build local installable macOS release package Caret.dmg (0.3.15)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.15` via `python3 macos/build.py --release --version 0.3.15`, including the visual reference-paper analysis progress bar and per-paper / batch retry panel (`2026-12-11-29`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.15), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-29 — Add visual progress bar and per-paper retry list for reference PDF analysis

- Added `#strategy-progress` (live batch count, percentage, and animated progress bar) and `#strategy-failures` (per-paper failure list with error details, individual `Retry` buttons, and `Retry all`) in `ui/index.html`, `ui/writing-strategy.js`, `ui/writing-strategy.css`, and `ui/claude-theme.css`.
- Updated `analyzeStrategyPapers` so a single paper failure no longer aborts remaining papers in the batch; completed batches are preserved and retried from the checkpoint.
- Added English translations (`ui/translations-en.json`) and verified `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-28 — Build local installable macOS release package Caret.dmg (0.3.14)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.14` via `python3 macos/build.py --release --version 0.3.14`, including the batch `Delete selected` button for reference papers (`2026-12-11-27`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.14), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-27 — Add batch Delete selected button for reference papers

- Added `#strategy-delete-selected` (`Delete selected`) next to `Deselect all` (`ui/index.html`, `ui/writing-strategy.js`, `ui/writing-strategy.css`) so users can batch-remove all checked visible reference papers in one confirmed action.
- Added English translations (`ui/translations-en.json`) and verified `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-26 — Fix ReferenceError in reference paper Delete button handler

- Replaced the undefined `setStrategyBusy` / `renderStrategyPapers` calls inside `.strategy-paper-delete` click handler (`ui/writing-strategy.js`) with `strategyTask(...)` so clicking `Delete` actually sends `POST /api/style-library/delete`, removes the paper from the list, and persists selection cleanly.
- Verified `test_writing_strategy_ui.cjs`, `test_localization.py`, `git diff --check`, `codesign --verify --deep --strict dist/Caret.app`, and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: rebuilt local macOS installer (`dist/Caret.dmg`, v0.3.13), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-25 — Build local installable macOS release package Caret.dmg (0.3.13)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at version `0.3.13` via `python3 macos/build.py --release --version 0.3.13`, including the Strategy dialog Claude header color fix (`2026-12-11-22`), custom library ↔ Advanced rules linkage (`2026-12-11-23`), and `Deselect all` button (`2026-12-11-24`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.13), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-24 — Add Deselect all button beside Select all visible papers

- Added `#strategy-clear-visible` (`Deselect all`) next to `#strategy-select-visible` (`ui/index.html`, `ui/writing-strategy.js`) so users can clear all checked papers in the current visible list with one click (auto-disabled when none are checked).
- Added English translation (`ui/translations-en.json`) and verified `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-23 — Link custom reference libraries with Advanced section style rules

- Added collection-scoped style memory support (`read_collection`, `save_collection`, `build_collection`) in `style_memory.py` and wired `collection` parameter support into `/api/style-library/memory`, `/api/style-library/save-memory`, and `/api/style-library/build-memory` in `server.py` (preserving full backward compatibility with legacy author memories).
- Linked the top library selector (`#strategy-collection`) with the Advanced rules target picker (`#strategy-author`) in `ui/writing-strategy.js` and `ui/index.html`; building rules for a library now automatically analyzes any pending PDFs in that library first before synthesizing section rules via GPT.
- Added English translations (`ui/translations-en.json`) and verified `test_strategy_collections.py`, `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-22 — Unify Strategy dialog header and controls with Claude theme

- Unified `#strategy-dialog .dialog-top`, `#strategy-papers`, and active author filter pills under `body.theme-claude` in `ui/claude-theme.css` to eliminate the mismatched top white bar.
- Verified `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-21 — Build local installable macOS release package Caret.dmg (0.3.12)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at bumped version `0.3.12` via `python3 macos/build.py --release --version 0.3.12` per user request, including the per-paper reference PDF deletion feature (`2026-12-11-20`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.12), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-20 — Add per-paper Delete button for uploaded reference PDFs

- Added `style_library.delete_paper(root, pid)` (`style_library.py`) and `POST /api/style-library/delete` (`server.py`) to safely remove an uploaded reference PDF, its cached analysis, and its collection assignment (blocking deletion while actively analyzing).
- Added a per-row `Delete` button with confirmation dialog in the Section Writing Plans paper list (`ui/writing-strategy.js`, `ui/writing-strategy.css`) and English translations (`ui/translations-en.json`).
- Verified `test_strategy_collections.py`, `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-19 — Build local installable macOS release package Caret.dmg (0.3.11)

- Rebuilt local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB) at bumped version `0.3.11` via `python3 macos/build.py --release --version 0.3.11` per user request, including the right-aligned Claude user chat bubble fix (`2026-12-11-18`).
- Verified `codesign --verify --deep --strict dist/Caret.app` and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`, v0.3.11), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-18 — Fix user message bubble padding and align user messages to the right

- Overrode `.split-workspace .message.user` zero-padding in `ui/claude-theme.css` so user messages render as clean right-aligned chat bubbles (`margin-left: auto`, `width: fit-content`, `max-width: min(76%, 640px)`, `padding: 11px 16px`, `border-radius: 18px 18px 4px 18px`).
- Hid redundant `.who` ("You") and `.markdown-toolbar` ("View source") inside user bubbles so text never collides with rounded borders.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only (rebuild `Caret.dmg` when ready to update installer).

## 2026-12-11-17 — Build local installable macOS release package Caret.dmg (0.3.10)

- Built local macOS release bundle `dist/Caret.app` and installer disk image `dist/Caret.dmg` (1.8 MB, version `0.3.10`, including `/Applications` drag-install symlink) via `python3 macos/build.py --release --version 0.3.10`, packaging all accumulated updates from `2026-12-09-03` through `2026-12-11-16`.
- Verified full Python suite (170 tests: 168 passed, 2 skipped without Tectonic), all 12 frontend `.cjs` suites, `git diff --check`, `codesign --verify --deep --strict dist/Caret.app`, and `hdiutil verify dist/Caret.dmg` (checksum VALID).
- Status: local macOS installer built (`dist/Caret.dmg`), `/Applications/Caret.app` left untouched for manual user installation.

## 2026-12-11-16 — Add default Claude warm parchment & terracotta theme with Classic theme toggle

- Added standalone theme stylesheet `ui/claude-theme.css` (registered in `server.py` static asset whitelist and loaded in `ui/index.html`) styling Caret with Claude's warm parchment canvas (`#FAF9F5`), warm gray sidebar/rail (`#F3F1EA` / `#ECE9E0`), terracotta accent (`#C96442`), soft user message bubbles, serif reading prose, and refined dialogs/diff cards.
- Enabled `body.theme-claude` by default in `ui/split-workspace.js` with a `#theme-toggle` item inside `#rail-actions` (`...` More menu) persisted to `localStorage` (`caret.theme`) so users can switch between Claude and Classic themes anytime.
- Added English translations (`ui/translations-en.json`) and theme toggle assertions (`tests/test_split_workspace.cjs`).
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-15 — Show local per-hunk status/error feedback and auto-detect already-applied hunks

- Added an inline `.lp-chunk-msg` banner inside each paragraph diff card (`ui/latex-preview.js`, `ui/latex-preview.css`) so success and mismatch errors appear right next to the clicked `Accept` / `Undo` button rather than only in the top summary bar.
- Auto-detected already-applied hunks against the current section draft on render so refreshing the page preserves `Applied` badges and `Undo` controls.
- Added unit test #9 in `tests/test_latex_preview_ui.cjs` (9/9 passing) and verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-14 — Mount diff summary control bar at the top of reply body when edits are inlined

- Updated `enhanceChatEntry` in `ui/latex-preview.js` to prepend the summary control bar (`Apply selected`, `View raw JSON`, `Turn preferences`) at the top of `.body` (moving the raw JSON `pre` directly beneath it) whenever edits are mounted inline in the reply, instead of leaving it stranded at the bottom.
- Updated unit test #7 in `tests/test_latex_preview_ui.cjs` (8/8 passing) and verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-13 — Remove global 220px max-height cap on inline hunk editor

- Overrode the global `textarea { max-height: 220px }` rule from `ui/style.css` on `.lp-chunk-editor` (`ui/latex-preview.css`) with `max-height: none !important; overflow-y: hidden` and removed the 520px cap in `autoSizeEditor` (`ui/latex-preview.js`) so full paragraphs and `itemize` lists always expand completely without inner scrollbars.
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-12 — Keep LaTeX environments (e.g. itemize) intact during logical paragraph splitting

- Upgraded `splitParagraphSegments` in `ui/latex-preview.js` to track `\begin{...}` / `\end{...}` nesting depth (ignoring `%` comments) and standalone headings, so blank lines inside environments like `itemize` / `enumerate` / `align` / `table` no longer break a single logical block into fragments.
- Added unit test #8 in `tests/test_latex_preview_ui.cjs` (8/8 passing) and verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-11 — Inline-mount interactive diff cards directly in place of quoted revised paragraphs

- Upgraded `enhanceChatEntry` in `ui/latex-preview.js` to match `latex-edit` paragraph hunks against `<blockquote>` elements in the model reply body and replace them in-place with full interactive red/green diff cards (`Copy`, `Edit`, `Accept`, `Undo`), right above each paragraph's explanation.
- Deduplicated inlined paragraphs from the bottom summary card so it collapses to a clean single-row action bar (`Apply selected`, `View raw JSON`, `Turn preferences`) when all edits are mounted inline (`ui/latex-preview.css`).
- Added unit test #7 in `tests/test_latex_preview_ui.cjs` (7/7 passing) and verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-10 — Add one-click Undo on applied per-paragraph diff hunks

- Added a per-hunk `Undo` button (`lp-chunk-undo-btn`) to applied paragraph diff cards (`ui/latex-preview.js`, `ui/latex-preview.css`), reversing only that hunk's applied text back to its original passage via `WorkspaceCore.commit` without disturbing other accepted edits, and restoring inline edit / re-accept controls.
- Added English translations (`ui/translations-en.json`) and regression coverage for apply -> undo -> re-accept in `tests/test_latex_preview_ui.cjs`.
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-09 — Add confirmed Delete Project button beside project switcher

- Added `#delete-project` (trash icon button) next to `#new` in `#workspace-project` (`ui/split-workspace.js`, `ui/split-workspace.css`) so users can quickly remove unwanted projects after a confirmation prompt.
- Reuses `projectAction('trash', ...)` so deleted projects move safely to the recoverable trash and Caret automatically switches to the next available project; guards unsaved source edits and disables when no project is active or busy.
- Added English translation (`ui/translations-en.json`) and layout assertion (`tests/test_split_workspace.cjs`), verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-08 — Keep Paper files panel open in full on left sidebar and hide redundant compile tip

- Opened `#workspace-tools` (`Paper files`) by default (`ui/split-workspace.js`) and removed the `48%` height clamp (`ui/project-browser.css`) so all LaTeX project controls display in full without an inner scrollbar.
- Compacted `#latex-panel` spacing inside `#workspace-tools` and hid the redundant local-source/macro-download footer hint (`ui/split-workspace.css`).
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-07 — Place turn preference button to the right of View raw JSON on diff cards

- Tagged the per-turn preference button with `.pref-used-button` in `ui/preferences.js` and mounted it into `.lp-edit-head-actions` (right of `View raw JSON`) whenever an interactive diff preview card is present (`ui/preferences.js`, `ui/latex-preview.js`), keeping it at the message footer for regular replies.
- Added unit test assertion in `tests/test_latex_preview_ui.cjs` and verified `test_latex_preview_ui.cjs`, `test_preferences_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-06 — Add per-paragraph Copy button beside inline Edit and hide whole-reply Copy on diff cards

- Added a per-hunk `Copy` button (`lp-chunk-copy-btn`) right next to `Edit` on every paragraph modification block (`ui/latex-preview.js`), copying only that paragraph's latest revised text (including inline edits) with brief `Copied` feedback.
- Marked the message-level `Copy` button with `.copy-reply-button` (`ui/workspace.js`) and hid it alongside `.adopt-button` when interactive per-paragraph diff cards are shown, keeping it on regular discussion replies.
- Added unit tests in `tests/test_latex_preview_ui.cjs` and verified `test_latex_preview_ui.cjs`, `test_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-05 — Hide redundant message-level adopt buttons when per-paragraph diff cards are rendered

- Updated `enhanceChatEntry` in `ui/latex-preview.js` to automatically hide redundant `button.adopt-button` actions (`View LaTeX revision` / `Apply current LaTeX revision`) whenever an interactive per-paragraph diff card is rendered for a reply, keeping them visible only for full-section fallback replies.
- Added assertion in `tests/test_latex_preview_ui.cjs` and verified `test_latex_preview_ui.cjs`, `test_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-04 — Auto-size inline hunk editor with scholarly serif typography and live diff sync

- Updated `.lp-chunk-editor` (`ui/latex-preview.css`) to match the reading/diff view's scholarly serif typography (`Georgia / Times New Roman / PingFang SC`, 14.5px, 1.78 line-height) with comfortable padding and min-height.
- Added dynamic `scrollHeight` auto-sizing on open and input in `ui/latex-preview.js` so full wrapped LaTeX paragraphs are visible without cramping, plus debounced live red/green diff updates while typing (restoring the previous diff on cancel).
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-03 — Auto-split multi-paragraph diff edits into independent paragraph hunks

- Added `LatexPreview.splitEditByParagraphs` in `ui/latex-preview.js` so large multi-paragraph `latex-edit` blocks automatically split by blank-line paragraph boundaries into compact per-paragraph cards, omitting unchanged paragraphs and aligning merged/split paragraphs via LCS with uniqueness guards.
- Added unit tests for equal-count paragraph splitting and merged-paragraph anchor alignment in `tests/test_latex_preview_ui.cjs` (6/6 passing).
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-02 — Add per-hunk accept, batch selection, and inline editing to diff preview cards

- Upgraded chat `latex-edit` diff preview cards (`ui/latex-preview.js`, `ui/latex-preview.css`) with per-hunk checkboxes, an inline `Edit` editor (`Done` / `Reset to AI` / `Cancel`) that refreshes the red/green word diff live, per-hunk `Accept` buttons, and a card-level `Apply selected (M/N)` button.
- Added `LatexPreview.applyPartialEdits` to enforce unique-match and non-overlap checks before committing selected or user-edited hunks via `WorkspaceCore.commit` and `persist()`, preserving full version history rollback.
- Added English translations (`ui/translations-en.json`) and unit tests covering partial application, inline editing, and batch apply (`tests/test_latex_preview_ui.cjs`).
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-11-01 — Promote key Project & Agent actions out of bottom sidebar drawer

- Promoted `#agent-files-open` (`Agent rules and memory`) into the left `#workspace-rail` icon bar alongside Writing Preferences, Consistency Check, Citation Assistant, and History (`ui/split-workspace.js`, `ui/project-browser.css`).
- Moved `#new` (`New project`) next to `#project-picker` in `#workspace-project` as a compact `+` icon button (`ui/split-workspace.js`, `ui/split-workspace.css`).
- Consolidated `#reload-project`, `#backup`, and `.import-label` (`Import backup`) into the `#rail-more` (`...`) action menu `#rail-actions`, and narrowed the bottom `#workspace-tools` drawer to `Paper files` only.
- Added English translation for `新建 Project` (`ui/translations-en.json`) and layout regression assertions in `tests/test_split_workspace.cjs`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-27 — Tailor Academic Humanizer to ML and computer vision papers

- Focused `skills/academic_humanizer/SKILL.md` on research manuscripts. Removed the funding-proposal layer and retained five layers covering academic wording, protected manuscript content, claim-evidence alignment, and author voice.
- Added style guidance and examples for NeurIPS, ICLR, CVPR, ICML, and IEEE journals such as TPAMI. Added an editable Custom Rules section for author preferences.
- Updated `tests/test_agent_files.py` to verify the revised content and its per-turn loading. The Python suite ran 170 tests with 168 passing and two SyncTeX tests skipped because Tectonic was unavailable. All 12 frontend suites and `git diff --check` passed.
- Status is source only.

## 2026-12-10-26 — Attach Academic Humanizer to individual writing turns

- Added the full Academic Humanizer skill to give researchers an optional evidence-focused academic edit. The Quick Tools menu adds a short, editable request and a removable skill badge. The attachment clears after a completed turn.
- Registered the skill with the Agent Rules and Memory editor and its backup workflow. The shared writer attaches it only when requested and records the skill and instruction checksum. Discuss only returns an audit. Revise uses the existing LaTeX or Markdown review flow and flags changes to protected text before adoption.
- Updated `agent_files.py`, `server.py`, `writing_agent.py`, `localization.py`, `skills/academic_humanizer/SKILL.md`, and the composer, provider and Tighten UI. Both platform build scripts already include skill Markdown files.
- The Python suite ran 170 tests with 168 passing and two Tectonic-dependent tests skipped. All 12 frontend suites, English localization checks, byte-for-byte upstream skill comparison, and `git diff --check` passed. The Humanizer request tests used simulated model responses.
- Status is source only.

## 2026-12-10-25 — Close modal dialogs on outer backdrop click

- Added global backdrop click-to-close handling for all open `<dialog>` modals in `ui/split-workspace.js` (covers Consistency Check, Citation Assistant, Writing Preferences, Section Writing Plans, Settings, etc.).
- Checks both `mousedown` and `click` coordinates against `getBoundingClientRect()` so clicking inside padding or dragging text out of a dialog will not misclose it, and dispatches a cancelable `cancel` event (plus `aria-busy` check) to preserve unsaved-edit prompts and busy guards.
- Added regression coverage in `tests/test_split_workspace.cjs`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-24 — Simplify Writing Preferences UI and add one-click academic presets

- Simplified the Writing Preferences dialog (`ui/preferences.js`, `ui/preferences.css`): consolidated main tabs from 5 to 3 (`Effective in this section`, `Pending`, `All preferences`, plus dynamic `Used in this turn`), moved `Version history` and `Mark satisfied version` to header actions, and replaced the standalone `Library references` tab with a collapsible bottom legacy archive rendered only when legacy entries exist.
- Streamlined the Add/Edit preference modal to 2 core inputs (rule text with academic placeholder + 3 scope pills: `All papers` / `This paper` / `This section`), tucked `Section type across papers` and optional `Note` into collapsible Advanced options, defaulted blank reasons to `Manual update` in both frontend and `preferences.py`, and hid legacy `kind` / `author` / `evidence JSON` fields unless editing an existing legacy entry.
- Added 4 one-click academic writing presets (`De-AIfy cliches`, `Conservative tone (no overclaim)`, `Concise active voice`, `Align Introduction contributions`) with duplicate detection, plus complete English translations (`ui/translations-en.json`) and updated UI tests (`tests/test_preferences_ui.cjs`).
- Verified full Python test suite (167 tests OK, including localization checks), all frontend `.cjs` test suites, and `git diff --check`.
- Status is source only.

## 2026-12-10-23 — Fix invisible textarea styling in Writing Preferences editor dialog

- Added explicit white background, border, border-radius, padding, and focus ring to `#pref-edit-form textarea` in `ui/preferences.css` so the rule and evidence textareas are clearly visible against the dialog background.
- Verified `git diff --check`.
- Status is source only.

## 2026-12-10-22 — Swap Writing Preferences into workspace rail and Chapter Writing Plan into composer

- Moved `#preferences-open` (`Writing preferences`) into the left workspace icon rail (`ui/preferences.js`) since long-term personal preferences rarely change.
- Moved `#library-open` (`Chapter writing plan`) into `#conversation-mode` beside `Revise / Discuss only` (`ui/split-workspace.js`, `ui/split-workspace.css`) so per-section strategy planning is right above the composer.
- Verified `test_split_workspace.cjs`, `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-21 — Auto-group >=5 papers by shared author into custom-renamable libraries

- Added author extraction (`extract_paper_authors`) on PDF ingest and `auto_group_authors(root, threshold=5)` in `style_library.py`: when 5 or more papers in the default library share an author, Caret automatically groups them into a dedicated author library tracked via `auto_authors` in `collections.json`. Users can freely rename the library without causing duplicate re-creation, and subsequent uploads by that author join the renamed library automatically.
- Wired automatic grouping on default-library uploads in `server.py` and surfaced status notifications plus dynamic hiding of irrelevant preset author filter pills in `ui/writing-strategy.js`.
- Verified `test_strategy_collections.py`, `test_writing_strategy_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-20 — Swap Writing Preferences and comparison actions in composer and fix flex spacing

- Moved `#preferences-open` (`Writing preferences`) into `#conversation-mode` beside `Revise / Discuss only`, and moved `#bib-compare-bar` (`Select papers to compare` + `Draft comparison from selected`) into `.composer-bottom` beside `Quick tools`.
- Switched `.split-workspace .composer-bottom` to `display: flex` so left-aligned tool pills sit tightly together without grid-column gaps while model controls stay right-aligned.
- Verified `test_bib_assistant_ui.cjs`, `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-19 — Hide composer filename hint and group Quick tools + Writing Preferences on the left

- Hid `#context` (`xxx.tex · 独立对话`) in the split-workspace composer footer (`ui/split-workspace.css`), grouped `#quick-tools-wrap` and `#preferences-open` tightly on the left, and pushed the model selector, effort picker, and send button to the right via `margin-left: auto`.
- Verified `test_split_workspace.cjs`, `test_ui.cjs`, and `git diff --check`.
- Status is source only.

## 2026-12-10-18 — Hide redundant Edit button in split-workspace draft bar

- Hid `#draft-edit` in `ui/split-workspace.css` since split-workspace mode already provides the dedicated `Source` tab for editing.
- Verified `test_split_workspace.cjs` and `git diff --check`.
- Status is source only.

## 2026-12-10-17 — Place Writing Preferences beside Quick tools with matching pill style

- Moved `#preferences-open` (`Writing preferences`) right beside `#quick-tools-wrap` in the composer footer (`ui/preferences.js`) and matched its pill border, padding, and typography to `#quick-tools-open` in `ui/split-workspace.css`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-16 — Place Writing Preferences prominently at top-right of composer

- Moved `#preferences-open` (`Writing preferences`) to the top-right corner of the chat composer (`#form`) in `ui/preferences.js` and styled it as a prominent accent pill button in `ui/split-workspace.css`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-15 — Remove redundant proposal note and Reading view tab from proposal dialog

- Hid `#proposal-note` in `ui/latex-preview.css` and simplified `#proposal-view-tabs` in `ui/latex-preview.js` to two modes (`Revision diff` and `Edit LaTeX source`).
- Verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-14 — Align Handle Later button with proposal footer actions at uniform size

- Moved `#close-proposal` (`Handle later`) into the `.proposal-actions` footer row alongside `Accept and save new version`, `Discard revision`, and the source toggle in `ui/index.html`, and standardized all footer button heights, font sizes, and padding in `ui/latex-preview.css`.
- Verified `test_localization.py`, `test_ui.cjs`, and `git diff --check`.
- Status is source only.

## 2026-12-10-13 — Keep whole-chapter proposal diffs word-level with prefix/suffix trimming and paragraph formatting

- Optimized `computeDiff` in `ui/latex-preview.js` to strip identical prefix/suffix tokens (and refine adjacent line diffs at word level) before running LCS, eliminating whole-paragraph red strikeout on localized edits in long chapters.
- Preserved paragraph breaks and section/subsection headings inside `renderDiff` so the proposal dialog's Revision diff matches the clarity of inline edit cards.
- Added long-chapter localized-insertion test in `tests/test_latex_preview_ui.cjs`; verified `test_latex_preview_ui.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-12 — Add readable LaTeX rendering and inline red/green revision diff previews

- Added `ui/latex-preview.js` and `ui/latex-preview.css` (registered in `server.py` static asset whitelist) to render LaTeX prose cleanly into readable headings, citation pills (`[key]`), ref badges, bold/italic text, and KaTeX math without mutating underlying `.tex` sources.
- Automatically beautifies LaTeX blockquotes in chat messages and turns raw `latex-edit` JSON blocks into visual word-level red-delete / green-insert diff cards with one-click toggle back to raw source/JSON.
- Upgraded the proposal review dialog (`#proposal-dialog`) with a 3-mode switcher (`Revision diff` default, `Reading view`, `Edit LaTeX source`) and upgraded the current draft preview to default to Reading view with a source toggle.
- Added `tests/test_latex_preview_ui.cjs`; verified `test_localization.py`, all 12 frontend `.cjs` suites, and `git diff --check`.
- Status is source only.

## 2026-12-10-11 — Place Writing Preferences beside Source and align Overleaf Sync to the right

- Inserted `#preferences-open` immediately after `#tab-source` in `ui/preferences.js` and matched its typography and border styling to `#overleaf-open` in `ui/split-workspace.css`.
- Right-aligned `#overleaf-open` beside `#pdf-toggle` on the right edge of `#workspace-tabs`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-10 — Collapse draft metadata, preview toggle, pending pill, and actions into one row

- Refactored `#draft-panel` in `ui/split-workspace.css` into a single-row flex bar (`display: contents` on `.draft-heading`) so version info, `View current draft`, pending-revision pill, and `Edit / Versions / Export` share one compact row without dead whitespace; expanding `View current draft` drops cleanly to a full-width row below.
- Verified `test_split_workspace.cjs` and `git diff --check`.
- Status is source only.

## 2026-12-10-09 — Move Writing Preferences to top tab bar and compact pending/conversation bars

- Moved the `Writing preferences` button into `#workspace-tabs` beside `Overleaf Sync` / `PDF` in split-workspace mode (`ui/preferences.js`, `ui/split-workspace.css`) with fallback to `#conversation-toolbar` for standalone/test environments.
- Compacted `#pending-bar` into a slim inline pill and tightened `#conversation-toolbar` and `#draft-panel` vertical padding to free additional reading height for the conversation stream.
- Verified `test_preferences.cjs`, `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-08 — Hide composer status bar and footer hint in split workspace

- Hid the persistent `#status` banner above the composer and the `.footnote` shortcut hint below it in `ui/split-workspace.css`, and tightened composer padding to maximize vertical conversation space while preserving underlying DOM hooks.
- Verified `test_split_workspace.cjs`, `test_ui.cjs`, and `git diff --check`.
- Status is source only.

## 2026-12-10-07 — Move active section title before Assistant tab and compact draft bar

- Moved the active section title (e.g. `Related Work`) into `#workspace-tabs` directly before the `Assistant` tab with a subtle divider, and compacted `#draft-panel` into a slim metadata/action bar to give the central conversation area significantly more vertical space.
- Updated `ui/split-workspace.js` and `ui/split-workspace.css`.
- Verified `test_split_workspace.cjs`, `test_localization.py`, and `git diff --check`.
- Status is source only.

## 2026-12-10-06 — Add contextual Related Work / Introduction comparison actions in composer

- Added contextual composer buttons (`Select papers to compare` with live count and `Draft comparison from selected`) that appear automatically only when the active section is Related Work or Introduction and hide for other sections.
- Clicking `Select papers to compare` opens the Citation Assistant directly to the project cited-papers list; clicking `Draft comparison from selected` switches to Revise mode and prefills a comparison instruction listing the selected papers and their real `\cite{key}` identifiers without auto-sending.
- Updated `ui/index.html`, `ui/bib-assistant.css`, `ui/bib-assistant.js`, `ui/translations-en.json`, and `tests/test_bib_assistant_ui.cjs`.
- Verified bilingual English checks (`test_localization.py`), `test_bib_assistant_ui.cjs`, and `git diff --check`.
- Status is source only.

## 2026-12-10-05 — Polish Citation Assistant checkbox label and cited-paper card layout

- Shortened the append checkbox label in `ui/index.html` to "Also add to project cited papers" and scoped checkbox sizing in `ui/bib-assistant.css` so checkboxes stay aligned inline instead of stretching full width.
- Aligned project cited-paper rows in `ui/bib-assistant.js` with the bibliography card hierarchy (inline checkbox, bold monospace citekey with full-PDF/online-abstract badge, paper title, page metadata, and right-aligned Remove button).
- Verified bilingual English checks (`test_localization.py`), `test_bib_assistant_ui.cjs`, and `git diff --check`.
- Status is source only.

## 2026-12-10-04 — Auto-download open-access and title-matched arXiv full PDFs for cited papers

- Enhanced `bib_assistant.py` so project cited papers added by title or DOI automatically try OpenAlex open-access PDF URLs (`best_oa_location` / `primary_location` / `locations`) and title-matched arXiv preprint PDFs before falling back to online abstracts.
- Updated `tests/test_bib_assistant.py` with unit tests covering OpenAlex full-PDF download, title-matched arXiv PDF fallback, and paywalled abstract-only fallback.
- All Python tests (`test_bib_assistant.py`, `test_localization.py`), frontend `.cjs` suites, and `git diff --check` passed.
- Status is source only.

## 2026-12-10-03 — Allow title-only online lookup to save cited papers without local PDFs

- Updated `bib_assistant.py`, `server.py`, and the Citation Assistant UI so users can paste a paper title without uploading a local PDF, select the matching Crossref or arXiv candidate, and save it directly into the project's cited-papers list (auto-downloading arXiv PDFs when available, or saving the official online abstract and metadata from arXiv / OpenAlex).
- Tagged project cited papers in the UI as `[Full PDF]` or `[Online abstract]`, and updated `read_cited_paper` notices so the agent distinguishes full-text PDFs from abstract-only entries and never fabricates unprovided details.
- Added backend unit coverage in `tests/test_bib_assistant.py`; all Python, bilingual, frontend `.cjs` tests and `git diff --check` passed.
- Status is source only.

## 2026-12-10-02 — Support paper title search via Crossref and arXiv in Citation Assistant

- Added live paper-title search to `bib_assistant.py` querying both Crossref and arXiv when the input contains no DOI or arXiv identifier, ranking candidates by title similarity.
- Updated the Citation Assistant UI (`ui/bib-assistant.js`, `ui/index.html`, `ui/bib-assistant.css`, `ui/translations-en.json`) to display matching candidates with source/venue/year badges so users can pick the exact conference or arXiv version to generate authoritative BibTeX.
- Added unit tests in `tests/test_bib_assistant.py` and `tests/test_bib_assistant_ui.cjs` (using simulated Crossref/arXiv responses). All Python tests, bilingual checks, frontend `.cjs` suites, and `git diff --check` passed.
- Status is source only.

## 2026-12-10-01 — Add project-scoped Citation Assistant (refs.bib lookup, Crossref/arXiv BibTeX, hallucination guard)

- Added a project-scoped Citation Assistant (`refs.bib`) cleanly decoupled from the global writing-style reference library, accessible from its own icon in the left workspace rail.
- Added `search_project_bib` and `read_cited_paper` tools to `WritingAgent` (available in both Revise and Discuss only modes) plus a concise bibliography navigation cue so the agent verifies real citekeys before emitting `\cite{...}` and reads project-scoped cited PDFs for accurate Related Work comparisons.
- Added one-click BibTeX extraction from DOI / arXiv IDs or uploaded PDFs (prioritizing live Crossref and arXiv metadata with configured assistant fallback), duplicate key/title warnings, editable preview, safe atomic `.bib` append, and isolated per-project cited PDF storage (`cited-papers/` + `bib-references.json`).
- Added an automatic hallucination-citation warning banner on LaTeX revision cards whenever a proposed edit introduces `\cite*` keys missing from the project's `.bib` files.
- Added `bib_assistant.py`, `ui/bib-assistant.js`, `ui/bib-assistant.css`, `tests/test_bib_assistant.py`, and `tests/test_bib_assistant_ui.cjs`; updated `writing_agent.py`, `server.py`, `ui/index.html`, `ui/split-workspace.js`, `ui/translations-en.json`, `macos/build.py`, and `windows/build.py`.
- All 166 Python tests (OK, skipped=2), all eleven frontend `.cjs` suites, bilingual English checks, and `git diff --check` passed. Crossref/arXiv and assistant extraction tests used simulated responses.
- Status is source only.

## 2026-12-09-07 — Move Consistency Check to workspace rail and group Tighten to Fit under Quick tools

- Moved the whole-manuscript Consistency Check button into the left workspace icon rail alongside Reference Library and Project History so it remains one click away even when the sidebar is collapsed.
- Kept the composer mode switch strictly for Revise / Discuss only, and moved Tighten to Fit into a new Quick tools pill menu in the composer footer alongside Polish, Check logic, and Concise rewrite.
- Updated `ui/split-workspace.js`, `ui/index.html`, `ui/tighten.css`, `ui/tighten.js`, `ui/translations-en.json`, and `tests/test_tighten_ui.cjs`.
- All 164 Python tests (OK, skipped=2), all ten frontend `.cjs` suites, bilingual English checks, and `git diff --check` passed.
- Status is source only.

## 2026-12-09-06 — Add Tighten to Fit page-limit trimming with guardrail checks

- Added a Tighten to Fit control beside the Revise / Discuss only switch in the composer. Users can choose percentage compression (-10%, -15%, -20%) or a target number of trimmed lines (1–50), with default guardrails locking `\cite*`, `\label`/`\ref`, math formulas, and numeric results while prioritizing redundant phrases and short widow lines.
- Supports both whole-section trimming and currently selected PDF passages, with one-click Fill prompt or Tighten now actions that switch back to Revise without modifying files automatically.
- Added an impact and guardrail summary banner on tighten revision cards showing before/after character counts, saved percentage, estimated saved two-column lines, and explicit warnings if any citation, label/ref, math block, or key numeric value was dropped.
- Added `ui/tighten.js`, `ui/tighten.css`, and `tests/test_tighten_ui.cjs`; updated `ui/index.html`, `server.py` (static asset whitelist), `ui/translations-en.json`, and `tests/test_consistency_check.py`.
- All 164 Python tests (OK, skipped=2), all ten frontend `.cjs` suites, bilingual English checks, and `git diff --check` passed.
- Status is source only.

## 2026-12-09-05 — Add whole-manuscript consistency check (citations, notation, terms, numbers)

- Added a read-only whole-manuscript consistency check dialog accessible from the sidebar. Local rules run immediately with zero API usage across all initialized sections and project `.bib`/`.tex` files, ignoring `%` comment lines and reporting uninitialized sections.
- Checks cover four categories: undefined `\cite*` keys / undefined `\ref`/`\eqref`/`\cref` / duplicate `\label` definitions; math notation style splits and roman/italic subscript mixing; undefined, out-of-order, or conflicting acronyms and hyphenation drift (filtering common acronyms); and cross-section percentage metric mismatches between summary and experiment sections.
- Added an optional assistant-powered semantic deep-review action (`/api/consistency/deep-review`), category and severity filters, and one-click actions to jump to the section, send the issue to Discuss only mode, or prefill Revise mode without auto-sending.
- Added `consistency_check.py`, `ui/consistency.js`, `ui/consistency.css`, `tests/test_consistency_check.py`, and `tests/test_consistency_ui.cjs`; updated `server.py`, `ui/index.html`, `ui/translations-en.json`, `macos/build.py`, and `windows/build.py`.
- All 164 Python tests (OK, skipped=2), all nine frontend `.cjs` suites, bilingual English resource checks, and `git diff --check` passed. Semantic deep-review HTTP tests used simulated assistant responses.
- Status is source only.

## 2026-12-09-04 — Add Revise and Discuss only modes to section chat

- Added a bilingual composer switch so users can diagnose, verify or brainstorm in the current section conversation before requesting edits. Revise is the default.
- Discussion keeps the section history, PDF selection, and access to the original PDF and reference papers. The agent streams progress and filters LaTeX edit blocks before displaying the response. Discussion replies omit preview and adoption actions. The revision shortcut returns to Revise, fills and focuses the composer, and leaves the message ready for review and manual submission.
- Updated `server.py`, `writing_agent.py`, `antigravity_writer.py`, `ui/index.html`, `ui/workspace.css`, `ui/workspace.js`, `ui/providers.js`, and `ui/translations-en.json`. Added coverage in `tests/test_agent.py`, `tests/test_http.py`, `tests/test_localization.py`, and `tests/test_ui.cjs`.
- All 161 Python tests and eight frontend `.cjs` suites passed. JavaScript syntax, English translation catalog parsing, and `git diff --check` passed. Agent behavior tests used simulated model responses.
- Status is source only.

## 2026-12-09-03 — Use selected reference papers for section writing plans

- Reworked the chapter workflow around choosing references, analyzing unfinished PDFs, generating two or three plans, and applying a plan in the conversation. Chapter type changes save immediately. Advanced author rules remain available.
- Added independent reference libraries with create, rename, move and delete actions. Existing PDFs and analysis caches stay in the same storage, and deleting a group returns its papers to the default library.
- Saved each chapter's selected library, papers and plan. Strategy requests use only the selected papers and current section type, and report missing examples. Batch failures retain finished work. Saving or adopting a plan preserves previous reference selections.
- Changed `server.py`, `style_library.py`, `style_memory.py`, `writing_agent.py`, the strategy and library UI, localization, and the strategy tests. The Python regression suite ran 158 tests (OK, skipped=2). All eight frontend `.cjs` suites passed. JavaScript syntax and `git diff --check` passed. Recommendation and quota-failure tests used simulated model responses.
- Status is source only.

## 2026-12-09-02 — Separate OpenAI and Sub2API and make model catalogs selectable

- Added independent official OpenAI and local Sub2API settings. The assistant endpoint handles writing plans, style analysis, paper research and PDF maintenance. Either endpoint can also be selected as the writing service with its own model.
- Added clickable model lists for OpenAI, Sub2API, Gemini API, Google Cloud, OpenCode and Antigravity CLI. Google Cloud API-key modes use a reference list because the Publisher Models endpoint requires OAuth. Antigravity passes the selected model to `agy`.
- Verified credential isolation, model selection, bilingual UI, all 154 Python tests and all eight frontend suites. The development preview retrieved 31 gateway models, 20 Antigravity models and both official OpenCode catalogs. The local gateway completed a structured request, a streaming writer test and an actual writing strategy request, which returned two validated plans for synthetic content.
- Status is source and local development preview.

## 2026-12-09-01 — Add OpenCode API as a writing service

- Added OpenCode Console and Go to the writing settings, with model catalog loading, a model picker, and connection testing. OpenCode uses a separate API key, the shared streaming Responses adapter, and a stable session ID per Caret conversation.
- Updated `server.py`, `openai_writer.py`, the writing settings and chat UI, and the model routing tests. The installed API recognises Caret's client identifier on the official catalog and inference endpoints.
- Loaded the official catalogs for both plans. Both inference endpoints returned HTTP 401 to dummy credentials. A simulated OpenCode stream passed the LaTeX selection, confirmation, and versioning checks. All 153 Python tests and eight frontend suites passed. Authenticated generation still requires an OpenCode key.
- Status is source and local development preview.

## 2026-12-08-02 — Add Antigravity CLI as a writing service

- Added Antigravity CLI to the writing-service settings, composer, and connection test. Caret discovers the local `agy` executable and uses its default model and sign-in.
- Added `antigravity_writer.py` and connected it through `server.py`. The CLI receives the writing context through stdin and returns a structured response. LaTeX revisions use the existing preview, selection validation, and confirmation flow.
- Verified the settings round trip and a live `agy` connection. A live selected-sentence revision passed the frontend patch validator, changed only the requested sentence after confirmation, and created a new version. All 152 Python tests and eight JavaScript suites passed, with targeted tests rerun after the final subprocess change.
- Status is source and local development preview.

## 2026-12-08-01 — Prepare the local 0.3.10 development build

- The tagged checkout omits `claude_writer.py`, which the macOS build requires. Restored it locally from the checksum-verified official 0.3.10 DMG and confirmed it matches the installed copy. The file follows the existing Git ignore rules.
- The checkout matches all 161 packaged files under `Contents/Resources/app`. All 151 Python tests and eight JavaScript test suites passed. The development DMG passed its checksum, strict signature verification, read-only backend startup with isolated data, and a sample LaTeX compilation.
- Built version 0.3.10 under `dist/tmp/` for local development. Feature changes are pending.

## Current status — 2026-12-03

Caret 0.3.10 publishes the December 1 local 0.3.9 functionality. Source, tag, DMG and SHA-256 checksum are distributed through the repository. The GitHub Releases entry is not created in this publication. The locally installed app remains 0.3.9; later source autosave remains unpublished.

## 2026-12-03-02 — Publish the current formal build as 0.3.10

- **Reason:** Publish the user-requested current formal build to GitHub while retaining later local development.
- **Changes:** Project file browser, folder import, multiple-file editing, syntax highlighting and shortcuts, PDF/source navigation and scrolling improvements, source conflict recovery, cool workspace theme, compact navigation and updated icon; 72,000-character reading allowance.
- **Files:** Application Python modules and UI resources, macOS shell, tests, paired README editions, and `releases/v0.3.10/{Caret.dmg,SHA256SUMS,README.md}`. The Windows source installer remains a preview, with no Windows binary release.
- **Validation:** 161 packaged application files match the installed formal build; 8 frontend suites passed. The initial 151 Python tests passed the 2 real SyncTeX tests but hit 2 encoding errors during a development-directory move; all other 149 tests passed on a stable-runtime rerun, including both previous errors. Strict signature, DMG integrity, isolated startup and real TeX Live compilation passed. Default DMG creation failed; HFS+ conversion succeeded. Native UI was not manually re-tested.
- **Status:** Formal Git publication 0.3.10; no local installation or restart. No GitHub Release page was created because API credentials and a signed-in browser were unavailable. Personal manuscripts, preferences, credentials and local-only history are excluded; existing public history is preserved below.

## 0.3.5 — 2026-11-19

- Section reads now return the text that fits the remaining per-turn allowance. The evidence assistant can use that passage and report any gaps.
- Overleaf Git errors now distinguish server outages, authentication or permission problems, connectivity issues, and branch conflicts.

All 31 evidence-assistant and Overleaf regression tests passed. The signed app was verified from the read-only disk image, including startup with isolated data and compilation of a sample LaTeX document.

This Apple Silicon build uses the separately installed Caret runtime and LaTeX tools.

## 2026-11-14-05 — Writing with reference papers

The English and Chinese tours show how to find a source passage, inspect its paragraph structure and use it to revise a section. The library screenshot uses an illustrative reference paper and analysis.

## 2026-11-14-04 — Illustrated feature tour

Both README editions now walk through the same sample manuscript, with screenshots of the writing workspace, LaTeX source, revision review and scoped preferences.

## 2026-11-14-03 — English macOS launcher

The source launcher is now named `Launch Caret.command`. Both README editions and the missing-dependency message use the new name.

## 2026-11-14 — Documentation

The main README, agent guide and GitHub release notes are available in English. The main README links to the Chinese edition. This update only changes documentation.

## 0.3.4 — 2026-11-13

- Confirm a chapter type, including Motivation, independently of generating or adopting a writing plan.
- Preserve the choice per chapter and use it for subsequent chat reference lookups.
- Show save failures and disabled-strategy status; preserve manuscript text and other writing settings.
- Include English labels and documented access steps.

Validation: section-type UI and HTTP regressions, next-chat context, existing style-memory and main UI checks, and macOS installation checks.

## 0.3.3 — 2026-11-13

- Use a white workspace with a subtle gray sidebar.
- Resize the sidebar by dragging its edge, restore its width on restart, and reset it by double-clicking.
- Remove transient paragraph-selection messages and display PDF errors without resizing the preview.
- Reuse highlight layers when a paragraph is selected, keep selection colors consistent, and avoid redundant redraws.
- Maintain a per-change development log and archive redundant release bundles after validation.

Validation: workspace interaction regression checks and macOS installation checks, including signature, isolated backend startup and PDF compilation. Real-world paragraph-selection smoothness remains subject to user feedback.

## 0.3.2 — 2026-11-13

- Rename the application to Caret and adopt the new icon set.
- Preserve existing application data compatibility.
- Correct selector hover styling with visible background and shadow transitions.

## 0.3.1 — 2026-11-13

- Merge PDF selection highlights by line to prevent overlapping character shading.
- Compact the composer and model controls.
- Support Enter to send and Shift+Enter for newlines, with input-method composition guards.

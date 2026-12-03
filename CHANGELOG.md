# Caret changelog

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

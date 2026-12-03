# Caret 0.3.10

This release publishes the functionality of the locally installed December 1 Caret 0.3.9 build under a new release version. It does not include the later source autosave change.

- Browse project files and chapter outlines, import local LaTeX folders, edit multiple text files and preview images or PDFs.
- Use LaTeX syntax highlighting, source editing shortcuts and improved PDF-to-source navigation and scrolling.
- Work in the cool gray workspace with a compact navigation rail and white Caret icon.
- Preserve manual drafts when source versions conflict; compare and resolve conflicting edits before saving.
- Read up to 72,000 serialized tool-result characters per writing run.

## Installation

Download [Caret.dmg](Caret.dmg?raw=true) and [SHA256SUMS](SHA256SUMS), then run `shasum -a 256 -c SHA256SUMS`. Prepare the separate Python runtime and LaTeX tools as described in the [README](../../README.md), then drag Caret.app into Applications. This Apple Silicon build is ad hoc signed and not notarized. It contains application code and resources only.

The Windows source installer remains an unverified preview; no Windows binary is included.

## Validation

All 161 packaged application resource files match the installed local formal build. Eight frontend regression suites passed. The initial 151-test Python run passed the two real SyncTeX compilation tests but hit two encoding errors while the development directory moved. A stable installed runtime then passed all 149 remaining tests, including those two previous errors. The DMG passed checksum, strict signature, read-only startup, data isolation and real TeX Live compilation checks. Native-window visual interaction was not re-tested. The default DMG creation failed with a device error; the HFS+ intermediate-image fallback succeeded.

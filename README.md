# Caret

[中文 README](README.zh-CN.md)

**Published version: [Caret 0.3.10](releases/v0.3.10/README.md).** This release matches the functionality of the December 1 local 0.3.9 build. The later source autosave change is not included.

**A local writing desk for research papers.** Open a PDF or LaTeX project, choose a section, and work on the argument with Gemini or OpenAI. Bring in papers whose writing you admire and use their paragraphs as examples when shaping your own. Read the suggestion against the typeset page, decide which wording to keep, and return to any saved section version.

[Download for Apple Silicon](https://github.com/BeierLuo/Awesome_Wring_Agent/blob/v0.3.10/releases/v0.3.10/Caret.dmg?raw=true) · [Run from source](#run-from-source) · [macOS setup](#macos-application) · [Changelog](CHANGELOG.md)

![Caret showing the Motivation section, a writing conversation and the compiled paper side by side](docs/screenshots/writing-workspace.png)

*Inside a sample project, Finding Shade on City Streets. The author is revising the opening of Motivation while the compiled paper stays visible. The manuscript and conversation were prepared for this tour.*

## Write with your reference papers

Suppose you are revising the opening of *Finding Shade on City Streets*. You want readers to understand why distance alone is a poor guide to a comfortable walk. A paper about street noise might seem like an unlikely reference, but its opening does exactly what you need: it introduces a familiar measure, shows what that measure misses, then introduces a second one.

1. **Build your library.** Open **Project & settings → Writing strategy · Paper library**, enter the library and import reference PDFs. Analyze a paper once to keep reusable examples of how it motivates a question, explains a method or interprets a result.
2. **Inspect a paragraph in context.** Choose a purpose such as *Motivation and problem* and find examples across the library or within selected papers. Each card pairs the original excerpt and PDF page with an explanation of the paragraph’s logic, sentence by sentence. Open the original PDF to read what came before and after.
3. **Try the move in your own section.** Choose **Use this paper as a writing reference**, then **Use for current section**. Caret prepares an editable request. You can combine up to three reference papers, review the suggestion and decide what goes into your draft.

![A Motivation example from a reference PDF, with the page-one excerpt, sentence roles and controls to inspect or use the paper](docs/screenshots/reference-library.png)

*Illustrative paper and analysis in Caret’s writing library.* The reference compares streets with the same average noise level but different stretches of quiet. For the walking paper, you might ask: **“Use that opening structure. Start with route length, show what it misses about direct sun, then introduce minutes of exposure. Keep our measurements and citations unchanged.”** The connection is in how the paragraph works. The evidence comes from your own manuscript.

## From a page to a paragraph

**Start with the manuscript you have.** Import a PDF to identify its sections, extract the original text and work in Markdown with rendered math. When running the current source, import a LaTeX folder or ZIP into a separate Caret workspace. Use **Files** to edit source and bibliography files or preview a figure alongside the compiled paper. Use **Outline** to return to a section. Each section has its own conversation and version history, with a whole-paper thread for questions that span sections.

**Move between print and source.** In a compiled LaTeX project, double-click the PDF to jump to the source line. Select a passage to give the writer its underlying TeX paragraph, including equations. Switch to Source for a manual edit, then recompile to see the result.

![The Source tab with main.tex open next to its compiled PDF](docs/screenshots/latex-source.png)

## Decide what goes into the paper

Ask for a specific change, such as making the choice between a shorter walk and a shadier one explicit. Open the proposed revision to compare it with the current text and adjust the wording before accepting. Caret checks that the LaTeX edit still matches the source. Accepting creates a new version, and **Versions** lets you inspect or restore an earlier one.

![Revision review showing the original Motivation section, editable proposal and confirmation controls](docs/screenshots/review-edit.png)

## Carry writing decisions across drafts

A rule such as “give quantities with their units” can apply across projects, while a naming convention can belong to one paper. Open **Writing preferences** to see which rules apply to the selected section, review suggestions learned from chat and inspect their history. Each reply also records the rules used for that turn.

![Writing preferences showing global and paper-specific rules for Motivation](docs/screenshots/preferences.png)

| When you need to… | What Caret provides |
| --- | --- |
| Check a claim | Ask the research assistant to search for papers, read specific PDF pages and return evidence with sources. |
| Find a way to frame a section | Import reference papers, look up examples grounded in their text, and compare writing strategies for a chapter type such as Motivation. |
| Collaborate through Overleaf | Preview incoming or outgoing file changes, resolve conflicts and sync supported manuscript files. Local chats and preferences stay on your Mac. |
| Pick up an earlier draft | Search or restore projects, reopen section conversations, compare saved versions and export source or conversations. |

## Run from source

Use Python 3.10 or later. From the project directory, run:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python server.py
```

On macOS, after installing the dependencies, you can also double-click `Launch Caret.command` to start the workspace.

On Windows, use `.venv\Scripts\python.exe -X utf8` for the installation and server commands. Open <http://127.0.0.1:8768/en/> for English or <http://127.0.0.1:8768/> for the default interface. The language switch shares projects and settings across both views and preserves the language of your text.

The server listens on the loopback interface. Use `python server.py --port 8769 --no-open` to choose a port and skip opening the browser. Use `--root /path/to/private-workspaces` to move manuscript workspaces. API settings and the shared reference library still use the application directory.

### Windows preview

A separate Windows preview installer can be built with `python windows/build.py`. The ZIP is written to `dist/tmp/windows/Caret-Windows-Preview.zip`; extract it on Windows and double-click `Install.cmd`. Installation downloads Python 3.12, Git, WebView2 and Python dependencies as needed, then creates a **Caret Windows Preview** desktop shortcut. See [Windows setup and limitations](windows/README-Windows.txt).

This is a source-based testing package for Windows 10/11 x64, not a signed standalone EXE. It has not yet been installed or visually tested on Windows; ARM is unverified. Local LaTeX compilation is unavailable in this preview; source editing and ZIP export remain available. Data lives separately at `%LOCALAPPDATA%\Draft\WindowsPreview`, and does not automatically sync with your Mac. Existing Mac installations are unaffected.

### Connect a model

Open **API Settings**. For Gemini writing, choose Vertex AI (Express Key, standard project key or Application Default Credentials) or the Gemini Developer API. For ADC, install the Google Cloud CLI and run `gcloud auth application-default login`. Set the model, project and region to values your account can access.

For OpenAI writing, choose **OpenAI API**, enter your key and set the writing model ID. Leaving it blank uses the research assistant model. The writer needs Responses API, tool calling and image input support. PDF section processing, reference analysis and research use the separate OpenAI assistant configuration.

Credentials are stored in `.local/api-config.json` with file mode 600 and directory mode 700. Model calls send the relevant passages, reference excerpts or page images to your provider and incur provider charges. Reference analysis sends extractable text in batches.

## Write and review

1. Create a project and import a PDF or a LaTeX ZIP. For a PDF, wait for section detection and extraction. Scans may need an OCR text layer. LaTeX projects derive sections from source files. Complex macros or dynamic includes may need manual adjustment.
2. Choose a section and describe the change. The writer can request evidence with sources, read the latest section or inspect specific PDF pages. Use Enter for a newline and ⌘Enter, Ctrl+Enter or the send button to submit.
3. Review the proposed edit and accept it to create a section version. For local LaTeX edits, Caret checks the source version, unique text matches and non-overlapping replacements before writing. Explicit whole-section rewrites and older full-section suggestions are also supported.
4. Continue the conversation, switch sessions, inspect versions or export the project. Switching sessions preserves pending input. The project list supports search, renaming, trash and restore.

The model menu applies to the next message and locks during generation. Add alternate model IDs in API Settings, separated by commas. The stop button interrupts generation. Reasoning effort is remembered per model. Supported OpenAI and Gemini models offer default, low, medium and high settings.

### Edit LaTeX alongside the PDF

Use the chapter list on the left, Assistant or Source in the middle and the compiled PDF on the right. Save your source and choose **Recompile**, or press ⌘S to save and compile. A successful build refreshes the current page. A failed build leaves the last successful PDF visible. You can scroll, jump to a page, zoom, fit the page or width, and drag the divider. Narrow windows stack the editor above the preview. Drag the handle above the message box to resize it or double-click to reset.

On macOS, choose a LaTeX installation for your needs:

- **For a lightweight setup, use Tectonic.** Put `tectonic` on your `PATH` or place a compatible executable at `.tools/tectonic`. The first build may download TeX packages.
- **To match your Overleaf compilation environment, use [MacTeX](https://www.tug.org/mactex/)**, the macOS distribution of TeX Live. Match your Overleaf project's [TeX Live version and compiler](https://docs.overleaf.com/getting-started/recompiling-your-project/selecting-a-tex-live-version-and-latex-compiler); installing MacTeX alone does not guarantee identical output, since package versions, fonts and build settings also matter. Caret currently offers **pdfLaTeX · TeX Live 2026** alongside Tectonic; select it for an Overleaf project using pdfLaTeX and TeX Live 2026, then recompile.

With [Homebrew](https://brew.sh/) installed, run the command for your chosen option in Terminal.

[Tectonic](https://formulae.brew.sh/formula/tectonic):

```sh
brew install tectonic
```

[MacTeX](https://formulae.brew.sh/cask/mactex):

```sh
brew install --cask mactex
```

After installing MacTeX, reopen Terminal so its command-line tools are available on your `PATH`. Homebrew installs the currently available MacTeX release; check that its TeX Live version matches your Overleaf project and the compiler option selected in Caret.

The repository does not bundle a compiler or cache. Isolated compilation currently supports macOS; other platforms support editing and ZIP export. Projects requiring LuaLaTeX, external scripts or other tools may need a different compilation workflow.

Double-click text in a freshly compiled PDF to jump to the source line, including in files loaded with `\input`. Recompile older projects to generate SyncTeX data. Formulas, macros and figures may map to a nearby command. Drag to select or copy embedded text. To revise a paragraph, select text and choose the paragraph-edit action. Inspect the selected TeX above the message box. Caret keeps the selection per chapter across messages and reloads, highlights it in the preview, and follows it after accepted edits and recompilation. Selections can span pages within one file and chapter. If external edits make the range ambiguous, select it again.

Use the PDF location action to reveal the imported `workspaces/<project-id>/original.pdf` or last compiled `.latex/compiled.pdf` in your file manager.

### Use references and writing preferences

Import papers into the reference library to analyze style, find examples and generate section strategies. The library starts empty. Search by title, abbreviation, author or year and ask the assistant to read a section directly from a reference paper. To confirm a chapter type independently, select the chapter, open the writing strategy panel in project settings, choose a type such as Motivation and confirm it. Enable the strategy to use that type for rule and example retrieval.

Open **Writing Preferences** above the conversation to manage rules for all writing, a chapter type, a paper or a single chapter. Each reply shows the preference version and rules it used. When chat learning is enabled, a successful turn with a preference signal may trigger an additional model call. Explicit long-term requests can be recorded automatically. Inferences, changes to existing rules and author-style suggestions require review. Author-style suggestions must cite a locally verified passage. You can edit, accept or reject a suggestion or disable learning. Closing Caret may interrupt analysis. Failed analysis preserves the reply and existing preferences.

The local Git repository under `.local/preferences/` records who changed each rule, its source and the reason. Compare versions, mark a preferred version or restore one rule or the whole set. Each restore creates a new commit. Existing project memory in `memory/preferences.md` and earlier author notes remain available.

### Sync with Overleaf

Open **Overleaf Sync** beside Assistant / Source in a local LaTeX project. Enter the Overleaf Cloud project or Git URL and a Git access token from an account with Git integration. Preview incoming or outgoing changes before applying them, including on the first sync. For files edited on both sides, choose the full local or remote file after inspecting the diff excerpt. Preview again if either side changes.

Sync covers supported manuscript sources and assets under `latex/`. It preserves local-only edits on pull, retains matching chapter histories, archives removed chapters locally and leaves unsupported remote files in place. Recompile to refresh the PDF. Sync operates on files and excludes Overleaf comments and tracked changes.

Connection details are user-readable only in `.local/overleaf/<workspace-id>/connection.json`. Disconnecting removes the local token. Revoke it separately in Overleaf if needed. Source backups are under `.latex/history/overleaf-*`. Conversations, memory, API settings and build logs stay local.

### Remote workspace

The separate private Sites project in `sites/draft-remote/` uses the local interface. Start the Mac bridge with `.venv/bin/python remote_bridge.py`. The Mac collects requests, processes them locally and returns the results. Sites temporarily holds requests and responses. A remote save requires the Mac to be online. API settings are read-only remotely. Each request is limited to 16 MB, so import large projects locally first. Bridge settings use `.local/sites-bridge.json` with mode 600.

## macOS application

The DMG targets Apple Silicon and requires a separately prepared Python runtime and LaTeX tools. The app uses an ad hoc signature and has not been notarized by Apple. To prepare the current Mac from an existing source environment and create a development build, run:

```bash
.venv/bin/python macos/install_environment.py
.venv/bin/python macos/build.py
```

The setup script copies existing data and refuses to overwrite an existing destination. Under `~/Library/Application Support/Draft/`, `runtime/` holds Python and its dependencies, `tools/` holds LaTeX tools and caches, and `data/` holds papers, references, rules and settings. Continue writing in the new copy after migration. The Caret menu opens its data folder. The name of this folder and the bundle ID preserve compatibility with Draft.

Drag Caret.app from the disk image into Applications. The app uses local port 18768 when available and otherwise selects a free port. Closing the window leaves Caret in the Dock. Save and wait for generation or compilation to finish before quitting with ⌘Q. Startup logs are in `data/.local/mac-app.log`. Building requires Apple Command Line Tools.

## Development and local data

The browser interface lives in `ui/` and runs without a frontend build step. `server.py` serves the UI and project API. `writing_agent.py` coordinates the LangGraph workflow. Research tools live in `paper_assistant.py` and `paper_tools.py`, streaming in `gemini_stream.py`, LaTeX handling in `latex_project.py`, and project management in `projects.py`. The reference library and writing strategy use `style_library.py` and `style_memory.py`. Edit shared roles in `agents/` and task instructions in `skills/`.

The Git allowlist covers reviewed source, assets, rules, tests and documentation. Keep credentials, papers, conversations and personal rules out of shared files. Local paths include `.local/` (settings and history), `workspaces/` (papers and versions), `style-library/` (reference papers and style memory), `work/` (working files), and `.venv/`, `.python/` and `.tools/` (runtimes and caches). Review staged changes with `git diff --cached`. If credentials were exposed, revoke and replace them before cleaning history.

Run the Python and JavaScript checks from the project root:

```bash
python -m unittest discover -s tests -v
node tests/test_ui.cjs
npm ci --prefix tests --ignore-scripts
node tests/test_markdown.cjs
```

Model tests use mock responses. Verify live provider access separately in settings.

### Builds and releases

Use `python macos/build.py --plan` to inspect a build. The default build writes Caret.app and Caret.dmg under `dist/tmp/` using the current version. Verify it with `python macos/check_installation.py`. For a requested local app update, pass the current version to `python macos/build.py --release --version X.Y.Z`. Verify the bundle before installation. Bump the version when pushing a batch of accumulated changes for release.

After successful release validation, the cleanup tool archives redundant app copies that match the installed release. It preserves running apps, unpublished builds, the release DMG and the three most recent rollback archives. Use `python3 macos/cleanup_releases.py` to preview cleanup and add `--apply` to execute it. Manuscript versions and preference history are recorded independently of application releases.

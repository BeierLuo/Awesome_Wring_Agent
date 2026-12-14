"""Create an allowlisted Windows preview installer ZIP, on any platform."""
from pathlib import Path
import hashlib
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MODULES = ('file_lock', 'server', 'claude_writer', 'localization', 'agent_files', 'antigravity_writer',
           'gemini_stream', 'latex_project', 'latex_fixer', 'openai_writer', 'overleaf_sync',
           'paper_assistant', 'paper_tools', 'paragraph_selection', 'pdf_text',
           'projects', 'preferences', 'style_library', 'style_memory', 'consistency_check', 'bib_assistant',
           'synctex_mapping', 'writing_agent')


def package_files():
    files = {f'app/{name}.py': ROOT / f'{name}.py' for name in MODULES}
    files['app/requirements.txt'] = ROOT / 'requirements.txt'
    for name in ('launch.py', 'requirements.txt'):
        files['app/windows/' + name] = ROOT / 'windows' / name
    for directory, pattern in (('ui', '*'), ('agents', '*.md'), ('skills', '*.md')):
        for source in sorted((ROOT / directory).rglob(pattern)):
            if source.is_file() and not source.is_symlink() and not any(p.startswith('.') or p == '__pycache__' for p in source.relative_to(ROOT).parts):
                files['app/' + source.relative_to(ROOT).as_posix()] = source
    for name in ('Install.cmd', 'install.ps1', 'README-Windows.txt'):
        files[name] = ROOT / 'windows' / name
    return files


def main():
    output = ROOT / 'dist/tmp/windows/Caret-Windows-Preview.zip'
    output.parent.mkdir(parents=True, exist_ok=True)
    files = package_files()
    hashes = {}
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, source in sorted(files.items()):
            raw = source.read_bytes()
            if name.endswith(('.cmd', '.ps1')):
                raw = raw.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            hashes[name] = hashlib.sha256(raw).hexdigest()
            archive.writestr('Caret-Windows-Preview/' + name, raw)
        archive.writestr('Caret-Windows-Preview/manifest.json', json.dumps({
            'channel': 'windows-preview', 'windowsTested': False,
            'files': hashes,
        }, indent=2))
    with zipfile.ZipFile(output) as archive:
        assert archive.testzip() is None
    checksum = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix('.zip.sha256').write_text(checksum + '  ' + output.name + '\n')
    print(f'{output}\nSHA256: {checksum}')


if __name__ == '__main__':
    main()

"""Windows preview shell. User data never lives in the installation folder."""
import argparse
import ctypes
import json
import os
from pathlib import Path
import shutil
import sys
import threading
import traceback

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from file_lock import lock_file


def configure_server(data):
    import server
    data.mkdir(parents=True, exist_ok=True)
    for directory in ('agents', 'skills'):
        for source in (ROOT / directory).rglob('*.md'):
            target = data / source.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                shutil.copy2(source, target)
    httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
    httpd.config_dir = data / '.local'
    httpd.instruction_base = data
    httpd.library_root = data / 'style-library'
    httpd.root = data / 'workspaces'
    httpd.root.mkdir(parents=True, exist_ok=True)
    return httpd


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data-dir', type=Path)
    parser.add_argument('--headless', action='store_true', help='Run HTTP smoke checks without a window')
    parser.add_argument('--ready-file', type=Path)
    args = parser.parse_args()
    data = args.data_dir or Path(os.environ['LOCALAPPDATA']) / 'Draft' / 'WindowsPreview'
    data.mkdir(parents=True, exist_ok=True)
    # pythonw has no console streams, but HTTP and dependency loggers need them.
    if sys.stdout is None or sys.stderr is None:
        stream = (data / 'runtime.log').open('a', encoding='utf-8', buffering=1)
        sys.stdout = sys.stdout or stream
        sys.stderr = sys.stderr or stream
    # Git installed after the current Windows login may not yet be on PATH.
    git_paths = [Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Git/cmd',
                 Path(os.environ.get('LOCALAPPDATA', str(data))) / 'Programs/Git/cmd']
    os.environ['PATH'] = os.pathsep.join([*(str(p) for p in git_paths if p.is_dir()), os.environ.get('PATH', '')])
    with (data / '.app-server.lock').open('a+b') as lock:
        try:
            lock_file(lock, blocking=False)
        except BlockingIOError:
            raise RuntimeError('Caret Windows Preview is already running. Close its existing window first.') from None
        httpd = configure_server(data)
        url = f'http://127.0.0.1:{httpd.server_port}/'
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            if args.ready_file:
                args.ready_file.write_text(json.dumps({'url': url, 'data': str(data)}), encoding='utf-8')
            if args.headless:
                thread.join()
            else:
                import webview
                webview.settings['ALLOW_DOWNLOADS'] = True
                webview.create_window('Caret — Windows Preview', url, width=1440, height=940, min_size=(960, 640))
                webview.start(gui='edgechromium', private_mode=False, storage_path=str(data / 'webview'))
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=5)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        log = Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'Draft/WindowsPreview/startup-error.log'
        log.parent.mkdir(parents=True, exist_ok=True)
        log.write_text(traceback.format_exc(), encoding='utf-8')
        if sys.platform == 'win32' and '--headless' not in sys.argv:
            ctypes.windll.user32.MessageBoxW(None, f'{exc}\n\nDetails: {log}', 'Caret Windows Preview', 0x10)
        else:
            traceback.print_exc()
        sys.exit(1)

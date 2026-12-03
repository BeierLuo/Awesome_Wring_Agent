"""Cross-platform regression checks for the Windows preview (no model calls)."""
import errno
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from unittest.mock import patch, Mock

from file_lock import lock_file
import latex_project

ROOT = Path(__file__).resolve().parents[1]


class WindowsPreviewTests(unittest.TestCase):
    def test_lock_excludes_other_process_and_releases_on_close(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'lock'
            code = ('import sys; from file_lock import lock_file; '
                    'f=open(sys.argv[1],"a+b"); lock_file(f, blocking=False)')
            with path.open('a+b') as handle:
                lock_file(handle)
                result = subprocess.run([sys.executable, '-c', code, str(path)], cwd=ROOT, capture_output=True)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(b'BlockingIOError', result.stderr)
            result = subprocess.run([sys.executable, '-c', code, str(path)], cwd=ROOT, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr.decode())

    def test_windows_lock_retry_and_error_handling(self):
        fake = Mock(LK_NBLCK=2)
        handle = Mock()
        with patch('file_lock.os.name', 'nt'), patch.dict(sys.modules, {'msvcrt': fake}), patch('file_lock.time.sleep') as sleep:
            fake.locking.side_effect = [OSError(errno.EACCES, 'busy'), None]
            lock_file(handle)
            sleep.assert_called_once()
            self.assertEqual(handle.seek.call_count, 2)
            fake.locking.side_effect = OSError(errno.EACCES, 'busy')
            with self.assertRaises(BlockingIOError):
                lock_file(handle, blocking=False)
            fake.locking.side_effect = OSError(errno.EBADF, 'bad descriptor')
            with self.assertRaises(OSError) as error:
                lock_file(handle)
            self.assertEqual(error.exception.errno, errno.EBADF)

    def test_windows_reserved_paths_and_compilation(self):
        with patch.object(latex_project.sys, 'platform', 'win32'):
            for name in ('CON.tex', 'aux/file.tex', 'paper./main.tex', 'a?/main.tex', 'a /main.tex'):
                with self.assertRaises(ValueError, msg=name):
                    latex_project.path_name(name)
            self.assertEqual(latex_project.path_name('论文/main.tex'), '论文/main.tex')
            with patch.object(latex_project, 'compiler') as compiler:
                with self.assertRaisesRegex(ValueError, 'Windows'):
                    latex_project.compile_project(Path('unused'), {'latex': {'main': 'main.tex'}})
                compiler.assert_not_called()

    def test_package_excludes_user_data_and_includes_runtime_modules(self):
        spec = importlib.util.spec_from_file_location('windows_build', ROOT / 'windows/build.py')
        build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(build)
        files = build.package_files()
        self.assertIn('app/file_lock.py', files)
        self.assertIn('app/windows/launch.py', files)
        self.assertIn('Install.cmd', files)
        self.assertIn('app/ui/vendor/marked.umd.js', files)
        for name, source in files.items():
            self.assertTrue(source.is_file())
            self.assertFalse(set(Path(name).parts) & {'work', 'workspaces', '.local', '.git', '.venv', 'style-library', '__pycache__'})

    def test_headless_launcher_http_data_and_single_instance(self):
        with tempfile.TemporaryDirectory(prefix='caret-论文-') as tmp:
            data = Path(tmp) / 'data'
            ready = Path(tmp) / 'ready.json'
            command = [sys.executable, '-X', 'utf8', str(ROOT / 'windows/launch.py'), '--headless', '--data-dir', str(data), '--ready-file', str(ready)]
            with (Path(tmp) / 'stderr').open('w+') as log:
                env = {**os.environ, 'LOCALAPPDATA': tmp}
                child = subprocess.Popen(command, cwd=ROOT, stderr=log, stdout=log, env=env)
                try:
                    for _ in range(100):
                        if ready.exists():
                            break
                        if child.poll() is not None:
                            log.seek(0)
                            self.fail(log.read())
                        time.sleep(.05)
                    self.assertTrue(ready.exists(), 'server readiness timed out')
                    url = json.loads(ready.read_text())['url']
                    with urllib.request.urlopen(url + 'api/health') as response:
                        self.assertEqual(json.load(response)['root'], str(data / 'workspaces'))
                    for name, mime in (('', 'text/html'), ('workspace.js', 'text/javascript'), ('latex.css', 'text/css'), ('en/', 'text/html')):
                        with urllib.request.urlopen(url + name) as response:
                            self.assertIn(mime, response.headers['Content-Type'])
                            self.assertTrue(response.read())
                    second = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, timeout=10)
                    self.assertNotEqual(second.returncode, 0)
                    self.assertIn('already running', (Path(tmp) / 'Draft/WindowsPreview/startup-error.log').read_text())
                    self.assertTrue((data / 'agents/writer/AGENT.md').exists())
                finally:
                    child.terminate()
                    child.wait(timeout=5)


if __name__ == '__main__':
    unittest.main()

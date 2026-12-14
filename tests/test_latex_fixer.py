import io, json, tempfile, unittest, zipfile
from unittest.mock import Mock
from pathlib import Path

import latex_fixer as fx
import latex_project as l


def make_zip(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, content in files.items():
            z.writestr(name, content)
    return buf.getvalue()


class LatexFixerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()

    def tearDown(self):
        self.tmp.cleanup()

    def _import(self, files):
        return l.import_project(self.root, make_zip(files), 'paper.zip')

    def test_nested_and_wrapped_compiler_paths(self):
        wrapped = './sections/' + 'a'*70 + '/' + 'b'*70 + '/' + 'c'*35 + '.tex'
        opening = '(' + wrapped
        direct = 'error: ' + wrapped + ':19:4: Undefined control sequence'
        log = '\n'.join([
            '(./main.tex', opening[:79], opening[79:158], opening[158:],
            '(./private.sty)', '! Missing $ inserted.', 'l.8 text_name',
            ')', '! Misplaced alignment tab character &.', 'l.9 A & B',
            direct[:79], direct[79:158], direct[158:],
        ])
        errors = fx.parse_compile_errors(log, 'main.tex', ['main.tex', wrapped[2:]])
        self.assertEqual([(e['file'], e['line']) for e in errors],
                         [(wrapped[2:], 8), ('main.tex', 9), (wrapped[2:], 19)])

    def test_combines_preamble_asset_and_prose_repairs(self):
        original = '\n'.join([
            r'\documentclass{article}', r'\begin{document}', r'\section{Test}',
            r'\begin{lemma}Proof.\end{lemma}', r'\best{99}',
            r'\toprule', r'\midrule', r'\bottomrule', r'\multirow{2}{*}{A}',
            r'\textcolor{blue}{B}', r'\includegraphics{plot.png}',
            r'\mathbb{R}\checkmark', r'\bm{x}', r'\url{https://example.org}',
            r'\href{https://example.org}{A}', r'\begin{subfigure}{1cm}',
            'A_B & C', 'a ± b ≤ c ≥ d × e → f − g % leave ± here', r'\end{document}',
        ])
        folder, state = self._import({'main.tex': original, 'figs/Plot.PNG': b'fixture'})
        state['latex']['compiler'] = l.PDFLATEX_2026
        log = '\n'.join([
            'main.tex:4: LaTeX Error: Environment lemma undefined.',
            *[f'main.tex:{line}: Undefined control sequence \\{cmd}'
              for line, cmd in [(5,'best'),(6,'toprule'),(7,'midrule'),(8,'bottomrule'),
                                (9,'multirow'),(10,'textcolor'),(11,'includegraphics'),
                                (12,'mathbb'),(12,'checkmark'),(13,'bm'),(14,'url'),(15,'href')]],
            'main.tex:11: LaTeX Error: File ‘plot.png’ not found.',
            'main.tex:16: LaTeX Error: Environment subfigure undefined.',
            'main.tex:17: Missing $ inserted.',
            'main.tex:17: Misplaced alignment tab character &.',
            *[f'main.tex:18: LaTeX Error: Unicode character {char} (U+{ord(char):04X})'
              for char in '±≤≥×→−'],
        ])
        errors = fx.parse_compile_errors(log, 'main.tex', state['latex']['hashes'])
        result = fx.try_local_fix(folder, state, errors, log)
        self.assertEqual(len(result['patches']), 1)
        fx.apply_fixes(folder, state, result['patches'])
        updated = (folder/'latex/main.tex').read_text()
        for pkg in ('amsthm', 'booktabs', 'multirow', 'xcolor', 'graphicx', 'amssymb', 'bm', 'hyperref', 'subcaption'):
            self.assertEqual(updated.count(r'\usepackage{'+pkg+'}'), 1)
        for value in (r'\newtheorem{lemma}{Lemma}', r'\newcommand{\best}', r'\includegraphics{figs/Plot.PNG}',
                      r'A\_B \& C', r'\ensuremath{\pm}', r'\ensuremath{\to}', '% leave ± here'):
            self.assertIn(value, updated)

    def test_leaves_ambiguous_assets_and_alignment_rows_for_review(self):
        tex = '\\documentclass{article}\n\\begin{document}\n\\includegraphics{plot.png}\n\\begin{tabular}{cc}\nA & B\n\\end{tabular}\n\\end{document}\n'
        folder, state = self._import({'main.tex': tex, 'a/Plot.PNG': b'a', 'b/Plot.PNG': b'b'})
        log = "main.tex:3: File 'plot.png' not found.\nmain.tex:5: Misplaced alignment tab character &."
        self.assertIsNone(fx.try_local_fix(folder, state, fx.parse_compile_errors(log), log))

    def test_tectonic_source_line_supplies_missing_command_and_local_style_path(self):
        tex = '\\documentclass{article}\n\\usepackage{my_style}\n\\begin{document}\n\\toprule\n\\end{document}\n'
        folder, state = self._import({'main.tex': tex, 'styles/My_Style.sty': r'\relax'})
        log = "error: main.tex:2: File 'my_style.sty' not found\nerror: main.tex:4: Undefined control sequence"
        result = fx.try_local_fix(folder, state, fx.parse_compile_errors(log), log)
        fx.apply_fixes(folder, state, result['patches'])
        after = (folder/'latex/main.tex').read_text()
        self.assertIn(r'\usepackage{styles/My_Style}', after)
        self.assertIn(r'\usepackage{booktabs}', after)

    def test_same_file_spans_require_original_checksum_and_reject_overlap(self):
        tex = '\\documentclass{article}\n\\begin{document}\nAlpha Beta\n\\end{document}\n'
        folder, state = self._import({'main.tex': tex})
        base = dict(path='main.tex', sha256=l.digest(tex.encode()))
        a = dict(base, old_text='Alpha', new_text='Beta Beta')
        b = dict(base, old_text='Beta', new_text='Gamma')
        with self.assertRaises(ValueError):
            fx.apply_fixes(folder, state, [dict(a, sha256=None)])
        with self.assertRaisesRegex(ValueError, '重叠'):
            fx.apply_fixes(folder, state, [a, dict(b, old_text='Alpha Beta')])
        with self.assertRaises(OSError):
            fx.apply_fixes(folder, state, [a,b], save_state=Mock(side_effect=OSError))
        self.assertEqual((folder/'latex/main.tex').read_text(), tex)
        self.assertEqual(state['latex']['hashes']['main.tex'], base['sha256'])
        fx.apply_fixes(folder, state, [a,b])
        self.assertIn('Beta Beta Gamma', (folder/'latex/main.tex').read_text())
        with self.assertRaises(l.SourceFileChanged):
            fx.apply_fixes(folder, state, [a])

    def test_local_fix_missing_best_and_second_macros(self):
        folder, state = self._import({
            'main.tex': (
                '\\documentclass{article}\n'
                '\\usepackage{xcolor}\n'
                '\\begin{document}\n'
                '\\section{Exp}\n'
                'Best \\best{99.1} and \\second{98.0}.\n'
                '\\end{document}\n'
            )
        })
        log = (
            '(./main.tex\n'
            '! Undefined control sequence.\n'
            'l.5 Best \\best\n'
            '               {99.1} and \\second{98.0}.\n'
        )
        l.write(folder / '.latex/last-build.json', json.dumps({'ok': False, 'error': '编译失败', 'log': log}))
        diag = fx.diagnose_compile_error(folder, state)
        self.assertEqual(diag['source'], 'local')
        self.assertEqual(len(diag['patches']), 1)
        self.assertIn(r'\newcommand{\best}', diag['patches'][0]['new_text'])
        self.assertIn(r'\newcommand{\second}', diag['patches'][0]['new_text'])

        res = fx.apply_fixes(folder, state, diag['patches'])
        self.assertEqual(res['applied'], ['main.tex'])
        updated = (folder / 'latex/main.tex').read_text(encoding='utf-8')
        self.assertIn(r'\newcommand{\best}', updated)
        self.assertTrue((folder / '.latex/history' / res['backupId'] / 'main.tex').is_file())

    def test_local_fix_missing_proposition_env_and_bib_duplicate(self):
        folder, state = self._import({
            'main.tex': (
                '\\documentclass{article}\n'
                '\\usepackage{amsthm}\n'
                '\\newtheorem{theorem}{Theorem}\n'
                '\\begin{document}\n'
                '\\section{Theory}\n'
                '\\begin{proposition}A\\end{proposition}\n'
                '\\end{document}\n'
            ),
            'refs.bib': (
                '@article{foo2024,\n  title={One}\n}\n\n'
                '@article{foo2024,\n  title={Dup}\n}\n'
            ),
        })
        log = (
            '(./main.tex\n'
            '! LaTeX Error: Environment proposition undefined.\n'
            'l.6 \\begin{proposition}\n'
            'Repeated entry---line 5 of file refs.bib\n'
        )
        l.write(folder / '.latex/last-build.json', json.dumps({'ok': False, 'error': '', 'log': log}))
        diag = fx.diagnose_compile_error(folder, state)
        self.assertEqual(diag['source'], 'local')
        paths = {p['path'] for p in diag['patches']}
        self.assertEqual(paths, {'main.tex', 'refs.bib'})
        fx.apply_fixes(folder, state, diag['patches'])
        self.assertIn(r'\newtheorem{proposition}{Proposition}', (folder / 'latex/main.tex').read_text(encoding='utf-8'))
        bib_after = (folder / 'latex/refs.bib').read_text(encoding='utf-8')
        self.assertEqual(bib_after.count('@article{foo2024'), 1)

    def test_local_fix_verbatim_identical_bib_duplicate(self):
        folder, state = self._import({
            'main.tex': '\\documentclass{article}\n\\begin{document}\n\\section{Intro}\nHi\\cite{dup2024}\n\\end{document}\n',
            'refs.bib': (
                '@article{first2024,\n  title={First}\n}\n'
                '@article{dup2024,\n  title={Same}\n}\n'
                '@article{other2024,\n  title={Other}\n}\n'
                '@article{dup2024,\n  title={Same}\n}\n'
                '@book(other2024, title = "Duplicate ) title")\n'
            ),
        })
        log = 'Repeated entry---line 10 of file refs.bib\n'
        l.write(folder / '.latex/last-build.json', json.dumps({'ok': False, 'error': '', 'log': log}))
        diag = fx.diagnose_compile_error(folder, state)
        self.assertEqual(diag['source'], 'local')
        self.assertEqual(len(diag['patches']), 1)
        fx.apply_fixes(folder, state, diag['patches'])
        bib_after = (folder / 'latex/refs.bib').read_text(encoding='utf-8')
        self.assertEqual(bib_after.count('@article{dup2024'), 1)
        self.assertIn('@article{other2024', bib_after)
        self.assertNotIn('@book(other2024', bib_after)

    def test_ai_fallback_patch_validation_and_apply(self):
        folder, state = self._import({
            'main.tex': (
                '\\documentclass{article}\n'
                '\\begin{document}\n'
                '\\section{Intro}\n'
                'We get 50% accuracy.\n'
                '\\end{document}\n'
            )
        })
        log = '(./main.tex\n! Missing $ inserted.\nl.4 We get 50% accuracy.\n' + 'late log line\n'*150
        l.write(folder / '.latex/last-build.json', json.dumps({'ok': False, 'error': '', 'log': log}))

        def fake_generate(body):
            payload = json.loads(body['input'][0]['content'][0]['text'])
            self.assertIn('Missing $ inserted', payload['log_context'])
            self.assertNotIn('Missing $ inserted', payload['log_tail'])
            out = {
                'diagnosis': '第 4 行缺少转义百分号导致语法错误',
                'patches': [
                    {
                        'path': 'main.tex',
                        'old_text': 'We get 50% accuracy.',
                        'new_text': r'We get 50\% accuracy.',
                        'reason': '转义百分号',
                    }
                ],
            }
            return {'status': 'completed', 'output': [{'content': [{'type': 'output_text', 'text': json.dumps(out)}]}]}

        diag = fx.diagnose_compile_error(folder, state, generate=fake_generate)
        self.assertEqual(diag['source'], 'ai')
        self.assertEqual(len(diag['patches']), 1)
        fx.apply_fixes(folder, state, diag['patches'])
        self.assertIn(r'50\% accuracy', (folder / 'latex/main.tex').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()

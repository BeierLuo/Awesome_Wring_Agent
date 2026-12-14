import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.request

import consistency_check
import server


class ConsistencyCheckTests(unittest.TestCase):
    def _make_latex_project(self, root: Path):
        wid = '00000000-0000-4000-8000-000000000001'
        folder = root / wid
        (folder / 'latex').mkdir(parents=True)
        (folder / 'latex' / 'refs.bib').write_text(
            '@article{valid2024,\n  title={Valid Paper},\n  author={Alice},\n  year={2024}\n}\n',
            encoding='utf-8',
        )
        (folder / 'latex' / 'main.tex').write_text(
            '\\documentclass{article}\n\\begin{document}\n'
            '\\begin{abstract}\nWe propose UMVC for multi-view clustering. '
            'Our method improves accuracy by 3.2\\% on benchmarks using AI and 3D cues. '
            '% \\cite{commentedOutKey} should be ignored\n'
            'We build on \\cite{valid2024,missing2025} and refer to Section~\\ref{sec:missing}.\n\\end{abstract}\n'
            '\\section{Method}\n\\label{eq:loss}\n'
            'We introduce Unified Multi-View Clustering (UMVC) for multiview learning. '
            'The objective is $\\mathcal{L}_{\\text{reg}} = L_{reg} + \\alpha \\mathcal{L}_{cls}$. '
            'Note that ZZZQ appears here without definition and ZZZQ appears again.\n'
            '\\section{Experiments}\n\\label{eq:loss}\n'
            'Table 1 shows our method improves accuracy by 3.1\\% over baselines. '
            'Here we redefine Universal Multi-View Coding (UMVC).\n'
            '\\end{document}\n',
            encoding='utf-8',
        )
        state = {
            'format': 'paper-local-v1',
            'id': wid,
            'revision': 1,
            'name': 'Demo Paper',
            'general': {'chat': [], 'input': ''},
            'latex': {'main': 'main.tex', 'mains': ['main.tex'], 'hashes': {}, 'compiler': 'tectonic'},
            'sections': [
                {
                    'id': 'sec-abs',
                    'title': 'Abstract',
                    'filename': '001-abs.tex',
                    'source_file': 'main.tex',
                    'initialized': True,
                    'versions': [],
                    'chat': [],
                    'input': '',
                    'text': (
                        'We propose UMVC for multi-view clustering. '
                        'Our method improves accuracy by 3.2\\% on benchmarks using AI and 3D cues. '
                        '% \\cite{commentedOutKey} should be ignored\n'
                        'We build on \\cite{valid2024,missing2025} and refer to Section~\\ref{sec:missing}.'
                    ),
                },
                {
                    'id': 'sec-method',
                    'title': 'Method',
                    'filename': '002-method.tex',
                    'source_file': 'main.tex',
                    'initialized': True,
                    'versions': [],
                    'chat': [],
                    'input': '',
                    'text': (
                        '\\label{eq:loss}\n'
                        'We introduce Unified Multi-View Clustering (UMVC) for multiview learning. '
                        'The objective is $\\mathcal{L}_{\\text{reg}} = L_{reg} + \\alpha \\mathcal{L}_{cls}$. '
                        'Note that ZZZQ appears here without definition and ZZZQ appears again.'
                    ),
                },
                {
                    'id': 'sec-exp',
                    'title': 'Experiments',
                    'filename': '003-exp.tex',
                    'source_file': 'main.tex',
                    'initialized': True,
                    'versions': [],
                    'chat': [],
                    'input': '',
                    'text': (
                        '\\label{eq:loss}\n'
                        'Table 1 shows our method improves accuracy by 3.1\\% over baselines. '
                        'Here we redefine Universal Multi-View Coding (UMVC).'
                    ),
                },
                {
                    'id': 'sec-app',
                    'title': 'Appendix',
                    'filename': '004-app.tex',
                    'source_file': 'main.tex',
                    'initialized': False,
                    'versions': [],
                    'chat': [],
                    'input': '',
                    'text': '',
                },
            ],
        }
        (folder / 'workspace.json').write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
        return folder, state

    def test_local_rules_detect_all_four_categories_and_ignore_comments(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder, state = self._make_latex_project(Path(tmp))
            report = consistency_check.check_project(folder, state)
            summary = report['summary']
            issues = report['issues']
            ids = {i['id'] for i in issues}

            self.assertEqual(summary['scanned_sections'], 3)
            self.assertEqual(summary['uninitialized_sections'], ['Appendix'])
            self.assertTrue(summary['is_latex'])
            self.assertEqual(summary['bib_entries'], 1)

            # Citations & labels
            self.assertIn('citation-missing-missing2025', ids)
            self.assertNotIn('citation-missing-commentedOutKey', ids)
            self.assertNotIn('citation-missing-valid2024', ids)
            self.assertIn('ref-missing-sec:missing', ids)
            self.assertIn('label-duplicate-eq:loss', ids)

            # Notation
            self.assertIn('notation-style-split-L', ids)
            self.assertTrue(any(i['category'] == 'notation' and 'subscript' in i['id'] for i in issues))

            # Terminology (common acronyms AI / 3D ignored)
            self.assertIn('term-acronym-undefined-ZZZQ', ids)
            self.assertIn('term-acronym-conflict-UMVC', ids)
            self.assertIn('term-acronym-order-UMVC', ids)
            self.assertIn('term-hyphen-drift-multiview', ids)
            self.assertNotIn('term-acronym-undefined-AI', ids)
            self.assertNotIn('term-acronym-undefined-3D', ids)

            # Cross-section numbers
            self.assertTrue(any(i['category'] == 'numbers' and '3.2%' in i['title'] and '3.1%' in i['title'] for i in issues))

    def test_markdown_project_skips_bib_and_runs_prose_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / 'md-proj'
            folder.mkdir()
            state = {
                'id': 'md-proj',
                'name': 'Markdown Paper',
                'sections': [
                    {'id': 's1', 'title': 'Abstract', 'filename': '01.md', 'initialized': True, 'text': 'Our multi-view model uses KXYZ and KXYZ.'},
                    {'id': 's2', 'title': 'Method', 'filename': '02.md', 'initialized': True, 'text': 'The multiview encoder runs fast.'},
                ],
            }
            report = consistency_check.check_project(folder, state)
            self.assertFalse(report['summary']['is_latex'])
            self.assertEqual(report['summary']['by_category']['citation'], 0)
            ids = {i['id'] for i in report['issues']}
            self.assertIn('term-acronym-undefined-KXYZ', ids)
            self.assertIn('term-hyphen-drift-multiview', ids)

    def test_http_endpoints_and_deep_review(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._make_latex_project(root)
            http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            http.root = root
            http.config_dir = root / '.local'
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f'http://127.0.0.1:{http.server_port}'
            try:
                for asset in ('/consistency.js', '/consistency.css', '/en/consistency.js', '/tighten.js', '/tighten.css', '/en/tighten.js'):
                    with urllib.request.urlopen(base + asset) as asset_resp:
                        self.assertEqual(asset_resp.status, 200)
                req = urllib.request.Request(
                    base + '/api/consistency/check',
                    data=json.dumps({'workspaceId': '00000000-0000-4000-8000-000000000001'}).encode(),
                    headers={'Content-Type': 'application/json', 'X-Draft-Agent': '1'},
                )
                with urllib.request.urlopen(req) as resp:
                    data = json.loads(resp.read().decode())
                self.assertGreater(data['summary']['total'], 0)

                first_sec_id = data['number_claims'][0]['location']['section_id']
                orig_assistant = server.assistant_response
                def fake_assistant(config, body, timeout):
                    return {
                        'status': 'completed',
                        'output': [{
                            'content': [{
                                'type': 'output_text',
                                'text': json.dumps({
                                    'summary': '发现 1 处跨章节声明差异。',
                                    'issues': [{
                                        'category': 'numbers',
                                        'severity': 'warning',
                                        'title': '摘要与实验提升幅度不一致',
                                        'detail': '摘要写 3.2%，实验写 3.1%。',
                                        'locations': [{'section_id': first_sec_id, 'excerpt': 'improves accuracy by 3.2%'}],
                                    }],
                                }, ensure_ascii=False),
                            }]
                        }],
                    }
                server.assistant_response = fake_assistant
                try:
                    req2 = urllib.request.Request(
                        base + '/api/consistency/deep-review',
                        data=json.dumps({'workspaceId': '00000000-0000-4000-8000-000000000001'}).encode(),
                        headers={'Content-Type': 'application/json', 'X-Draft-Agent': '1'},
                    )
                    with urllib.request.urlopen(req2) as resp2:
                        deep = json.loads(resp2.read().decode())
                    self.assertEqual(len(deep['issues']), 1)
                    self.assertEqual(deep['issues'][0]['source'], 'assistant')
                    self.assertEqual(deep['issues'][0]['locations'][0]['section_id'], first_sec_id)
                finally:
                    server.assistant_response = orig_assistant
            finally:
                http.shutdown()
                http.server_close()


if __name__ == '__main__':
    unittest.main()

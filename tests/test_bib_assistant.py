import base64
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.request
import pymupdf

import bib_assistant
import server


def _make_pdf_bytes(text: str) -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


class BibAssistantTests(unittest.TestCase):
    def _make_project(self, root: Path):
        wid = '00000000-0000-4000-8000-000000000002'
        folder = root / wid
        (folder / 'latex').mkdir(parents=True)
        (folder / 'latex' / 'refs.bib').write_text(
            '@inproceedings{du2024haloscope,\n'
            '  title={HaloScope: Harnessing Unlabeled LLM Generations for Hallucination Detection},\n'
            '  author={Xuefeng Du and Sharon Li},\n'
            '  booktitle={NeurIPS},\n'
            '  year={2024}\n'
            '}\n',
            encoding='utf-8',
        )
        (folder / 'latex' / 'main.tex').write_text(
            '\\documentclass{article}\n\\begin{document}\n'
            '\\section{Related Work}\nWe discuss \\cite{du2024haloscope}.\n'
            '\\end{document}\n',
            encoding='utf-8',
        )
        state = {
            'format': 'paper-local-v1',
            'id': wid,
            'revision': 1,
            'name': 'Bib Test Project',
            'general': {'chat': [], 'input': ''},
            'latex': {'main': 'main.tex', 'mains': ['main.tex'], 'hashes': {}, 'compiler': 'tectonic'},
            'sections': [{
                'id': 'sec-rw',
                'title': 'Related Work',
                'filename': '001-rw.tex',
                'source_file': 'main.tex',
                'initialized': True,
                'versions': [],
                'chat': [],
                'input': '',
                'text': 'We discuss \\cite{du2024haloscope}.',
            }],
        }
        (folder / 'workspace.json').write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
        return wid, folder, state

    def test_search_validate_resolve_and_append_with_isolated_cited_pdf(self):
        with tempfile.TemporaryDirectory() as tmp:
            _, folder, state = self._make_project(Path(tmp))

            # Search & validate
            found = bib_assistant.search_project_bib(folder, state, 'haloscope')
            self.assertEqual(found['total_matches'], 1)
            self.assertEqual(found['matches'][0]['key'], 'du2024haloscope')

            val = bib_assistant.validate_citations(folder, state, 'See \\cite{du2024haloscope,ghost2025}.')
            self.assertEqual(val['valid'], ['du2024haloscope'])
            self.assertEqual(val['missing'], ['ghost2025'])

            # Title search returns candidate list for user confirmation
            title_res = bib_assistant.resolve_bibtex(
                folder, state,
                query='Mitigating Neural Network Overconfidence with Logit Normalization',
                fetchers={
                    'search_crossref': lambda q: [{
                        'source': 'crossref', 'id': '10.1234/logit.2022',
                        'title': 'Mitigating Neural Network Overconfidence with Logit Normalization',
                        'author': 'Hongxin Wei', 'year': '2022', 'venue': 'ICML', 'score': 1.2,
                    }],
                    'search_arxiv': lambda q: [],
                },
            )
            self.assertEqual(title_res['source'], 'title_search')
            self.assertEqual(len(title_res['candidates']), 1)
            self.assertEqual(title_res['candidates'][0]['id'], '10.1234/logit.2022')

            # Resolve via simulated Crossref DOI
            fake_bib = '@article{wei2022logit,\n  title={Mitigating Neural Network Overconfidence},\n  author={Hongxin Wei},\n  year={2022}\n}'
            res = bib_assistant.resolve_bibtex(
                folder, state,
                query='https://doi.org/10.1234/logit.2022',
                fetchers={'crossref': lambda doi: fake_bib},
            )
            self.assertEqual(res['source'], 'crossref')
            self.assertEqual(res['key'], 'wei2022logit')
            self.assertIsNone(res['duplicate'])

            # Resolve via simulated arXiv fallback when PDF has arXiv ID
            pdf_bytes = _make_pdf_bytes('Paper Title\narXiv:2405.12345v1\nAbstract: Multi-view learning.')
            fake_arxiv_bib = '@article{chen2024multiview,\n  title={Multi-View Paper},\n  author={Haishun Chen},\n  year={2024}\n}'
            res2 = bib_assistant.resolve_bibtex(
                folder, state,
                pdf_bytes=pdf_bytes,
                pdf_name='mv.pdf',
                fetchers={'arxiv': lambda aid: fake_arxiv_bib},
            )
            self.assertEqual(res2['source'], 'arxiv')
            self.assertEqual(res2['key'], 'chen2024multiview')

            # Append bibtex + save isolated project cited PDF
            appended = bib_assistant.append_bibtex(
                folder, state, 'refs.bib', fake_arxiv_bib,
                pdf_bytes=pdf_bytes, pdf_name='mv.pdf',
            )
            self.assertEqual(appended['key'], 'chen2024multiview')
            self.assertIsNotNone(appended['saved_paper'])
            pid = appended['saved_paper']['id']

            # Append without local PDF still saves online abstract when no open PDF exists
            summary_bib = '@inproceedings{li2025graph,\n  title={Graph Clustering},\n  author={Li},\n  booktitle={CVPR},\n  year={2025}\n}'
            appended_sum = bib_assistant.append_bibtex(
                folder, state, 'refs.bib', summary_bib,
                save_cited=True, abstract='We propose a novel graph clustering framework.',
                fetch_pdf=lambda u: (_ for _ in ()).throw(ValueError('paywalled')),
                find_arxiv_pdf=lambda t: '',
            )
            self.assertIsNotNone(appended_sum['saved_paper'])
            self.assertEqual(appended_sum['saved_paper']['content_type'], 'abstract')
            sum_read = bib_assistant.read_cited_paper(folder, appended_sum['saved_paper']['id'])
            self.assertIn('novel graph clustering framework', sum_read['text'])
            self.assertEqual(sum_read['content_type'], 'abstract')

            # Conference paper without local PDF auto-downloads open-access / matched arXiv full PDF
            oa_bib = '@inproceedings{wang2025open,\n  title={Open Access Conference Paper},\n  author={Wang},\n  booktitle={NeurIPS},\n  year={2025}\n}'
            oa_pdf = _make_pdf_bytes('Full text of Open Access Conference Paper with experimental results.')
            appended_oa = bib_assistant.append_bibtex(
                folder, state, 'refs.bib', oa_bib,
                save_cited=True,
                pdf_url='https://proceedings.neurips.cc/paper/open.pdf',
                fetch_pdf=lambda u: oa_pdf,
                find_arxiv_pdf=lambda t: '',
            )
            self.assertEqual(appended_oa['saved_paper']['content_type'], 'pdf')
            oa_read = bib_assistant.read_cited_paper(folder, appended_oa['saved_paper']['id'])
            self.assertIn('experimental results', oa_read['text'])
            self.assertEqual(oa_read['content_type'], 'pdf')

            # Fallback to title-matched arXiv PDF when OpenAlex URL is unavailable
            ax_bib = '@inproceedings{zhao2025matched,\n  title={Title Matched Conference Paper},\n  author={Zhao},\n  booktitle={ICLR},\n  year={2025}\n}'
            ax_pdf = _make_pdf_bytes('Full text from matched arXiv preprint.')
            appended_ax = bib_assistant.append_bibtex(
                folder, state, 'refs.bib', ax_bib,
                save_cited=True,
                pdf_url='',
                fetch_pdf=lambda u: ax_pdf if 'arxiv.org/pdf/2501.00001.pdf' in u else b'',
                find_arxiv_pdf=lambda t: 'https://arxiv.org/pdf/2501.00001.pdf',
            )
            self.assertEqual(appended_ax['saved_paper']['content_type'], 'pdf')
            self.assertIn('matched arXiv preprint', bib_assistant.read_cited_paper(folder, appended_ax['saved_paper']['id'])['text'])

            # Duplicate detection now triggers for same key
            dup_res = bib_assistant.resolve_bibtex(
                folder, state,
                query='2405.12345',
                fetchers={'arxiv': lambda aid: fake_arxiv_bib},
            )
            self.assertIsNotNone(dup_res['duplicate'])
            self.assertEqual(dup_res['duplicate']['key'], 'chen2024multiview')

            # Section binding & reading isolated cited PDF
            bib_assistant.set_section_cited_papers(folder, 'sec-rw', [pid])
            bound = bib_assistant.section_cited_papers(folder, 'sec-rw')
            self.assertEqual(len(bound), 1)
            self.assertEqual(bound[0]['cite_key'], 'chen2024multiview')

            read = bib_assistant.read_cited_paper(folder, pid)
            self.assertIn('Multi-view learning', read['text'])
            self.assertEqual(read['cite_key'], 'chen2024multiview')

    def test_assistant_fallback_and_http_endpoints(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            wid, _, _ = self._make_project(root)
            http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            http.root = root
            http.config_dir = root / '.local'
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f'http://127.0.0.1:{http.server_port}'
            try:
                for asset in ('/bib-assistant.js', '/bib-assistant.css', '/en/bib-assistant.js'):
                    with urllib.request.urlopen(base + asset) as r:
                        self.assertEqual(r.status, 200)

                req = urllib.request.Request(
                    base + f'/api/bib/overview?workspaceId={wid}',
                    headers={'X-Draft-Agent': '1'},
                )
                with urllib.request.urlopen(req) as resp:
                    ov = json.loads(resp.read().decode())
                self.assertEqual(ov['total_entries'], 1)
                self.assertIn('du2024haloscope', ov['keys'])

                # Assistant fallback when PDF has no DOI/arXiv
                pdf_bytes = _make_pdf_bytes('Custom Local Paper Without DOI\nAlice Smith\n2025')
                orig_read_config = server.read_config
                orig_assistant = server.assistant_response
                server.read_config = lambda srv: {'openai_key': 'sk-test', 'openai_model': 'gpt-5.6'}
                server.assistant_response = lambda cfg, body, timeout: {
                    'status': 'completed',
                    'output': [{'content': [{'type': 'output_text', 'text': json.dumps({
                        'entry_type': 'inproceedings',
                        'key': 'smith2025custom',
                        'title': 'Custom Local Paper Without DOI',
                        'author': 'Alice Smith',
                        'year': '2025',
                        'venue': 'ICML',
                        'doi': '',
                    })}]}],
                }
                try:
                    ext_req = urllib.request.Request(
                        base + '/api/bib/extract',
                        data=json.dumps({
                            'workspaceId': wid,
                            'pdfData': base64.b64encode(pdf_bytes).decode(),
                            'pdfName': 'custom.pdf',
                        }).encode(),
                        headers={'Content-Type': 'application/json', 'X-Draft-Agent': '1'},
                    )
                    with urllib.request.urlopen(ext_req) as ext_resp:
                        ext = json.loads(ext_resp.read().decode())
                    self.assertEqual(ext['source'], 'assistant')
                    self.assertEqual(ext['key'], 'smith2025custom')
                finally:
                    server.read_config = orig_read_config
                    server.assistant_response = orig_assistant
            finally:
                http.shutdown()
                http.server_close()


if __name__ == '__main__':
    unittest.main()

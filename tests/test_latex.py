import base64,copy,io,json,stat,sys,tempfile,unittest,zipfile
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import latex_project as l
from paper_tools import PaperTools

def archive(files):
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:
        for name,data in files.items():z.writestr(name,data)
    return out.getvalue()

FIXTURE={'project/main.tex':r'''\documentclass{article}
% Keep this preamble exactly.
\begin{document}
\begin{abstract}Original abstract $E=mc^2$.\end{abstract}
\input{sections/body}
\bibliography{references}
\end{document}
''','project/sections/body.tex':r'''\section{Introduction}
First paragraph with \cite{paper}.
\section{Method}
\label{sec:method}
\begin{equation}x=1\end{equation}
''','project/references.bib':'@article{paper,title={Paper}}','project/figure.pdf':b'%PDF-fixture'}

class LatexTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name).resolve();self.folder,self.state=l.import_project(self.root,archive(FIXTURE),'paper.zip')
    def test_import_all_sections_assets_and_export(self):
        self.assertEqual([s['title'] for s in self.state['sections']],['Abstract','Introduction','Method'])
        self.assertTrue(all(s['initialized'] and s['text'] for s in self.state['sections']))
        with zipfile.ZipFile(io.BytesIO(l.export_zip(self.folder))) as z:
            self.assertEqual(set(z.namelist()),{n.removeprefix('project/') for n in FIXTURE})
            for n,v in FIXTURE.items():self.assertEqual(z.read(n.removeprefix('project/')),v.encode() if isinstance(v,str) else v)
    def test_directory_import_and_asset_routes(self):
        from types import SimpleNamespace
        from urllib.parse import urlencode
        import pymupdf,server
        def request(target,payload=None):
            data=json.dumps(payload).encode() if payload is not None else b''
            method='POST' if payload is not None else 'GET'
            wire=(f'{method} {target} HTTP/1.0\r\nHost: localhost:1234\r\n'
                  f'X-Draft-LaTeX: 1\r\nContent-Length: {len(data)}\r\n\r\n').encode()+data
            response=bytearray()
            connection=SimpleNamespace(makefile=lambda *_:io.BytesIO(wire),sendall=response.extend)
            server.Handler(connection,('127.0.0.1',1),SimpleNamespace(root=self.root,server_port=1234))
            header,body=bytes(response).split(b'\r\n\r\n',1)
            return int(header.split()[1]),header,body
        with pymupdf.open() as doc:
            doc.new_page();doc.new_page();pdf=doc.tobytes()
        data={'src/'+n.removeprefix('project/'):v for n,v in FIXTURE.items()}
        data['src/figure.pdf']=pdf;data['src/tools/plot.py']='print(1)'
        entries=[{'path':path,'data':base64.b64encode(raw.encode() if isinstance(raw,str) else raw).decode()} for path,raw in data.items()]
        status,_,body=request('/api/latex/import-folder',{'name':'My Paper.zip','entries':entries})
        self.assertEqual(status,200,body);state=json.loads(body)['state']
        self.assertEqual(state['latex']['main'],'src/main.tex')
        def asset(name,**options):
            return request('/api/latex/asset?'+urlencode({'workspaceId':state['id'],'path':name,**options}))
        self.assertEqual(json.loads(asset('src/figure.pdf',info=1)[2]),{'size':len(pdf),'pages':2})
        status,headers,body=asset('src/figure.pdf',page=2)
        self.assertEqual(status,200);self.assertIn(b'image/png',headers);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(asset('src/figure.pdf',page=3)[0],400)
        status,headers,body=asset('src/tools/plot.py',archived=1,download=1)
        self.assertEqual((status,body),(200,b'print(1)'));self.assertIn(b'attachment',headers)
        self.assertEqual(asset('src/figure.pdf',download=1)[2],pdf)
        self.assertEqual(asset('../outside.pdf')[0],400)
        self.assertEqual(asset('src/missing.py',archived=1)[0],400)
        with self.assertRaises(ValueError):l.folder_archive([{'path':'../outside.tex','data':''}])

    def test_section_adoption_updates_only_exact_span_and_preserves_chat(self):
        state=copy.deepcopy(self.state);s=state['sections'][1];s['text']=s['text'].replace('First paragraph','Revised paragraph');s['chat']=[{'role':'user','text':'revise'}]
        original=(self.folder/'latex/sections/body.tex').read_text();main=(self.folder/'latex/main.tex').read_bytes()
        l.apply_sections(self.folder,self.state,state)
        self.assertEqual((self.folder/'latex/sections/body.tex').read_text(),original.replace('First paragraph','Revised paragraph'))
        self.assertEqual((self.folder/'latex/main.tex').read_bytes(),main)
        self.assertEqual(state['sections'][1]['chat'],s['chat']);self.assertNotEqual(state['latex']['sourceHash'],self.state['latex']['sourceHash'])
        self.assertEqual(state['sections'][2]['source_start'],state['sections'][1]['source_end'])
    def test_external_structure_change_matches_title_not_position(self):
        state=self.state;method=state['sections'][2];method['chat']=[{'text':'method chat'}]
        p=self.folder/'latex/sections/body.tex';p.write_text('\\section{New}\nNew text\n'+p.read_text())
        self.assertTrue(l.refresh(self.folder,state))
        current=next(s for s in state['sections'] if s['title']=='Method')
        self.assertEqual(current['id'],method['id']);self.assertEqual(current['chat'],method['chat'])
        self.assertEqual(next(s for s in state['sections'] if s['title']=='New')['chat'],[])

    def test_include_order_paths_cycles_and_exact_writeback(self):
        sources={'main.tex':r'''\documentclass{article}
\begin{document}
\begin{abstract}Original abstract.\end{abstract}
\input{./parts/intro}
\section{Method}Method $x=1$.
\include{parts/experiment}
\section{Conclusion}Conclusion.
\end{document}''',
            'parts/intro.tex':r'\section{Introduction}Intro.\input details',
            'parts/details.tex':r'\section{Background}Background.\input{../main}',
            'parts/experiment.tex':r'\section{Experiments}Results \cite{key}.',
            'unused.tex':r'\section{Unused}Not in main.'}
        folder,state=l.import_project(self.root,archive(sources),'ordered.zip')
        self.assertEqual([s['title'] for s in state['sections']],['Abstract','Introduction','Background','Method','Experiments','Conclusion'])
        self.assertTrue(all(s['initialized'] for s in state['sections']))
        edited=copy.deepcopy(state)
        for section in edited['sections']:
            section['text']=section['text'].replace('Method $x=1$.','Method $x=2$.').replace('Results', 'New results')
        l.apply_sections(folder,state,edited)
        for name,text in sources.items():
            expected=text.replace('Method $x=1$.','Method $x=2$.').replace('Results','New results')
            self.assertEqual((folder/'latex'/name).read_text(),expected)
        self.assertEqual([s['id'] for s in edited['sections']],[s['id'] for s in state['sections']])

    def test_parser_upgrade_preserves_user_state(self):
        section=self.state['sections'][1];section['chat']=[{'text':'preserve chat'}]
        self.state['selected']=1;self.state['latex'].pop('parserVersion')
        self.assertTrue(l.refresh(self.folder,self.state))
        self.assertEqual(self.state['sections'][1]['id'],section['id'])
        self.assertEqual(self.state['sections'][1]['chat'],section['chat'])
        self.assertEqual(self.state['selected'],1)
        self.assertFalse(l.refresh(self.folder,self.state))
    def test_file_edit_conflict_and_rollback(self):
        p=self.folder/'latex/main.tex';raw=p.read_bytes()
        with self.assertRaises(ValueError):l.edit_file(self.folder,self.state,'main.tex','bad','wronghash')
        self.assertEqual(p.read_bytes(),raw)
        with self.assertRaises(ValueError):l.edit_file(self.folder,self.state,'main.tex','',l.digest(raw))
        self.assertEqual(p.read_bytes(),raw)
    def test_zip_traversal_links_duplicates_limits_and_encoding(self):
        for files in [{'../escape.tex':'x'},{'/absolute.tex':'x'},{'bad\\name.tex':'x'},{'Main.tex':'x','main.tex':'y'},{'main.tex':b'\xff'}]:
            with self.assertRaises(ValueError):l.unzip(archive(files))
        out=io.BytesIO()
        with zipfile.ZipFile(out,'w') as z:
            item=zipfile.ZipInfo('main.tex');item.external_attr=(stat.S_IFLNK|0o777)<<16;z.writestr(item,'/etc/passwd')
        with self.assertRaises(ValueError):l.unzip(out.getvalue())
        with self.assertRaises(ValueError):l.unzip(b'not a zip')
    def test_comment_verbatim_and_balanced_heading(self):
        text=r'''% \section{Fake}
\begin{verbatim}\section{Fake too}\end{verbatim}
\section{A \textbf{nested} title}
Body
\subsection{Child} Child content'''
        parts=l.blocks(text,'part.tex');self.assertEqual(len(parts),1);self.assertIn('nested',parts[0][2]);self.assertIn('subsection',text[parts[0][0]:parts[0][1]])
    def test_main_selection_invalidates_compiled_pdf(self):
        state=self.state;l.write(self.folder/'latex/alternate.tex',r'\documentclass{article}\begin{document}Alternate\end{document}');l.refresh(self.folder,state)
        before=state['latex']['sourceHash'];state['latex']['main']='alternate.tex';l.refresh(self.folder,state,True)
        self.assertNotEqual(before,state['latex']['sourceHash'])
    def test_compiler_switch_invalidates_old_pdf_without_changing_source(self):
        meta=self.state['latex']
        original=meta['sourceHash']
        l.write(self.folder/'.latex/pdf-build.json',json.dumps({'sourceHash':original,'runId':'original'}))
        meta['compiler']=l.PDFLATEX_2026
        l.refresh(self.folder,self.state,True)
        self.assertTrue(l.build_status(self.folder,self.state)['stale'])
        with patch.object(l,'texlive_bin',return_value=None),self.assertRaisesRegex(ValueError,'MacTeX 2026'):
            l.compile_project(self.folder,self.state)
        meta.pop('compiler')
        l.refresh(self.folder,self.state,True)
        self.assertEqual(meta['sourceHash'],original)
        self.assertFalse(l.build_status(self.folder,self.state)['stale'])

    def test_texlive_build_uses_matching_toolchain_and_records_compiler(self):
        meta=self.state['latex'];meta['compiler']=l.PDFLATEX_2026
        l.refresh(self.folder,self.state,True)
        bindir=self.root/'texlive/2026/bin/universal-darwin'
        with patch.object(l,'texlive_bin',return_value=bindir),patch.object(l.subprocess,'Popen') as spawn:
            def finish(timeout):
                args=spawn.call_args.args[0]
                self.assertIn(str(bindir/'latexmk'),args)
                self.assertIn('-norc',args);self.assertIn('-synctex=1',args)
                self.assertIn('-pdflatex=pdflatex -no-shell-escape %O %S',args)
                self.assertEqual(spawn.call_args.kwargs['env']['PATH'].split(':')[0],str(bindir))
                out=Path(next(a.split('=',1)[1] for a in args if a.startswith('-outdir=')))
                (out/'main.pdf').write_bytes(b'%PDF-test')
                return 0
            spawn.return_value.wait.side_effect=finish
            result=l.compile_project(self.folder,self.state)
        self.assertTrue(result['ok']);self.assertEqual(result['compiler'],l.PDFLATEX_2026)
        self.assertEqual(result['sourceHash'],meta['sourceHash'])
    def test_uncompiled_and_stale_pdf_use_latest_sources(self):
        tools=PaperTools(self.folder,self.state)
        self.assertTrue(tools.search_paper('Original')['matches'])
        with self.assertRaisesRegex(ValueError,'编译'):tools.read_pdf_pages(1)
        l.write(self.folder/'.latex/compiled.pdf',b'%PDF-old')
        self.assertTrue(tools.search_paper('Original')['matches'])
        with self.assertRaisesRegex(ValueError,'编译'):tools.search_paper('Original',source='pdf')
    def test_outside_symlink_rejected(self):
        (self.folder/'latex/leak.tex').symlink_to(self.root/'secret')
        with self.assertRaises(ValueError):l.files(self.folder)
    def test_upload_rename_and_delete_project_files(self):
        import base64
        added=l.upload_files(self.folder,self.state,[
            {'path':'figs/plot.pdf','data':base64.b64encode(b'%PDF-1.4\nplot').decode('ascii')},
            {'path':'notes.tex','data':base64.b64encode(b'\\section{Notes}\nHello').decode('ascii')},
        ])
        self.assertEqual(added,['figs/plot.pdf','notes.tex'])
        self.assertIn('figs/plot.pdf',self.state['latex']['hashes'])
        self.assertTrue((self.folder/'latex/figs/plot.pdf').is_file())
        renamed=l.rename_file(self.folder,self.state,'figs/plot.pdf','figs/fig1.pdf')
        self.assertEqual(renamed,'figs/fig1.pdf')
        self.assertNotIn('figs/plot.pdf',self.state['latex']['hashes'])
        self.assertIn('figs/fig1.pdf',self.state['latex']['hashes'])
        self.assertTrue((self.folder/'latex/figs/fig1.pdf').is_file())
        with self.assertRaisesRegex(ValueError,'已存在'):
            l.rename_file(self.folder,self.state,'notes.tex','main.tex')
        renamed_main=l.rename_file(self.folder,self.state,'main.tex','paper.tex')
        self.assertEqual(renamed_main,'paper.tex')
        self.assertEqual(self.state['latex']['main'],'paper.tex')
        with self.assertRaisesRegex(ValueError,'主文档'):
            l.delete_file(self.folder,self.state,'paper.tex')
        deleted=l.delete_file(self.folder,self.state,'figs/fig1.pdf')
        self.assertEqual(deleted,'figs/fig1.pdf')
        self.assertNotIn('figs/fig1.pdf',self.state['latex']['hashes'])
        self.assertFalse((self.folder/'latex/figs/fig1.pdf').exists())

if __name__=='__main__':unittest.main()

import base64
import json
import unittest
from urllib.request import Request, urlopen
from unittest.mock import patch

import pymupdf

import server
import style_library
import style_memory
import test_http
from writing_agent import WritingAgent


class StrategyCollectionsTests(unittest.TestCase):
    setUp = test_http.HTTPTests.setUp
    post = test_http.HTTPTests.post
    headers = {'X-Draft-Library': '1'}

    def request(self, path, payload):
        status, body = self.post('/api/style-library/'+path, payload, self.headers)
        return status, json.loads(body)

    def get(self, path):
        request = Request(f'http://127.0.0.1:{self.server.server_port}/api/style-library/'+path, headers=self.headers)
        with urlopen(request, timeout=5) as response:
            return json.load(response)

    def use_library(self):
        self.server.library_root = self.server.root.parent/'library'
        self.project = self.server.root/'paper'
        self.root = self.server.library_root

    def add_paper(self, name, collection=None, *, analyzed=True, section='Abstract'):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((72, 72), name+' is a synthetic paper that discusses a specific observation with enough context.')
            raw = pdf.tobytes()
        payload = {'name':name+'.pdf', 'data':base64.b64encode(raw).decode()}
        if collection:
            payload['collection'] = collection
        status, paper = self.request('upload', payload)
        self.assertEqual(status, 200, paper)
        if analyzed:
            style_library.analyze_next(self.root, paper['id'],
                                        lambda request: self.analyzed_response(request, section), '')
        return paper['id']

    @staticmethod
    def model_output(result):
        return {'status':'completed','output':[{'content':[{'type':'output_text','text':json.dumps(result)}]}]}

    def analyzed_response(self, request, section='Abstract'):
        batch = json.loads(request['input'][0]['content'][0]['text'])
        example = {'paragraph_id':batch['excerpts'][0]['id'], 'role':'gap', 'section':section,
                   'purpose':'Identify a gap', 'logic':'Observation to limitation', 'sentence_moves':['State the gap'],
                   'wording':'Direct'}
        return self.model_output({'overview':'Synthetic overview', 'examples':[example]})

    def plan_response(self, request, *, inject_paper=None):
        data = json.loads(request['input'][0]['content'][0]['text'])
        sources = data['examples']
        source = sources[0] if sources else None
        ids = [source['paper_id']] if source else []
        if inject_paper:
            ids.append(inject_paper)
        options = [{'title':title, 'author':'mixed', 'hook':'Observation', 'contribution_framing':'Scope',
                    'paragraph_plan':['State the problem'], 'why_fit':'Matches the supplied draft', 'risks':[],
                    'paper_ids':ids, 'source_ids':[source['source_id']] if source else []}
                   for title in ('Context first', 'Limitation first')]
        return self.model_output({'diagnosis':'Two routes for this manuscript','missing_information':[],'options':options})

    def test_libraries_keep_existing_pdfs_and_analysis_when_moving_and_deleting(self):
        self.use_library()
        legacy = self.add_paper('Existing reference')
        before = (self.root/legacy/'paper.json').read_bytes()
        status, result = self.request('collections', {'action':'create','name':'My papers'})
        self.assertEqual(status, 200, result)
        group = result['id']
        new = self.add_paper('New reference', group, analyzed=False)
        self.assertEqual({p['id']:p['collection'] for p in self.get('collections')['items']},
                         {legacy:'default', new:group})
        status, result = self.request('collections', {'action':'rename','collection':group,'name':'Methods'})
        self.assertEqual(status, 200, result)
        self.assertIn({'id':group,'name':'Methods'}, self.get('collections')['collections'])
        self.assertEqual(self.request('collections', {'action':'move','collection':group,'paper_ids':[legacy]})[0], 200)
        self.assertEqual(self.request('collections', {'action':'delete','collection':group})[0], 200)
        self.assertEqual({p['collection'] for p in self.get('collections')['items']}, {'default'})
        self.assertEqual((self.root/legacy/'paper.json').read_bytes(), before)
        self.assertTrue((self.root/new/'original.pdf').exists())

    def test_recommendation_uses_only_checked_papers_and_reports_section_gaps(self):
        self.use_library()
        selected = self.add_paper('Unclassified new author')
        missing = self.add_paper('Wrong chapter', section='Introduction')
        unrelated = self.add_paper('Hongxin unrelated')
        payload = {'workspaceId':'paper','sectionId':'abstract','section':'abstract','goal':'Find a hook'}
        with patch.object(server,'assistant_response',side_effect=AssertionError('Select papers before model use')):
            self.assertEqual(self.request('recommend',payload)[0], 400)
            self.assertEqual(self.request('recommend',{**payload,'paper_ids':None})[0], 400)
        sent = []
        def generate(config, request, timeout):
            data = json.loads(request['input'][0]['content'][0]['text'])
            sent.append(data)
            return self.plan_response(request)
        with patch.object(server,'assistant_response',side_effect=generate):
            status, result = self.request('recommend',{**payload,'paper_ids':[selected,missing]})
            self.assertEqual(status, 200, result)
            self.assertEqual([p['id'] for p in sent[0]['candidate_papers']], [selected, missing])
            self.assertEqual({e['paper_id'] for e in sent[0]['examples']}, {selected})
            self.assertEqual(sent[0]['rules'], [])
            self.assertEqual(result['papers_without_section_examples'], ['Wrong chapter.pdf'])
            self.assertEqual(result['options'][0]['sources'][0]['page'], 1)
            status, result = self.request('recommend',{**payload,'paper_ids':[missing]})
            self.assertEqual(status, 200, result)
            self.assertEqual(result['options'][0]['sources'], [])
            self.assertEqual(result['papers_without_section_examples'], ['Wrong chapter.pdf'])
        with patch.object(server,'assistant_response',
                          side_effect=lambda config,body,timeout:self.plan_response(body,inject_paper=unrelated)):
            status, result = self.request('recommend',{**payload,'paper_ids':[selected]})
            self.assertEqual(status, 400, result)

    def test_failed_analysis_preserves_batches_and_retry_allows_recommendation(self):
        self.use_library()
        pid = self.add_paper('Interrupted', analyzed=False)
        paper = style_library.read(self.root,pid)
        paper['chunks'].append([{'id':'p2-b1','page':2,'text':'The second synthetic page.'}])
        paper['batches'] = 2
        style_library.write(self.root/pid/'paper.json',paper)
        payload = {'workspaceId':'paper','sectionId':'abstract','section':'abstract','paper_ids':[pid]}
        with patch.object(server,'assistant_response',side_effect=AssertionError('Analyze first')):
            self.assertEqual(self.request('recommend',payload)[0], 400)
        batches = []
        def generate(config, request, timeout):
            if request['text']['format']['name']=='writing_strategy':
                return self.plan_response(request)
            batch = json.loads(request['input'][0]['content'][0]['text'])['batch']
            batches.append(batch)
            if batches == [1,2]:
                raise server.CloudError('Synthetic quota error',429)
            return self.analyzed_response(request)
        with patch.object(server,'assistant_response',side_effect=generate):
            self.assertEqual(self.request('analyze',{'paper_id':pid})[1]['done'], 1)
            status, error = self.request('analyze',{'paper_id':pid})
            self.assertEqual(status, 502)
            self.assertIn('Synthetic quota error',error['error'])
            self.assertEqual(style_library.read(self.root,pid)['done'],1)
            self.assertEqual(self.request('analyze',{'paper_id':pid})[1]['done'], 2)
            self.assertEqual(self.request('recommend',payload)[0], 200)
        self.assertEqual(batches,[1,2,2])

    def test_section_selection_and_adopted_plan_survive_switches_and_legacy_settings(self):
        self.use_library()
        first = self.add_paper('First')
        second = self.add_paper('Second')
        group = self.request('collections',{'action':'create','name':'Section references'})[1]['id']
        self.state['sections'].append({**self.state['sections'][0],'id':'second','filename':'02-abstract.md'})
        server.write_state(self.project,self.state,None)
        style_library.save_selection(self.project,self.root,{'paper_ids':[second]})
        for sid,paper,collection in [('abstract',first,group),('second',second,'default')]:
            self.assertEqual(self.request('section-selection',{'workspaceId':'paper','sectionId':sid,
                             'collection':collection,'paper_ids':[paper],'goal':sid})[0],200)
            with patch.object(server,'assistant_response',side_effect=lambda config,body,timeout:self.plan_response(body)):
                status, result = self.request('recommend',{'workspaceId':'paper','sectionId':sid,'section':'abstract',
                                                          'paper_ids':[paper]})
            self.assertEqual(status,200,result)
            self.assertEqual(self.request('adopt-strategy',{'workspaceId':'paper','proposal_id':result['id'],'index':0})[0],200)
        style_memory.set_settings(self.project,'auto','Keep existing choices')
        for sid,paper,collection in [('abstract',first,group),('second',second,'default')]:
            opened = self.get('strategy?workspaceId=paper&sectionId='+sid)
            self.assertEqual(opened['selection']['paper_ids'],[paper])
            self.assertEqual(opened['selection']['collection'],collection)
            self.assertEqual(opened['dashboard']['selected_plan']['option']['paper_ids'],[paper])
        self.assertEqual(style_library.selected(self.project)['paper_ids'],[second])
        agent = WritingAgent(self.project,self.state,self.state['sections'][0],'Revise',None,'test',library_root=self.root)
        self.assertEqual(agent.style_settings['paper_ids'],[first])

    def test_auto_groups_five_papers_by_shared_author_and_preserves_custom_name(self):
        self.use_library()
        ids = []
        for idx in range(5):
            doc = pymupdf.open()
            page = doc.new_page()
            page.insert_text((72, 72), f'Paper Title {idx}\nAlice Zhang, Bob Li\nAbstract\n' + ('Sample academic prose. ' * 8))
            doc.set_metadata({'author': 'Alice Zhang, Bob Li'})
            raw = doc.tobytes()
            doc.close()
            status, res = self.request('upload', {'name': f'paper_{idx}.pdf', 'data': base64.b64encode(raw).decode(), 'collection': 'default'})
            self.assertEqual(status, 200, res)
            ids.append(res['id'])
            if idx < 4:
                self.assertNotIn('auto_grouped', res)
            else:
                self.assertIn('auto_grouped', res)
                self.assertEqual(res['auto_grouped'][0]['author'], 'Alice Zhang')
                self.assertEqual(res['auto_grouped'][0]['count'], 5)
                auto_id = res['auto_grouped'][0]['id']

        # Rename the auto-created library to a custom name
        self.assertEqual(self.request('collections', {'action': 'rename', 'collection': auto_id, 'name': 'My Mentor Style'})[0], 200)

        # Uploading a 6th paper by the same author joins the renamed library without duplicating it
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((72, 72), 'Paper Title 6\nAlice Zhang\nAbstract\n' + ('Another unique paragraph. ' * 8))
        doc.set_metadata({'author': 'Alice Zhang'})
        raw6 = doc.tobytes()
        doc.close()
        status6, res6 = self.request('upload', {'name': 'paper_6.pdf', 'data': base64.b64encode(raw6).decode(), 'collection': 'default'})
        self.assertEqual(status6, 200, res6)
        cat = style_library.collections(self.root)
        custom_groups = [c for c in cat['collections'] if c['id'] != 'default']
        self.assertEqual(len(custom_groups), 1)
        self.assertEqual(custom_groups[0]['name'], 'My Mentor Style')
        p6 = next(p for p in cat['items'] if p['id'] == res6['id'])
        self.assertEqual(p6['collection'], auto_id)

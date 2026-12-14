import json
import unittest
from unittest.mock import patch

import claude_writer
import server


class ModelConnections(unittest.TestCase):
    @patch('server.cloud_json', return_value={'status': 'completed'})
    def test_assistant_routes_keep_each_endpoint_key_and_model(self, cloud):
        config = {'openai_key':'official-key', 'openai_model':'official-model',
                  'sub2api_key':'gateway-key', 'sub2api_model':'gateway-model',
                  'sub2api_url':'http://127.0.0.1:18080/v1/responses'}
        for route,url,key,model in (
            ('openai','https://api.openai.com/v1/responses','official-key','official-model'),
            ('sub2api','http://127.0.0.1:18080/v1/responses','gateway-key','gateway-model'),
        ):
            server.assistant_response({**config,'openai_route':route}, {'store':True}, 5)
            endpoint,headers,data,_=cloud.call_args.args
            self.assertEqual(endpoint,url)
            self.assertEqual(headers['Authorization'],'Bearer '+key)
            self.assertEqual(json.loads(data),{'model':model,'store':False})
        with self.assertRaises(ValueError):
            server.openai_connection({**config,'sub2api_url':'https://unrelated.test'},'sub2api')

    @patch('openai_writer.generate')
    def test_opencode_models_use_selected_plan_and_separate_api_key(self, generate):
        generate.return_value = {'candidates': [{'content': {'parts': [{'text': 'OK'}]}}]}
        config = {'writer_provider': 'opencode', 'opencode_model': 'writing-model',
                  'opencode_key': 'console-test-key', 'openai_key': 'separate-test-key'}
        for plan, path in [('console', ''), ('go', '/go')]:
            config['opencode_plan'] = plan
            self.assertEqual(server.test_model(config),
                             {'ok': True, 'model': 'writing-model', 'provider': 'opencode'})
            self.assertEqual(generate.call_args.args[:2], ('console-test-key', 'writing-model'))
            self.assertEqual(generate.call_args.kwargs['endpoint'],
                             f'https://opencode.ai/inference{path}/openai/v1/responses')
            self.assertTrue(generate.call_args.kwargs['extra_headers']['X-Opencode-Session'].startswith('ses_'))
        config['opencode_plan'] = 'https://unrelated.test'
        with self.assertRaises(ValueError):
            server.writer_connection(config)

    @patch('antigravity_writer.generate')
    @patch('antigravity_writer.executable', return_value='/test/agy')
    def test_antigravity_connection_uses_local_cli_without_api_credentials(self, executable, generate):
        generate.return_value = {'candidates': [{'content': {'parts': [{'text': 'OK'}]}}]}
        config = {'writer_provider': 'antigravity'}
        self.assertEqual(server.test_model(config), {'ok': True, 'provider': 'antigravity', 'model': 'agy'})
        self.assertEqual(generate.call_args.args[0], '/test/agy')
        self.assertEqual(generate.call_args.args[1]['contents'][0]['parts'][0]['text'], 'Reply with OK.')
        check = lambda: None
        server.writer_connection(config)[2].stream({}, 2, lambda value: None, check)
        self.assertIs(generate.call_args.args[-1], check)

    @patch('server.adc_token', return_value='test-token')
    @patch('server.cloud_json')
    def test_vertex_claude_and_tool_round_trip(self, post, token):
        config = {'writer_provider': 'gcp', 'gcp_model': claude_writer.MODEL,
                  'gcp_project': 'test-project', 'gcp_auth': 'express', 'gcp_key': 'unrelated'}
        post.return_value = {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': 'OK'}]}
        self.assertEqual(server.test_model(config)['model'], claude_writer.MODEL)
        url, headers, data, _ = post.call_args.args
        self.assertEqual(url, 'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/publishers/anthropic/models/claude-fable-5-2:rawPredict')
        self.assertNotIn('x-goog-api-key', headers)
        self.assertEqual(headers['Authorization'], 'Bearer test-token')
        body = json.loads(data)
        self.assertEqual(body['messages'][0]['content'], [{'type': 'text', 'text': 'Reply with OK.'}])
        self.assertNotIn('tools', body)
        _, _, generate = server.writer_connection(config)
        blocks = [{'type': 'tool_use', 'id': 'call1', 'name': 'read', 'input': {}}]
        post.return_value = {'stop_reason': 'tool_use', 'content': blocks}
        body = {'contents': [{'role': 'user', 'parts': [{'text': 'Review'}]}],
                'generationConfig': {'maxOutputTokens': 4096},
                'tools': [{'functionDeclarations': [{'name': 'read', 'parameters': {'type': 'OBJECT'}}]}]}
        turn = generate(body, 5)['candidates'][0]['content']
        self.assertEqual(turn['parts'][0]['functionCall']['id'], 'call1')
        reply = {'id': 'call1', 'response': {'output': 'page 1'}, 'parts': [{'inlineData': {'mimeType': 'image/png', 'data': 'AA=='}}]}
        body['contents'] += [turn, {'role': 'user', 'parts': [{'functionResponse': reply}]}]
        request = claude_writer.request_body(body)
        self.assertEqual(request['tools'][0]['input_schema']['type'], 'object')
        self.assertEqual(request['messages'][1]['content'], blocks)
        result = request['messages'][2]['content'][0]
        self.assertEqual(result['tool_use_id'], 'call1')
        self.assertEqual(result['content'][1]['source']['media_type'], 'image/png')

    @patch('server.cloud_json')
    def test_google_channels_use_exact_model_and_require_text(self, post):
        config = {'gcp_key': 'test-key', 'gemini_key': 'test-key'}
        for provider in ('gcp', 'gemini'):
            config.update(writer_provider=provider, gcp_model='alternative', gemini_model='alternative')
            post.return_value = {'candidates': [{'content': {'parts': [{'text': 'OK'}]}}]}
            self.assertEqual(server.test_model(config), {'ok': True, 'model': 'alternative', 'provider': provider})
            self.assertIn('/models/alternative:generateContent', post.call_args.args[0])
            post.return_value = {'candidates': [{}]}
            with self.assertRaises(ValueError):
                server.test_model(config)

    @patch('openai_writer.generate')
    def test_openai_uses_selected_model(self, generate):
        generate.return_value = {'candidates': [{'content': {'parts': [{'text': 'OK'}]}}]}
        for model in ('extra-writer', 'assistant'):
            server.test_model({'writer_provider': 'openai', 'openai_key': 'test-key', 'openai_writer_model': model})
            self.assertEqual(generate.call_args.args[:2], ('test-key', model))

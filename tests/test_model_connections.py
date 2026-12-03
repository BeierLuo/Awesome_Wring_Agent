import json
import unittest
from unittest.mock import patch

import claude_writer
import server


class ModelConnections(unittest.TestCase):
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

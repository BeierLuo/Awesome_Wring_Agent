"""Adapt a local Antigravity CLI turn to Caret's writing response format."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time


def executable():
    binary = shutil.which('agy')
    if binary:
        return str(Path(binary).resolve())
    for location in ('.local/bin/agy', '.local/share/magpie-agy-cli/agy'):
        binary = Path.home() / location
        if binary.is_file() and os.access(binary, os.X_OK):
            return str(binary)
    raise ValueError('找不到 Antigravity CLI（agy）。请安装 CLI 后重试。')


def list_models():
    try:
        result = subprocess.run([executable(),'models'], capture_output=True, text=True, timeout=15, check=True)
    except (OSError, subprocess.SubprocessError):
        raise ValueError('无法获取 Antigravity CLI 模型。请检查 CLI 登录。') from None
    models = []
    for line in result.stdout.splitlines():
        model, separator, name = line.partition('\t')
        if separator and model.strip() and name.strip():
            models.append({'id':model.strip(), 'name':name.strip()})
    if not models:
        raise ValueError('Antigravity CLI 没有返回可用模型。')
    return models


def generate(binary, body, timeout, check, *, model=None):
    instructions = '\n'.join(p['text'] for p in body.get('systemInstruction', {}).get('parts', []))
    if body.get('tools'):
        instructions += (
            '\n本次调用只能使用已提供的文字。若需要未提供的证据，请说明缺少什么。'
            '修改 LaTeX 时，本轮上下文的 replacement_scope 优先于通用写作规则。'
            '仅在当前模式准许改稿且需要局部修改时，返回唯一一个 latex-edit 代码块，内容是 {"edits":[{"old":"精确原文","new":"替换源码"}]}。'
            '选中段落后，old 必须来自该选区。只有用户明确要求整节稿时才返回完整 latex 代码块。'
        )
    turns = [
        {'role': turn['role'], 'text': '\n'.join(p['text'] for p in turn['parts'] if 'text' in p)}
        for turn in body['contents']
    ]
    prompt = f'{instructions}\n\nCaret 提供的对话和本轮任务（按时间顺序，最后一条是当前任务）\n'
    prompt += json.dumps(turns, ensure_ascii=False)
    settings = {
        'toolPermission': 'strict',
        'allowNonWorkspaceAccess': False,
        'permissions': {'deny': ['command(*)', 'read_file(*)', 'write_file(*)', 'mcp(*)', 'read_url(*)']},
    }
    schema = {
        'type': 'object',
        'properties': {'answer': {'type': 'string'}},
        'required': ['answer'],
        'additionalProperties': False,
    }
    prompt += '\nReturn the complete reply in the answer field of the output schema.'
    message = json.dumps({'event': 'user', 'message': {'content': prompt}}, ensure_ascii=False) + '\n'
    args = [
        binary, '--input-format', 'stream-json', '--output-format', 'stream-json',
        '--print-timeout', f'{max(1, int(timeout))}s', '--disable-slash-commands',
        '--sandbox', '--settings', json.dumps(settings), '--json-schema', json.dumps(schema),
    ]
    if model:
        args.extend(['--model',model])
    deadline = time.monotonic() + timeout
    with tempfile.TemporaryDirectory(prefix='caret-agy-') as cwd, tempfile.TemporaryFile(dir=cwd) as request:
        request.write(message.encode('utf-8'))
        request.seek(0)
        check()
        try:
            child = subprocess.Popen(
                args, cwd=cwd, stdin=request, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, encoding='utf-8', errors='replace',
            )
        except OSError:
            raise ValueError('无法启动 Antigravity CLI（agy）。请检查 CLI 安装。') from None
        with child:
            try:
                while True:
                    check()
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise ValueError('Antigravity CLI 请求超时。请缩小修改范围后重试。')
                    try:
                        output, _ = child.communicate(timeout=min(0.25, remaining))
                        break
                    except subprocess.TimeoutExpired:
                        continue
            finally:
                if child.poll() is None:
                    child.kill()
                    child.communicate()
    check()
    result = None
    try:
        for line in output.splitlines():
            event = json.loads(line)
            if event.get('event') == 'result':
                result = event['result']
    except (AttributeError, KeyError, ValueError):
        result = None
    if child.returncode or not isinstance(result, dict) or result.get('status') != 'SUCCESS':
        raise ValueError('Antigravity CLI 未完成请求。请在终端检查登录、模型额度或连接。')
    structured = result.get('structured_output')
    response = structured.get('answer') if isinstance(structured, dict) else None
    if not isinstance(response, str) or not response.strip():
        raise ValueError('Antigravity CLI 没有返回正文。')
    usage = result.get('usage') or {}
    token_fields = {
        'input_tokens': 'promptTokenCount',
        'output_tokens': 'candidatesTokenCount',
        'thinking_tokens': 'thoughtsTokenCount',
        'total_tokens': 'totalTokenCount',
    }
    return {
        'candidates': [{'content': {'role': 'model', 'parts': [{'text': response}]}, 'finishReason': 'STOP'}],
        'usageMetadata': {target: usage.get(source) for source, target in token_fields.items()},
    }

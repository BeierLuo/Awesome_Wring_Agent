#!/usr/bin/env python3
"""Local-only paper workspace with a private local API configuration file."""
import localization
import argparse, base64, copy, json, mimetypes, os, re, shutil, subprocess, sys, threading, uuid, webbrowser, urllib.request, urllib.error
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, quote, urlencode
from datetime import datetime, timezone

BASE=Path(__file__).resolve().parent
LOCK=threading.Lock()
RUNS_LOCK=threading.Lock()
RUNS={}
LATEX_BUILD_LOCK=threading.Lock()
OVERLEAF_LOCK=threading.Lock()
sys.path.insert(0,str(BASE))
def now(): return datetime.now(timezone.utc).isoformat()
def atomic(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_bytes(data if isinstance(data,bytes) else data.encode('utf-8'))
    os.replace(tmp,path)
def safe_id(value):
    if not isinstance(value,str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,80}',value): raise ValueError('无效Project ID')
    return value

GCP_FIELDS={'gcp_auth','gcp_key','gcp_project','gcp_location','gcp_model','gcp_pdf_mode','gcp_bucket'}
SUB2API_FIELDS={'sub2api_url','sub2api_key','sub2api_model','sub2api_writer_model'}
ASSISTANT_FIELDS={'openai_route','openai_key','openai_model'} | SUB2API_FIELDS
SUB2API_DEFAULT='http://127.0.0.1:18080/v1'
OPENCODE_FIELDS={'opencode_plan', 'opencode_key', 'opencode_model'}
OPENCODE_ENDPOINTS={'console': 'https://opencode.ai/inference', 'go': 'https://opencode.ai/inference/go'}
OPENCODE_USER_AGENT='Caret/0.3.10'
OPENCODE_MODEL_ID=re.compile(r'[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}')
CONFIG_FIELDS={'gcp_models','gemini_models','openai_writer_models','gemini_key','gemini_model','openai_writer_model','writer_provider','opencode_models','sub2api_writer_models','antigravity_model'} | GCP_FIELDS | OPENCODE_FIELDS | ASSISTANT_FIELDS
def config_location(server): return getattr(server,'config_dir',BASE/'.local')/'api-config.json'
def read_config(server):
    path=config_location(server)
    if not path.exists(): return {}
    os.chmod(path.parent,0o700);os.chmod(path,0o600)
    data=json.loads(path.read_text())
    return {k:v for k,v in data.items() if k in CONFIG_FIELDS and isinstance(v,str)}
def write_config(server,data):
    if not isinstance(data,dict) or set(data)-CONFIG_FIELDS: raise ValueError('配置字段无效')
    # Partial updates preserve existing credentials. An empty object explicitly clears settings.
    cleaned=read_config(server) if data else {}
    for k,value in data.items():
        if not isinstance(value,str) or len(value)>8192: raise ValueError('配置值无效')
        value=value.strip()
        if k.endswith('_key') and ('redacted' in value.lower() or value.startswith('<hidden')): raise ValueError('请输入真实 API Key，不要保存被遮蔽的占位符')
        cleaned[k]=value
    path=config_location(server);path.parent.mkdir(parents=True,exist_ok=True,mode=0o700);os.chmod(path.parent,0o700)
    tmp=path.with_name('api-config-'+str(uuid.uuid4())+'.tmp')
    try:
        fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as f:
            json.dump(cleaned,f,ensure_ascii=False,indent=2);f.flush();os.fsync(f.fileno())
        os.replace(tmp,path);os.chmod(path,0o600)
    finally:
        if tmp.exists(): tmp.unlink()


def preference_store(server):
    import preferences
    return preferences.Store(getattr(server,'preference_root',config_location(server).parent/'preferences'))

def preference_context(server, params):
    import preferences
    wid=params.get('workspaceId');sid=params.get('sectionId');state={};target=None
    if wid:
        folder=server.root/safe_id(wid)
        if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在或已移入回收站')
        state=read_state(folder)
        if sid:
            target=next((x for x in state['sections'] if x['id']==sid),None)
            if not target:raise ValueError('章节不存在')
    elif sid:raise ValueError('请先选择论文')
    ctx=preferences.context(state,target)
    if target:
        import style_memory
        ctx['section_type']=style_memory.settings(folder).get('section_types',{}).get(target['id'],ctx['section_type'])
    return ctx,state,target


class CloudError(Exception):
    def __init__(self, message, code=502):
        super().__init__(message);self.code=code

def cloud_json(url, headers, data=None, method=None, timeout=180):
    req=urllib.request.Request(url,headers=headers,data=data,method=method)
    try:
        with urllib.request.urlopen(req,timeout=timeout) as response: return json.load(response)
    except urllib.error.HTTPError as e:
        # Do not reflect upstream bodies: they can contain credentials or paper text.
        messages={400:'请求参数不被接受，请检查认证方式、模型、地区和 PDF 大小。',401:'认证失败，请检查 GCP Key 或重新登录 ADC。',403:'权限不足，请检查 API 是否启用、账单、Key 限制和资源访问权限。',404:'未找到模型或资源，请检查项目、地区、模型 ID 以及 Key 的认证方式。',412:'对象已存在。',429:'额度不足或请求过多，请稍后重试。'}
        raise CloudError('Google Cloud（HTTP '+str(e.code)+'）：'+messages.get(e.code,'服务暂时不可用，请稍后重试。'),e.code) from None
    except (urllib.error.URLError,TimeoutError,OSError,ValueError):
        raise CloudError('无法连接 Google Cloud，或响应超时。请检查本机网络后重试。') from None

def adc_token():
    executable=shutil.which('gcloud')
    if not executable and Path('/opt/homebrew/share/google-cloud-sdk/bin/gcloud').is_file(): executable='/opt/homebrew/share/google-cloud-sdk/bin/gcloud'
    if not executable: raise ValueError('未找到 Google Cloud CLI。请安装 gcloud 并运行 gcloud auth application-default login，或在设置中改用 API Key。')
    try:
        result=subprocess.run([executable,'auth','application-default','print-access-token','--quiet'],capture_output=True,text=True,timeout=25)
    except (OSError,subprocess.TimeoutExpired): raise ValueError('无法读取 ADC 登录，请在终端重新登录 Google Cloud。') from None
    token=result.stdout.strip()
    if result.returncode or not token or any(c.isspace() for c in token): raise ValueError('ADC 登录不可用，请运行 gcloud auth application-default login 后重试。')
    return token

def gcp_connection(config):
    mode=config.get('gcp_auth') or 'express'
    model=config.get('gcp_model') or 'gemini-4-argon'
    location=config.get('gcp_location') or 'global'
    project=config.get('gcp_project','')
    from claude_writer import MODEL
    if model == MODEL:
        mode, location = 'adc', 'global'
    if mode not in {'express','standard_key','adc'}: raise ValueError('GCP 认证方式无效')
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}',model): raise ValueError('请填写有效的 GCP 模型 ID')
    if not re.fullmatch(r'[a-z][a-z0-9-]{0,40}',location): raise ValueError('GCP 地区无效')
    if mode!='express' and not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,62}',project): raise ValueError('请填写 Google Cloud 项目 ID（不是项目显示名称）')
    headers={'Content-Type':'application/json'}
    if mode=='adc': headers['Authorization']='Bearer '+adc_token();headers['x-goog-user-project']=project
    else:
        key=config.get('gcp_key','').strip()
        if not key or any(c.isspace() for c in key) or 'redacted' in key.lower(): raise ValueError('请填写真实的 GCP API Key')
        headers['x-goog-api-key']=key
    host='aiplatform.googleapis.com' if mode=='express' or location=='global' else location+'-aiplatform.googleapis.com'
    resource='' if mode=='express' else 'projects/'+project+'/locations/'+location+'/'
    if model == MODEL:
        return 'https://'+host+'/v1/'+resource+'publishers/anthropic/models/'+model+':rawPredict',headers
    return 'https://'+host+'/v1/'+resource+'publishers/google/models/'+model+':generateContent',headers

def gcp_request(server, payload, test=False):
    if not test: raise ValueError('写作已迁移到按需读取 Agent，请刷新页面后重试。')
    overrides=payload.get('config',{})
    if not isinstance(overrides,dict) or set(overrides)-GCP_FIELDS or any(not isinstance(v,str) or len(v)>8192 for v in overrides.values()): raise ValueError('GCP 配置无效')
    with LOCK: config={**read_config(server),**{k:v.strip() for k,v in overrides.items()}}
    return test_model({**config,'writer_provider':'gcp'})


def test_model(config):
    provider,model,generate=writer_connection(config)
    body={'contents':[{'role':'user','parts':[{'text':'Reply with OK.'}]}],'generationConfig':{'maxOutputTokens':1024}}
    result=generate(body,90)
    candidates=result.get('candidates') or []
    parts=candidates[0].get('content',{}).get('parts',[]) if candidates else []
    if not any(part.get('text','').strip() for part in parts if not part.get('thought')):
        raise ValueError('模型未返回测试文本。')
    return {'ok':True,'provider':provider,'model':model}


def paper_snapshot(server,payload):
    wid=safe_id(payload.get('workspaceId'));folder=server.root/wid
    if folder.is_symlink(): raise ValueError('不支持链接到其他位置的Project')
    with LOCK:
        state=read_state(folder);validate(state)
    return folder,state


def writer_efforts(provider,model):
    # Conservative support list; unknown/legacy models retain their API defaults.
    if provider in {'openai','sub2api'}:
        if re.match(r'^gpt-(?:5|6)(?:[.-]|$)',model) and not any(x in model for x in ('-pro','-chat','-image')):
            return {'low','medium','high'}
        if re.match(r'^o[134](?:-|$)',model) and '-pro' not in model and not model.startswith(('o1-mini','o1-preview')):return {'low','medium','high'}
    elif provider in {'gcp','gemini'}:
        if re.match(r'^gemini-4-(?:carbon|argon)(?:-|$)',model):return {'low','medium','high'}
        if 'image' not in model and re.match(r'^gemini-(?:3\.1-(?:pro|flash-lite)|3\.[5-8]-flash|3-flash)(?:-|$)',model):return {'low','medium','high'}
    return set()


def writer_body(body,provider,model,effort):
    if effort=='default':return body
    if effort not in writer_efforts(provider,model):raise ValueError('当前模型不支持所选思考强度，请改用默认。')
    result=copy.deepcopy(body)
    if provider in {'openai','sub2api'}:result['reasoningEffort']=effort
    else:result.setdefault('generationConfig',{})['thinkingConfig']={'thinkingLevel':effort.upper()}
    return result


def opencode_endpoint(plan):
    endpoint=OPENCODE_ENDPOINTS.get(plan or 'console')
    if not endpoint:
        raise ValueError('请选择 OpenCode Console 或 OpenCode Go。')
    return endpoint


def opencode_models(plan):
    url=opencode_endpoint(plan)+'/v1/models'
    try:
        request=urllib.request.Request(url, headers={'User-Agent':OPENCODE_USER_AGENT,'Accept':'application/json'})
        with urllib.request.urlopen(request, timeout=15) as response:
            catalog=json.load(response)['data']
        models=[]
        for entry in catalog:
            if entry.get('type')!='chat' or not OPENCODE_MODEL_ID.fullmatch(entry.get('id','')):
                continue
            text_cost=entry.get('cost',{}).get('text',{})
            if all(text_cost.get(direction,{}).get('price')==0 for direction in ('input','output')):
                continue
            models.append({'id':entry['id'], 'name':entry.get('name') or entry['id']})
        return sorted(models, key=lambda model: model['name'].casefold())
    except (urllib.error.URLError, OSError, ValueError, KeyError, TypeError, AttributeError):
        raise CloudError('无法加载 OpenCode 模型列表，请稍后重试。') from None


def openai_connection(config, route, *, writer=False, require_model=True):
    if route=='openai':
        base='https://api.openai.com/v1'
        service='OpenAI'
    elif route=='sub2api':
        raw=(config.get('sub2api_url') or SUB2API_DEFAULT).strip().rstrip('/')
        parsed=urlparse(raw)
        if (parsed.scheme not in {'http','https'} or parsed.hostname not in {'localhost','127.0.0.1','::1'}
                or parsed.username is not None or parsed.query or parsed.fragment or parsed.params
                or parsed.path not in {'','/v1','/v1/responses'}):
            raise ValueError('Sub2API 地址应为本机 HTTP 或 HTTPS 地址，例如 http://127.0.0.1:18080/v1。')
        host=f'[{parsed.hostname}]' if parsed.hostname=='::1' else parsed.hostname
        port=parsed.port
        base=f'{parsed.scheme}://{host}'+(f':{port}' if port else '')+'/v1'
        service='Sub2API'
    else:
        raise ValueError('OpenAI 接口无效。')
    key=config.get(route+'_key','')
    if not key or not key.isascii() or any(c.isspace() for c in key) or 'redacted' in key.lower():
        raise ValueError(f'请填写有效的 {service} API Key。')
    model=(config.get(route+'_writer_model') if writer else None) or config.get(route+'_model')
    if not model and route=='openai':
        model='gpt-4.1'
    if require_model and (not model or not OPENCODE_MODEL_ID.fullmatch(model)):
        raise ValueError(f'请选择有效的 {service} 模型。')
    return base,key,model,service


def assistant_response(config, body, timeout):
    route=config.get('openai_route') or 'openai'
    base,key,model,service=openai_connection(config,route)
    request={**body,'model':model,'store':False}
    try:
        return cloud_json(base+'/responses',{'Content-Type':'application/json','Authorization':'Bearer '+key},
                          json.dumps(request).encode(),'POST',timeout=timeout)
    except CloudError as e:
        hint={401:'请检查此入口的 API Key。',403:'请检查模型访问权限。',429:'请检查额度或稍后重试。'}.get(e.code,'请检查模型或连接后重试。')
        raise CloudError(f'{service} 请求失败（HTTP {e.code}）。{hint}',e.code) from None


def model_catalog(provider, config):
    if provider=='antigravity':
        from antigravity_writer import list_models
        return {'models':list_models()}
    if provider=='opencode':
        return {'models':opencode_models(config.get('opencode_plan'))}
    if provider in {'openai','sub2api'}:
        base,key,_,_=openai_connection(config,provider,require_model=False)
        url=base+'/models'
        headers={'Authorization':'Bearer '+key}
    elif provider=='gemini':
        key=config.get('gemini_key','')
        if not key or not key.isascii() or any(c.isspace() for c in key):
            raise ValueError('请填写 Gemini API Key。')
        url='https://generativelanguage.googleapis.com/v1beta/models'
        headers={'x-goog-api-key':key}
    elif provider=='gcp':
        mode=config.get('gcp_auth') or 'express'
        if mode in {'express','standard_key'}:
            # Publisher model discovery uses OAuth. Key authentication still works for generation.
            if not config.get('gcp_key'):
                raise ValueError('请填写 GCP API Key。')
            ids=['gemini-4-argon','gemini-4-carbon','gemini-3.1-pro-preview','gemini-3-flash-preview','gemini-2.5-pro','gemini-2.5-flash']
            if config.get('gcp_project'):
                ids.append('claude-fable-5-2')
            return {'models':[{'id':model,'name':model} for model in ids],'source':'reference'}
        endpoint,headers=gcp_connection({**config,'gcp_model':'gemini-4-argon'})
        url=urlparse(endpoint)._replace(path='/v1beta1/publishers/google/models').geturl()
    else:
        raise ValueError('写作服务无效')
    models={}
    token=''
    try:
        for _ in range(10):
            page=('?'+urlencode({'pageSize':100, **({'pageToken':token} if token else {})})
                  if provider in {'gemini','gcp'} else '')
            with urllib.request.urlopen(urllib.request.Request(url+page,headers=headers),timeout=8) as response:
                catalog=json.load(response)
            for item in catalog.get({'gemini':'models','gcp':'publisherModels'}.get(provider,'data'),[]):
                model=item.get('id') or item.get('name','').rsplit('/',1)[-1]
                if not OPENCODE_MODEL_ID.fullmatch(model):
                    continue
                if provider=='gemini' and 'generateContent' not in item.get('supportedGenerationMethods',[]):
                    continue
                if provider=='gcp' and not model.startswith('gemini-'):
                    continue
                models[model]={'id':model,'name':item.get('displayName') or model}
            token=catalog.get('nextPageToken')
            if not token or provider not in {'gemini','gcp'}:
                break
    except urllib.error.HTTPError as e:
        raise CloudError(f'获取模型失败（HTTP {e.code}）。请检查此入口的认证配置。',e.code) from None
    except (OSError,ValueError,TypeError,AttributeError):
        raise CloudError('无法获取模型列表，请检查连接后重试。') from None
    if provider=='gcp' and config.get('gcp_project'):
        models['claude-fable-5-2']={'id':'claude-fable-5-2','name':'Claude Fable 5.2'}
    return {'models':sorted(models.values(),key=lambda item:item['name'].casefold())}


def writer_connection(config, *, session_id=None):
    provider=config.get('writer_provider') or 'gcp'
    if provider=='antigravity':
        import antigravity_writer
        binary=antigravity_writer.executable()

        model=config.get('antigravity_model') or 'agy'
        if not OPENCODE_MODEL_ID.fullmatch(model):
            raise ValueError('请选择有效的 Antigravity CLI 模型。')

        def generate(body, timeout):
            return stream(body,timeout,lambda text:None,lambda:None)

        def stream(body, timeout, on_text, check, on_status=None):
            if model=='agy':
                return antigravity_writer.generate(binary, body, timeout, check)
            return antigravity_writer.generate(binary, body, timeout, check, model=model)

        generate.stream=stream
        generate.provider=provider
        generate.reasoning_effort='default'
        generate.label='Antigravity CLI'
        return provider,model,generate
    if provider=='opencode':
        import openai_writer
        endpoint=opencode_endpoint(config.get('opencode_plan'))+'/openai/v1/responses'
        key=config.get('opencode_key','')
        if not key or not key.isascii() or any(c.isspace() for c in key) or 'redacted' in key.lower():
            raise ValueError('请在 API 设置中填写 OpenCode API Key。')
        model=config.get('opencode_model','')
        if not OPENCODE_MODEL_ID.fullmatch(model):
            raise ValueError('请选择或输入有效的 OpenCode 模型 ID。')
        headers={'User-Agent':OPENCODE_USER_AGENT, 'Accept':'text/event-stream',
                 'X-Opencode-Session':session_id or 'ses_'+uuid.uuid4().hex}

        def stream(body,timeout,on_text,check,on_status=None):
            return openai_writer.generate(key,model,body,timeout,on_text,check,on_status,
                                          endpoint=endpoint,service='OpenCode API',extra_headers=headers)

        def generate(body,timeout):
            return stream(body,timeout,lambda text:None,lambda:None)

        generate.stream=stream
        generate.provider=provider
        generate.reasoning_effort='default'
        generate.label='OpenCode API'
        return provider,model,generate
    if provider=='gcp':
        url,headers=gcp_connection(config)
        # Function-call ids and response parts are supported by this API version.
        if not url.endswith(':rawPredict'):url=url.replace('/v1/','/v1beta1/',1)
        model=config.get('gcp_model') or 'gemini-4-argon'
    elif provider=='gemini':
        key=config.get('gemini_key','');model=config.get('gemini_model','').removeprefix('models/')
        if not key or any(c.isspace() for c in key) or 'redacted' in key.lower(): raise ValueError('请填写真实的 Gemini API Key')
        if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}',model): raise ValueError('请先选择备用 Gemini 模型')
        url='https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent'
        headers={'Content-Type':'application/json','x-goog-api-key':key}
    elif provider in {'openai','sub2api'}:
        base,key,model,service=openai_connection(config,provider,writer=True)
    else: raise ValueError('写作服务无效')
    effort=config.get('writer_reasoning_effort') or 'default'
    if effort not in {'default','low','medium','high'}:raise ValueError('思考强度无效')
    writer_body({},provider,model,effort)
    claude = provider=='gcp' and url.endswith(':rawPredict')
    def generate(body,timeout):
        body=writer_body(body,provider,model,effort)
        if claude:
            import claude_writer
            return claude_writer.generate(url,headers,body,timeout,cloud_json)
        if provider in {'openai','sub2api'}:
            return stream(body,timeout,lambda text:None,lambda:None)
        return cloud_json(url,headers,json.dumps(body).encode(),'POST',timeout=timeout)
    def stream(body,timeout,on_text,check,on_status=None):
        body=writer_body(body,provider,model,effort)
        if provider=='openai':
            import openai_writer
            return openai_writer.generate(key,model,body,timeout,on_text,check,on_status)
        if provider=='sub2api':
            import openai_writer
            return openai_writer.generate(key,model,body,timeout,on_text,check,on_status,
                                          endpoint=base+'/responses',service=service)
        import gemini_stream
        try:return gemini_stream.generate(url,headers,body,timeout,on_text,check,on_status)
        except (urllib.error.URLError,TimeoutError,OSError) as e:
            raise gemini_stream.transport_error(e) from None
    if not claude:generate.stream=stream
    generate.provider=provider
    generate.reasoning_effort=effort
    generate.label=service if provider in {'openai','sub2api'} else 'Claude' if claude else 'Gemini'
    return provider,model,generate


def prepare_agent(server,payload):
    from agent_files import validate_extra_skills
    from writing_agent import WritingAgent
    mode=payload.get('mode','revise')
    if mode not in ('revise','discuss'):raise ValueError('无效的对话模式。')
    if 'skill' in payload and 'skills' in payload:
        raise ValueError('请只提供 skill 或 skills 中的一项。')
    skills = validate_extra_skills('writer', payload.get('skills', [payload['skill']] if 'skill' in payload else []))
    folder,state=paper_snapshot(server,payload)
    if payload.get('revision')!=state['revision']: raise ValueError('稿件版本已变化，请先从文件夹重载后再发送。')
    prompt=payload.get('prompt')
    if not isinstance(prompt,str) or not 1<=len(prompt.strip())<=20000: raise ValueError('消息应为 1–20000 字符')
    section_id=payload.get('sectionId')
    target=next((s for s in state['sections'] if s['id']==section_id),None) if section_id else None
    if section_id and target is None: raise ValueError('所选章节不存在')
    if mode=='revise' and target and not target.get('initialized'): raise ValueError('请先提取并核对当前章节原稿')
    if payload.get('selection') is not None:
        import paragraph_selection
        target=copy.deepcopy(target)
        focus=paragraph_selection.validate(target,payload['selection'])
        target['selected_passage']=focus
    overrides=payload.get('config',{})
    fields=GCP_FIELDS|OPENCODE_FIELDS|ASSISTANT_FIELDS|{'writer_reasoning_effort','gemini_key','gemini_model','writer_provider','openai_writer_model','antigravity_model'}
    if not isinstance(overrides,dict) or set(overrides)-fields or any(not isinstance(v,str) or len(v)>8192 for v in overrides.values()): raise ValueError('模型配置无效')
    with LOCK: config={**read_config(server),**{k:v.strip() for k,v in overrides.items()}}
    if config.get('writer_provider')=='opencode':
        thread=target if target is not None else state.get('general',{})
        conversation=json.dumps([state['id'],section_id,thread.get('conversationId'),thread.get('contextStart')])
        session_id='ses_'+uuid.uuid5(uuid.NAMESPACE_URL,conversation).hex
        provider,model,generate=writer_connection(config,session_id=session_id)
    else:
        provider,model,generate=writer_connection(config)
    run_id=safe_id(payload.get('runId'))
    def assistant_generate(body,timeout):
        try: return assistant_response(config,body,timeout)
        except CloudError as e: raise ValueError(str(e)) from None
    return WritingAgent,folder,state,target,prompt,generate,run_id,provider,model,assistant_generate,mode,skills


def read_state(folder):
    state=json.loads((folder/'workspace.json').read_text())
    changed=False
    if state.get('latex'):
        import latex_project
        if latex_project.refresh(folder,state):
            state['revision']+=1;state['updated']=now();write_state(folder,state,None)
        return state
    for s in state.get('sections',[]):
        path=folder/'sections'/s['filename']
        if s.get('initialized') and not path.exists(): raise ValueError('章节文件丢失：'+s['filename']+'。请先恢复该文件，避免覆盖。')
        if path.exists():
            content=path.read_text()
            if content!=s['text'] or not s.get('initialized'):
                s.update(text=content,initialized=True,pending=None)
                s['versions'].append(dict(id=str(uuid.uuid4()),at=now(),reason='外部编辑器修改',text=content))
                changed=True
    if changed:
        state['revision']+=1
        write_state(folder,state,None)
    return state

def validate(state):
    safe_id(state.get('id'))
    if not isinstance(state.get('sections'),list) or len(state['sections'])>300: raise ValueError('章节数据无效')
    filenames=set();ids=set()
    for s in state['sections']:
        safe_id(s['id'])
        if s['id'] in ids: raise ValueError('章节 ID 重复')
        ids.add(s['id'])
        name=s.get('filename','')
        if not re.fullmatch(r'[\w-]{1,100}\.(?:md|tex)',name) or name in filenames: raise ValueError('章节文件名无效或重复')
        filenames.add(name)
        if not isinstance(s.get('text'),str) or not isinstance(s.get('versions'),list) or not isinstance(s.get('chat'),list): raise ValueError('章节内容无效')
        for v in s['versions']:
            safe_id(v['id'])
            if not isinstance(v.get('text'),str): raise ValueError('版本内容无效')
    # Explicit allowlist: configuration/credentials never enter persisted data.
    allowed={'format','id','name','revision','created','updated','sections','general','selected','pdfName','latex'}
    if set(state)-allowed: raise ValueError('Project包含不支持的字段')

def write_state(folder,state,pdf_bytes):
    folder.mkdir(parents=True,exist_ok=True)
    import agent_files
    agent_files.ensure_memory(folder)
    if pdf_bytes is not None: atomic(folder/'original.pdf',pdf_bytes)
    for s in state['sections']:
        if s.get('initialized'): atomic(folder/'sections'/s['filename'],s['text'])
        for version in s['versions']:
            path=folder/'versions'/s['id']/(version['id']+('.tex' if state.get('latex') else '.md'))
            if not path.exists(): atomic(path,version['text'])
        atomic(folder/'conversations'/(s['id']+'.json'),json.dumps(s['chat'],ensure_ascii=False,indent=2))
    atomic(folder/'conversations'/'whole-paper.json',json.dumps(state.get('general',{}),ensure_ascii=False,indent=2))
    atomic(folder/'workspace.json',json.dumps(state,ensure_ascii=False,indent=2))

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def response(self,status,data):
        body=json.dumps(localization.response_metadata(data) if self.headers.get('X-Draft-Language')=='en' else data,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
    def allowed(self):
        host=self.headers.get('Host','')
        if host not in {f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'}: return False
        origin=self.headers.get('Origin')
        return not origin or origin in {f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'}
    def do_GET(self):
        if not self.allowed(): return self.response(403,{'error':'不允许跨来源访问Project'})
        path=urlparse(self.path)
        try:
            if path.path.startswith('/api/preferences'):
                if self.headers.get('X-Draft-Preferences')!='1':return self.response(403,{'error':'请从写作偏好页面访问'})
                import preferences,agent_files,style_memory
                params={k:v[0] for k,v in parse_qs(path.query).items()}
                store=preference_store(self.server)
                if path.path=='/api/preferences/job':return self.response(200,preferences.job(store,safe_id(params.get('runId'))))
                if path.path!='/api/preferences':return self.response(404,{'error':'偏好接口不存在'})
                ctx,state,target=preference_context(self.server,params)
                result=store.dashboard(**ctx,revision=params.get('version'),history_offset=int(params.get('historyOffset','0')))
                result['context']=ctx
                result['sections']=[{'id':x['id'],'title':x['title']} for x in state.get('sections',[])]
                result['legacy']=[]
                if ctx['workspace']:
                    legacy=agent_files.read_file('memory/preferences.md',self.server.root/ctx['workspace'])
                    result['legacy'].append({'title':'旧版论文偏好（仍生效，尚未纳入 Git）','text':legacy['text'],'path':legacy['path']})
                library_root=getattr(self.server,'library_root',BASE/'style-library')
                result['authorMemories']=[style_memory.read(library_root,a,ctx['section_type']) for a in style_memory.AUTHORS] if ctx['section_type'] else []
                return self.response(200,result)
            if path.path=='/api/settings':
                if self.headers.get('X-Draft-Settings')!='1': return self.response(403,{'error':'请通过本地设置页面访问'})
                with LOCK: config=read_config(self.server)
                return self.response(200,{'settings':config,'supportedFields':sorted(CONFIG_FIELDS)})
            if path.path=='/api/opencode/models':
                if self.headers.get('X-Draft-Settings')!='1':
                    return self.response(403,{'error':'请通过本地设置页面访问'})
                plan=parse_qs(path.query).get('plan',['console'])[0]
                try:
                    return self.response(200,{'models':opencode_models(plan)})
                except CloudError as e:
                    return self.response(502,{'error':str(e)})
                except ValueError as e:
                    return self.response(400,{'error':str(e)})
            if path.path.startswith('/api/agent-files'):
                if self.headers.get('X-Draft-Instructions')!='1':return self.response(403,{'error':'请通过 Agent 管理页面访问'})
                import agent_files
                query=parse_qs(path.query);wid=query.get('workspaceId',[''])[0];folder=None
                with LOCK:
                    if wid:
                        folder=self.server.root/safe_id(wid)
                        if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在或已移入回收站')
                    base=getattr(self.server,'instruction_base',BASE)
                    if path.path=='/api/agent-files':
                        items=[]
                        for key,info in agent_files.CATALOG.items():
                            if info['scope']=='project' and folder is None:continue
                            data=agent_files.read_file(key,folder,base)
                            items.append({k:v for k,v in data.items() if k!='text'})
                        return self.response(200,{'items':items,'projectId':wid or None})
                    if path.path=='/api/agent-files/file':return self.response(200,agent_files.read_file(query.get('key',[''])[0],folder,base))
                    if path.path=='/api/agent-files/context':return self.response(200,agent_files.bundle('maintainer',folder,query.get('task',[''])[0],base))
                    if path.path=='/api/agent-files/memory':
                        if folder is None:raise ValueError('请先选择 Project')
                        return self.response(200,{'memory':agent_files.memory_snapshot(folder)})
                    return self.response(404,{'error':'未知 Agent 文件接口'})
            if path.path.startswith('/api/style-library'):
                if self.headers.get('X-Draft-Library')!='1':return self.response(403,{'error':'请从论文库访问'})
                import style_library as library
                query=parse_qs(path.query);root=getattr(self.server,'library_root',BASE/'style-library')
                if path.path=='/api/style-library':return self.response(200,{'items':library.catalog(root),'roles':library.ROLES,'root':str(root)})
                if path.path=='/api/style-library/collections':
                    import style_memory as memory
                    result=library.collections(root)
                    for paper in result['items']:
                        paper['author']=memory.author_of(paper)
                    return self.response(200,result)
                if path.path=='/api/style-library/strategy':
                    import style_memory as memory
                    folder=self.server.root/safe_id(query.get('workspaceId',[''])[0])
                    if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在')
                    state=read_state(folder);target=next((s for s in state['sections'] if s['id']==query.get('sectionId',[''])[0]),None)
                    config=memory.settings(folder)
                    section=config.get('section_types',{}).get(target['id'],memory.section_key(target['title'])) if target else None
                    selection=memory.section_selection(folder,target['id']) if target else None
                    if selection is None:
                        selection={'collection':library.DEFAULT_COLLECTION,'paper_ids':library.selected(folder)['paper_ids'],'goal':config['goal']}
                    dashboard=memory.dashboard(root,folder,target['title'] if target else '',target)
                    return self.response(200,{'settings':config,'sections':memory.SECTIONS,'dashboard':dashboard,
                                              'section':section,'selection':selection})
                if path.path=='/api/style-library/memory':
                    import style_memory as memory
                    col=query.get('collection',[''])[0]
                    sec=query.get('section',[''])[0]
                    return self.response(200,memory.read_collection(root,col,sec) if col else memory.read(root,query.get('author',[''])[0],sec))
                if path.path=='/api/style-library/analysis':
                    p=library.read(root,query.get('id',[''])[0])
                    return self.response(200,{'paper':library.summary(p),'overviews':[a['overview'] for a in p['analyses']]})
                if path.path=='/api/style-library/pdf':
                    raw=(library.paper_path(root,query.get('id',[''])[0])/'original.pdf').read_bytes()
                    self.send_response(200);self.send_header('Content-Type','application/pdf');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
                if path.path=='/api/style-library/selection':
                    folder=self.server.root/safe_id(query.get('workspaceId',[''])[0])
                    if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在')
                    return self.response(200,library.selected(folder))
                return self.response(404,{'error':'未知论文库接口'})
            if path.path=='/api/bib/overview':
                if self.headers.get('X-Draft-Agent')!='1': return self.response(403,{'error':'请通过Project访问引用助手'})
                query=parse_qs(path.query)
                folder=self.server.root/safe_id(query.get('workspaceId',[''])[0])
                if folder.is_symlink() or not (folder/'workspace.json').is_file(): raise ValueError('Project 不存在')
                with LOCK: state=read_state(folder)
                import bib_assistant
                return self.response(200,bib_assistant.overview(folder,state,query.get('sectionId',[''])[0]))
            if path.path=='/api/health': return self.response(200,{'app':'paper-local','root':str(self.server.root),'writingMode':'langgraph-on-demand'})
            if path.path in {'/api/workspaces','/api/projects'}:
                import projects
                trashed=parse_qs(path.query).get('trash',['0'])[0]=='1' and path.path=='/api/projects'
                with LOCK:items=projects.catalog(self.server.root,trashed)
                return self.response(200,{'root':str(self.server.root),'items':items})
            if path.path.startswith('/api/workspaces/'):
                wid=safe_id(path.path.split('/')[-1]);folder=self.server.root/wid
                with LOCK:
                    state=read_state(folder)
                    raw=(folder/'original.pdf').read_bytes() if (folder/'original.pdf').exists() else None
                return self.response(200,{'state':state,'pdfData':base64.b64encode(raw).decode() if raw else None,'folder':str(folder)})
            if path.path.startswith('/api/latex/'):
                import latex_project as latex
                query=parse_qs(path.query);wid=safe_id(query.get('workspaceId',[''])[0]);folder=self.server.root/wid
                with LOCK:state=read_state(folder)
                if not state.get('latex'):raise ValueError('当前不是 LaTeX 项目')
                if path.path=='/api/latex/info':return self.response(200,{'latex':state['latex'],'revision':state['revision'],'compilerAvailable':bool(latex.compiler(state['latex'].get('compiler','tectonic'))),**latex.build_status(folder,state)})
                if path.path=='/api/latex/selection-highlight':
                    import paragraph_selection
                    with LOCK:
                        result=paragraph_selection.highlight(folder,state,query.get('v',[''])[0],query.get('sectionId',[''])[0],int(query.get('start',['-1'])[0]),int(query.get('end',['-1'])[0]),query.get('version',[''])[0])
                    return self.response(200,result)
                if path.path=='/api/latex/selection':
                    import paragraph_selection
                    with LOCK:
                        result=paragraph_selection.resolve(folder,state,query.get('v',[''])[0],json.loads(query.get('points',['null'])[0]))
                    return self.response(200,result)
                if path.path=='/api/latex/inverse-search':
                    with LOCK:
                        result=latex.inverse_search(folder,state,query.get('v',[''])[0],int(query.get('page',['0'])[0]),float(query.get('x',['nan'])[0]),float(query.get('y',['nan'])[0]),for_navigation=True)
                    return self.response(200,result)
                if path.path=='/api/latex/asset':
                    name=query.get('path',[''])[0];archived=query.get('archived')==['1']
                    raw=latex.asset_data(folder,state,name,archived)
                    suffix=Path(name).suffix.lower()
                    info=query.get('info')==['1']
                    detail={'size':len(raw)}
                    mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml'}.get(suffix)
                    download=archived or query.get('download')==['1']
                    if suffix=='.pdf' and not download:
                        import pymupdf
                        try:
                            with pymupdf.open(stream=raw,filetype='pdf') as doc:
                                if doc.needs_pass or not len(doc):raise ValueError('无法预览此文件')
                                if info:detail['pages']=len(doc)
                                else:
                                    page=int(query.get('page',['1'])[0])
                                    if not 1<=page<=len(doc):raise ValueError('PDF 页码无效')
                                    view=doc[page-1];scale=min(2,1600/max(view.rect.width,view.rect.height,1))
                                    raw=view.get_pixmap(matrix=pymupdf.Matrix(scale,scale),alpha=False).tobytes('png');mime='image/png'
                        except RuntimeError as error:raise ValueError('无法预览此文件') from error
                    if info:return self.response(200,detail)
                    self.send_response(200)
                    if download or not mime:self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+quote(Path(name).name,safe=''))
                    self.send_header('Content-Type','application/octet-stream' if download or not mime else mime)
                    self.send_header('Content-Security-Policy',"sandbox; default-src 'none'; style-src 'unsafe-inline'")
                    self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cache-Control','no-store')
                    self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
                if path.path=='/api/latex/file':
                    name=query.get('path',[''])[0];file=latex.source_path(folder,name)
                    if file.suffix.lower() not in latex.TEXT_EXT or file.stat().st_size>2*1024*1024:raise ValueError('该文件不可在文本编辑器中打开')
                    raw=file.read_bytes();return self.response(200,{'path':name,'text':raw.decode('utf-8'),'sha256':latex.digest(raw),'revision':state['revision']})
                if path.path in {'/api/latex/pdf-info','/api/latex/pdf-page','/api/latex/pdf-text'}:
                    import pymupdf
                    version=query.get('v',[''])[0]
                    compiled=latex.build_status(folder,state)['compiled']
                    if version and (not compiled or version not in {compiled['runId'],compiled.get('at')}):
                        raise ValueError('PDF 已更新，请等待预览刷新后重试')
                    with pymupdf.open(folder/'.latex/compiled.pdf') as doc:
                        if path.path=='/api/latex/pdf-info':return self.response(200,{'pages':len(doc),'sizes':[[page.rect.width,page.rect.height] for page in doc]})
                        page=int(query.get('page',['1'])[0])
                        if not 1<=page<=len(doc):raise ValueError('PDF 页码无效')
                        if path.path=='/api/latex/pdf-text':
                            from pdf_text import page_text
                            return self.response(200,page_text(doc[page-1]))
                        view=doc[page-1];scale=min(2,1600/max(view.rect.width,view.rect.height))
                        raw=view.get_pixmap(matrix=pymupdf.Matrix(scale,scale),alpha=False).tobytes('png');mime='image/png'
                elif path.path=='/api/latex/pdf':raw=(folder/'.latex/compiled.pdf').read_bytes();mime='application/pdf'
                elif path.path=='/api/latex/export':raw=latex.export_zip(folder);mime='application/zip'
                else:return self.response(404,{'error':'未知 LaTeX 操作'})
                self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
                if mime=='application/zip':self.send_header('Content-Disposition','attachment; filename=latex-project.zip')
                self.end_headers();self.wfile.write(raw);return
            if path.path.startswith('/api/'): return self.response(404,{'error':'不存在的接口'})
            english=path.path=='/en' or path.path.startswith('/en/')
            if path.path=='/en':
                self.send_response(302);self.send_header('Location','/en/');self.end_headers();return
            name=(path.path[4:] if english else path.path.lstrip('/')) or 'index.html'
            if name not in {'preferences.js','preferences.css','overleaf.js','overleaf.css','project-browser.js','project-browser.css','latex-highlight.js','source-shortcuts.js','split-workspace.js','split-workspace.css','language.js','index.html','style.css','app.js','workspace.js','workspace-core.js','workspace.css','settings.js','providers.js','markdown.js','markdown.css','latex.js','latex.css','projects.js','projects.css','agent-files.js','agent-files.css','style-library.js','style-library.css','writing-strategy.js','writing-strategy.css','consistency.js','consistency.css','tighten.js','tighten.css','bib-assistant.js','bib-assistant.css','latex-preview.js','latex-preview.css','claude-theme.css'} and not re.fullmatch(r'vendor/(?:marked\.umd\.js|purify\.min\.js|katex\.min\.(?:js|css)|fonts/[A-Za-z0-9_-]+\.(?:woff2?|ttf))',name): return self.response(404,{'error':'Not found'})
            raw=(BASE/'ui'/name).read_bytes()
            if english and not name.startswith('vendor/') and name.endswith(('.html','.js')):raw=localization.english_resource(name,raw.decode()).encode()
            self.send_response(200);self.send_header('Content-Type',{'.js':'text/javascript','.css':'text/css'}.get(Path(name).suffix) or mimetypes.guess_type(name)[0] or 'application/octet-stream');self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(raw)
        except FileNotFoundError: self.response(404,{'error':'未找到Project文件'})
        except (ValueError,KeyError,OSError) as e: self.response(400,{'error':str(e)})
    def do_POST(self):
        if not self.allowed(): return self.response(403,{'error':'不允许跨来源写入Project'})
        route=urlparse(self.path).path
        if route.startswith('/api/overleaf/'):
            if self.headers.get('X-Draft-Overleaf')!='1':return self.response(403,{'error':'Open Overleaf sync from the workspace.'})
            if not OVERLEAF_LOCK.acquire(blocking=False):return self.response(409,{'error':'An Overleaf operation is already running.'})
            try:
                import overleaf_sync
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=256*1024:raise ValueError('Invalid sync request size.')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict):raise ValueError('Invalid sync request.')
                action=route.removeprefix('/api/overleaf/')
                folder,state=paper_snapshot(self.server,payload)
                if not state.get('latex'):raise ValueError('Import a LaTeX project before connecting Overleaf.')
                sync=overleaf_sync.Sync(getattr(self.server,'config_dir',BASE/'.local'),state['id'])
                if action=='status':result=sync.status()
                elif action=='connect':result=sync.connect(payload.get('url'),payload.get('token'))
                elif action=='disconnect':result=sync.disconnect()
                elif action=='preview':result=sync.preview(folder,state,payload.get('direction'))
                elif action=='apply':
                    with LOCK,RUNS_LOCK:
                        if RUNS or LATEX_BUILD_LOCK.locked():return self.response(409,{'error':'Finish writing or compiling before syncing.'})
                        state=read_state(folder)
                        result=sync.apply(folder,state,payload.get('previewId'),payload.get('resolutions',{}),lambda updated:write_state(folder,updated,None))
                else:raise ValueError('Unknown Overleaf operation.')
                return self.response(200,result)
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
            finally:OVERLEAF_LOCK.release()
        if route=='/api/preferences':
            if self.headers.get('X-Draft-Preferences')!='1':return self.response(403,{'error':'请从写作偏好页面操作'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=20000:raise ValueError('偏好请求过大')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict):raise ValueError('偏好请求格式无效')
                ctx,_,_=preference_context(self.server,payload)
                result=preference_store(self.server).mutate(payload,ctx,getattr(self.server,'library_root',BASE/'style-library'))
                return self.response(200,{'version':result})
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
        if route=='/api/agent-files/save':
            if self.headers.get('X-Draft-Instructions')!='1':return self.response(403,{'error':'请通过 Agent 管理页面保存'})
            try:
                import agent_files
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=128*1024:raise ValueError('Agent 文件请求过大')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict):raise ValueError('Agent 文件请求无效')
                with LOCK:
                    folder=None
                    if payload.get('workspaceId'):
                        folder=self.server.root/safe_id(payload['workspaceId'])
                        if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在或已移入回收站')
                    result=agent_files.save_file(payload.get('key'),payload.get('text'),payload.get('sha256'),folder,getattr(self.server,'instruction_base',BASE))
                return self.response(200,result)
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
        if route.startswith('/api/style-library/'):
            if self.headers.get('X-Draft-Library')!='1':return self.response(403,{'error':'请从论文库操作'})
            try:
                import style_library as library
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=35*1024*1024:raise ValueError('论文库请求过大')
                payload=json.loads(self.rfile.read(size));root=getattr(self.server,'library_root',BASE/'style-library')
                if not isinstance(payload,dict):raise ValueError('论文库请求格式无效')
                if route in {'/api/style-library/recommend','/api/style-library/adopt-strategy','/api/style-library/strategy-settings','/api/style-library/section-type','/api/style-library/save-memory','/api/style-library/build-memory','/api/style-library/section-selection'}:
                    import style_memory as memory,agent_files
                    folder=None;state=None;target=None
                    if route not in {'/api/style-library/save-memory','/api/style-library/build-memory'}:
                        folder=self.server.root/safe_id(payload.get('workspaceId'))
                        with LOCK:
                            if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在')
                            state=read_state(folder)
                        target=next((s for s in state['sections'] if s['id']==payload.get('sectionId')),None)
                    if route=='/api/style-library/section-type':
                        with LOCK:result=memory.set_section_type(folder,read_state(folder),payload.get('sectionId'),payload.get('section'))
                        return self.response(200,result)
                    if route=='/api/style-library/section-selection':
                        with LOCK:
                            result=memory.save_section_selection(root,folder,read_state(folder),payload.get('sectionId'),
                                payload.get('collection'),payload.get('paper_ids'),payload.get('goal',''))
                        return self.response(200,result)
                    if route=='/api/style-library/strategy-settings':
                        with LOCK:result=memory.set_settings(folder,payload.get('mode'),payload.get('goal',''))
                        return self.response(200,result)
                    if route=='/api/style-library/adopt-strategy':
                        with LOCK:result=memory.adopt(folder,read_state(folder),payload.get('proposal_id'),payload.get('index'))
                        return self.response(200,result)
                    if route=='/api/style-library/save-memory':
                        col=payload.get('collection')
                        saved=memory.save_collection(root,col,payload.get('section'),payload.get('text'),payload.get('sha256')) if col else memory.save(root,payload.get('author'),payload.get('section'),payload.get('text'),payload.get('sha256'))
                        return self.response(200,saved)
                    config=read_config(self.server)
                    def strategy_generate(body):
                        return assistant_response(config,body,180)
                    skill='synthesize_style_memory' if route.endswith('build-memory') else 'recommend_writing_strategy'
                    rules=agent_files.bundle('stylist',skill=skill,base=getattr(self.server,'instruction_base',BASE))
                    if route.endswith('build-memory'):
                        col=payload.get('collection')
                        result=memory.build_collection(root,col,payload.get('section'),strategy_generate,rules['instructions']) if col else memory.build(root,payload.get('author'),payload.get('section'),strategy_generate,rules['instructions'])
                    else:
                        if target is None:raise ValueError('请先选择当前章节')
                        section=memory.settings(folder).get('section_types',{}).get(target['id'],memory.section_key(target['title']))
                        if not section or payload.get('section')!=section:
                            raise ValueError('请先保存当前章节类型')
                        paper_ids=payload.get('paper_ids')
                        if not isinstance(paper_ids,list):
                            raise ValueError('请勾选本轮的参考论文')
                        import preferences
                        rules['instructions']+=preferences.instructions(preference_store(self.server).snapshot(state['id'],target['id'],section))
                        result=memory.recommend(root,folder,state,target,section,payload.get('goal',''),'auto',strategy_generate,
                                                rules['instructions'],paper_ids=paper_ids)
                    return self.response(200,result)
                if route=='/api/style-library/upload':
                    group=payload.get('collection')
                    with library.LOCK:
                        if group is not None:
                            library.require_collection(root,group)
                        result=library.ingest(base64.b64decode(payload.get('data',''),validate=True),payload.get('name','paper.pdf'),root)
                        if group is not None and group!=library.DEFAULT_COLLECTION:
                            library.update_collection(root,'move',ident=group,ids=[result['id']])
                        else:
                            auto_grouped=library.auto_group_authors(root)
                            if auto_grouped:result['auto_grouped']=auto_grouped
                elif route=='/api/style-library/collections':
                    ident=library.update_collection(root,payload.get('action'),ident=payload.get('collection'),
                                                     name=payload.get('name'),ids=payload.get('paper_ids'))
                    return self.response(200,{'id':ident})
                elif route=='/api/style-library/delete':
                    result=library.delete_paper(root,payload.get('paper_id'))
                elif route=='/api/style-library/search':result=library.search(root,payload.get('paper_ids'),payload.get('role',''),payload.get('query',''))
                elif route=='/api/style-library/selection':
                    folder=self.server.root/safe_id(payload.get('workspaceId'))
                    with LOCK:
                        if folder.is_symlink() or not (folder/'workspace.json').is_file():raise ValueError('Project 不存在')
                        result=library.save_selection(folder,root,payload)
                elif route=='/api/style-library/analyze':
                    import agent_files
                    config=read_config(self.server)
                    rules=agent_files.bundle('stylist',skill='analyze_style',base=getattr(self.server,'instruction_base',BASE))
                    def analyze(body):
                        return assistant_response(config,body,180)
                    result=library.analyze_next(root,payload.get('paper_id'),analyze,rules['instructions'])
                else:raise ValueError('未知论文库操作')
                return self.response(200,result)
            except CloudError as e:
                task={'recommend':'生成写作方案','build-memory':'归纳作者规则','analyze':'分析论文风格'}.get(route.rsplit('/',1)[-1],'写作请求')
                return self.response(502,{'error':task+'失败。'+str(e)})
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
        if route.startswith('/api/projects/'):
            if self.headers.get('X-Draft-Project')!='1':return self.response(403,{'error':'请通过 Project 管理页面操作'})
            try:
                import projects
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=8192:raise ValueError('Project 请求大小无效')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict):raise ValueError('Project 请求格式无效')
                action=route.removeprefix('/api/projects/')
                if action=='reveal-pdf':
                    with LOCK:
                        result=projects.reveal_pdf(self.server.root,payload.get('id'))
                    return self.response(200,result)
                if action not in {'rename','trash','restore'}:raise ValueError('未知 Project 操作')
                with LOCK,RUNS_LOCK:
                    if RUNS or LATEX_BUILD_LOCK.locked():return self.response(409,{'error':'正在写作或编译，请完成后再管理 Project'})
                    result=projects.change(self.server.root,action,payload)
                return self.response(200,result)
            except FileNotFoundError:return self.response(404,{'error':'Project 已移动或不存在，请刷新列表'})
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
        if route.startswith('/api/latex/'):
            if self.headers.get('X-Draft-LaTeX')!='1':return self.response(403,{'error':'请通过Project操作 LaTeX 项目'})
            try:
                import latex_project as latex
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=56*1024*1024:raise ValueError('请求过大或为空')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict):raise ValueError('LaTeX 请求格式无效。')
                if route in ('/api/latex/import','/api/latex/import-folder'):
                    raw=latex.folder_archive(payload.get('entries')) if route.endswith('import-folder') else base64.b64decode(payload.get('zipData',''),validate=True)
                    with LOCK:
                        folder,state=latex.import_project(self.server.root,raw,payload.get('name','project.zip'),strip_root=not route.endswith('import-folder'));validate(state);write_state(folder,state,None)
                    return self.response(200,{'state':state,'folder':str(folder),'pdfData':None})
                folder,state=paper_snapshot(self.server,payload)
                if not state.get('latex'):raise ValueError('当前不是 LaTeX 项目')
                if route=='/api/latex/reveal-file':
                    import projects
                    name=payload.get('path')
                    file=latex.source_path(folder,name)
                    if name not in state['latex']['hashes'] or not file.is_file():raise ValueError('项目文件路径无效')
                    return self.response(200,projects.reveal_file(file))
                # A file save is guarded by its own SHA below, not unrelated project changes.
                if route!='/api/latex/file' and payload.get('revision')!=state['revision']:raise ValueError('源文件或Project已变化，请先重新载入')
                if route=='/api/latex/compile':
                    if not LATEX_BUILD_LOCK.acquire(blocking=False):return self.response(409,{'error':'已有项目正在编译，请稍后重试'})
                    try:
                        with LOCK:
                            state=read_state(folder)
                            source_data=latex.files(folder)
                        result=latex.compile_project(folder,copy.deepcopy(state),source_data=source_data)
                    finally:LATEX_BUILD_LOCK.release()
                    return self.response(200,result)
                if route=='/api/latex/diagnose-fix':
                    import latex_fixer
                    force_ai=payload.get('forceAi', False)
                    if type(force_ai) is not bool:raise ValueError('AI 诊断选项无效。')
                    config=read_config(self.server)
                    try:
                        openai_connection(config, config.get('openai_route') or 'openai')
                    except ValueError:
                        gen=None
                    else:
                        gen=lambda body: assistant_response(config,body,120)
                    result=latex_fixer.diagnose_compile_error(folder,copy.deepcopy(state),generate=gen,force_ai=force_ai)
                    if self.headers.get('X-Draft-Language')=='en':
                        result['diagnosis']=localization.system_text(result['diagnosis'])
                        for error in result['errors']:
                            error['message']=localization.system_text(error['message'])
                        for patch in result['patches']:
                            patch['reason']=localization.system_text(patch['reason'])
                    return self.response(200,result)
                with LOCK:
                    state=read_state(folder)
                    if route!='/api/latex/file' and payload.get('revision')!=state['revision']:raise ValueError('稿件版本已变化，请重新载入')
                    saved_file={}
                    if route=='/api/latex/file':
                        saved_file['sha256']=latex.edit_file(folder,state,payload.get('path'),payload.get('text'),payload.get('sha256'))
                    elif route=='/api/latex/compiler':
                        name=payload.get('compiler')
                        if name not in ('tectonic',latex.PDFLATEX_2026):raise ValueError('未知 LaTeX 编译器')
                        meta=state['latex']
                        meta['compiler']=name;meta['sourceHash']=latex.build_hash(meta['hashes'],meta)
                    elif route=='/api/latex/main':
                        name=payload.get('main')
                        if name not in state['latex']['mains']:raise ValueError('请选择项目内的主文档')
                        state['latex']['main']=name;latex.refresh(folder,state,True)
                    elif route=='/api/latex/rename':
                        saved_file['path']=latex.rename_file(folder,state,payload.get('path'),payload.get('newPath'))
                    elif route=='/api/latex/upload-files':
                        saved_file['paths']=latex.upload_files(folder,state,payload.get('entries'))
                    elif route=='/api/latex/delete-file':
                        saved_file['path']=latex.delete_file(folder,state,payload.get('path'))
                    elif route=='/api/latex/apply-fix':
                        import latex_fixer
                        if 'sourceHash' in payload and payload['sourceHash']!=state['latex']['sourceHash']:
                            raise latex.SourceFileChanged('源码已修改，请重新编译后诊断。')
                        def save_fixed_state(updated):
                            updated['revision']+=1
                            updated['updated']=now()
                            write_state(folder,updated,None)
                        saved_file.update(latex_fixer.apply_fixes(folder,state,payload.get('patches'),save_state=save_fixed_state))
                        return self.response(200,{'state':state,'folder':str(folder),'pdfData':None,**saved_file})
                    else:return self.response(404,{'error':'未知 LaTeX 操作'})
                    state['revision']+=1;state['updated']=now();write_state(folder,state,None)
                return self.response(200,{'state':state,'folder':str(folder),'pdfData':None,**saved_file})
            except latex.SourceFileChanged as e:
                return self.response(409,{'error':str(e),'code':'source_changed'})
            except CloudError as e:
                return self.response(502,{'error':str(e)})
            except (ValueError,KeyError,TypeError,OSError) as e:return self.response(400,{'error':str(e)})
            return
        if route in {'/api/consistency/check','/api/consistency/deep-review'}:
            if self.headers.get('X-Draft-Agent')!='1': return self.response(403,{'error':'请通过Project访问一致性体检'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=64*1024: raise ValueError('体检请求大小无效')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict): raise ValueError('体检请求格式无效')
                folder=self.server.root/safe_id(payload.get('workspaceId'))
                if folder.is_symlink() or not (folder/'workspace.json').is_file(): raise ValueError('Project 不存在')
                with LOCK: state=read_state(folder)
                import consistency_check
                if route=='/api/consistency/check':
                    return self.response(200,consistency_check.check_project(folder,state))
                config=read_config(self.server)
                def review_generate(body):
                    return assistant_response(config,body,180)
                return self.response(200,consistency_check.deep_review(folder,state,review_generate))
            except (ValueError,KeyError,TypeError,OSError) as e: return self.response(400,{'error':str(e)})
            except Exception as e: return self.response(502,{'error':str(e) or '资料助理深度复核失败'})
        if route in {'/api/bib/search','/api/bib/extract','/api/bib/append','/api/bib/validate','/api/bib/section-papers','/api/bib/delete-paper'}:
            if self.headers.get('X-Draft-Agent')!='1': return self.response(403,{'error':'请通过Project访问引用助手'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=35*1024*1024: raise ValueError('引用助手请求大小无效')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict): raise ValueError('引用助手请求格式无效')
                folder=self.server.root/safe_id(payload.get('workspaceId'))
                if folder.is_symlink() or not (folder/'workspace.json').is_file(): raise ValueError('Project 不存在')
                with LOCK: state=read_state(folder)
                import bib_assistant
                if route=='/api/bib/search':
                    return self.response(200,bib_assistant.search_project_bib(folder,state,payload.get('query',''),payload.get('limit',20)))
                if route=='/api/bib/validate':
                    return self.response(200,bib_assistant.validate_citations(folder,state,payload.get('text','')))
                if route=='/api/bib/section-papers':
                    return self.response(200,bib_assistant.set_section_cited_papers(folder,payload.get('sectionId',''),payload.get('paper_ids',[])))
                if route=='/api/bib/delete-paper':
                    return self.response(200,bib_assistant.delete_cited_paper(folder,payload.get('paper_id','')))
                if route=='/api/bib/extract':
                    pdf_bytes=base64.b64decode(payload['pdfData'],validate=True) if payload.get('pdfData') else None
                    config=read_config(self.server)
                    has_assistant=bool(config.get('openai_key') or config.get('sub2api_key'))
                    gen=(lambda body: assistant_response(config,body,120)) if has_assistant else None
                    return self.response(200,bib_assistant.resolve_bibtex(folder,state,query=payload.get('query',''),pdf_bytes=pdf_bytes,pdf_name=payload.get('pdfName',''),assistant_generate=gen))
                if route=='/api/bib/append':
                    pdf_bytes=base64.b64decode(payload['pdfData'],validate=True) if payload.get('pdfData') else None
                    return self.response(200,bib_assistant.append_bibtex(folder,state,payload.get('bib_file','refs.bib'),payload.get('bibtex',''),allow_duplicate_key=bool(payload.get('allow_duplicate_key')),pdf_bytes=pdf_bytes,pdf_name=payload.get('pdfName',''),save_cited=bool(payload.get('save_cited')),abstract=str(payload.get('abstract','')),pdf_url=str(payload.get('pdf_url',''))))
            except (ValueError,KeyError,TypeError,OSError) as e: return self.response(400,{'error':str(e)})
            except Exception as e: return self.response(502,{'error':str(e) or '引用助手请求失败'})
        if route in {'/api/agent/run','/api/agent/cancel','/api/paper/context'}:
            if self.headers.get('X-Draft-Agent')!='1': return self.response(403,{'error':'请通过Project访问 Agent'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=128*1024: raise ValueError('Agent 请求大小无效')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict): raise ValueError('请求格式无效')
                if route=='/api/agent/cancel':
                    run_id=safe_id(payload.get('runId'))
                    with RUNS_LOCK:
                        event=RUNS.get(run_id)
                        if event:event.set()
                    return self.response(200,{'cancelled':bool(event)})
                if route=='/api/paper/context':
                    from paper_tools import PaperTools
                    folder,state=paper_snapshot(self.server,payload);paper=PaperTools(folder,state)
                    mode=payload.get('mode')
                    if mode=='outline': result=paper.outline()
                    elif mode=='pages':
                        start=payload.get('start_page');end=payload.get('end_page',start)
                        if isinstance(start,bool) or isinstance(end,bool) or not isinstance(start,int) or not isinstance(end,int) or end<start or end-start>=8: raise ValueError('章节提取每次支持1–8页，请分段提取')
                        pages=[]
                        for page in range(start,end+1):
                            # Extraction is an explicit user action, separate from the agent's read budget.
                            paper.pdf_pages=set()
                            value=paper.read_pdf_pages(page,page)
                            p=value['pages'][0]
                            full=paper.index()['pages'][page-1]
                            p.update(text=full['text'],next_offset=None)
                            pages.append(p)
                        if sum(len(p['text']) for p in pages)>60000: raise ValueError('章节文本过长，请缩小提取页码范围')
                        images=[]
                        for p in pages:
                            if p['needs_image']:
                                if len(images)>=2: raise ValueError('扫描页超过2页，请先为 PDF 添加可搜索文字后再提取')
                                images.append({'page':p['page'],**paper.image(p['page'])})
                        result={'pages':pages,'images':images}
                    else: raise ValueError('读取方式无效')
                    return self.response(200,result)
                prepared=prepare_agent(self.server,payload)
            except ImportError: return self.response(503,{'error':'Agent 依赖未就绪，请使用“Launch Caret.command”重新启动。'})
            except CloudError as e: return self.response(502,{'error':str(e)})
            except (ValueError,TypeError,KeyError,OSError) as e: return self.response(400,{'error':str(e)})
            Agent,folder,state,target,prompt,generate,run_id,provider,model,assistant_generate,mode,skills=prepared
            with LOCK,RUNS_LOCK:
                if not (folder/'workspace.json').is_file():return self.response(409,{'error':'Project 已移入回收站，请先恢复'})
                if run_id in RUNS or (folder/'.agent'/'runs'/run_id).exists(): return self.response(409,{'error':'本轮已提交，请勿重复发送。'})
                cancel=threading.Event();RUNS[run_id]=cancel
            self.send_response(200);self.send_header('Content-Type','application/x-ndjson; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Connection','close');self.end_headers();self.close_connection=True
            def emit(event):
                if self.headers.get('X-Draft-Language')=='en':event=localization.response_metadata(event)
                try:self.wfile.write((json.dumps(event,ensure_ascii=False)+'\n').encode());self.wfile.flush()
                except (BrokenPipeError,ConnectionResetError,OSError): cancel.set();raise ValueError('连接已中断，Agent 已停止。') from None
            try:
                message = '正在根据当前章节和参考资料进行讨论。' if mode=='discuss' else {
                    'antigravity':'Antigravity CLI 正在根据已提供的上下文生成修改建议。',
                    'opencode':'OpenCode API 正在读取当前章节；需要背景时向 GPT 查证。',
                }.get(provider, 'Gemini 只读取当前章节；需要背景时向 GPT 查证。')
                emit({'type':'progress','message':message})
                agent=Agent(folder,state,target,prompt,generate,run_id,emit,cancel,assistant_generate=assistant_generate,instruction_base=getattr(self.server,'instruction_base',BASE),library_root=getattr(self.server,'library_root',BASE/'style-library'),mode=mode,extra_skills=skills)
                import preferences
                store=preference_store(self.server);ctx=preferences.context(state,target)
                ctx['section_type']=agent.reference_section if agent.reference_section!='unknown' else None
                pref=store.snapshot(**ctx)
                pref['legacyProjectPreferences']=agent.project_memory.get('preferences.md','')
                agent.preference_snapshot=pref
                agent.writer_rules['instructions']+=preferences.instructions(pref)
                result=agent.run()
                try:
                    if mode=='revise' and result.get('finishReason')=='STOP' and not cancel.is_set():
                        previous=next((m.get('text','') for m in reversed((target or state.get('general',{})).get('chat',[])) if m.get('role')=='model'),'')
                        evidence=[]
                        if preferences.signal(prompt) and re.search(r'\b(?:du|wei)\b|作者|参考|论文库',prompt,re.I) and ctx['section_type']:
                            import style_memory
                            for author in style_memory.AUTHORS:
                                for e in style_memory.examples(agent.library_root,author,ctx['section_type'])[:4]:
                                    evidence.append({'paperId':e['paper_id'],'chunkId':e['source_id'].split(':',1)[1],'quote':e['text'],'author':author,'sectionType':ctx['section_type']})
                        result['preferenceLearning']=preferences.enqueue(store,ctx,prompt,result['answer'],previous,(target or {}).get('text',''),run_id,generate,agent.library_root,evidence)
                except Exception:
                    result['preferenceLearning']={'status':'failed','message':'偏好分析未启动，本轮写作结果已保留。'}
                emit({'type':'result',**result,'provider':provider,'model':model,'reasoningEffort':generate.reasoning_effort})
            except Exception as e:
                message=str(e) if isinstance(e,(ValueError,CloudError)) else 'Agent 运行未完成，请重试；当前稿未改写。'
                from gemini_stream import StreamError
                event={'type':'error','error':message}
                if isinstance(e,StreamError):
                    event['errorCode']=e.code
                    from paper_tools import private_json
                    try:private_json(folder/'.agent'/'runs'/run_id/'error.json',{'at':now(),'code':e.code,'message':message})
                    except OSError:pass
                try:emit(event)
                except ValueError:pass
            finally:
                with RUNS_LOCK: RUNS.pop(run_id,None)
            return
        if route=='/api/openai/maintain':
            if self.headers.get('X-Draft-Instructions')!='1':
                return self.response(403,{'error':'请通过本地章节编辑页面访问'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=16*1024*1024:raise ValueError('章节请求大小无效')
                payload=json.loads(self.rfile.read(size))
                overrides=payload['config'];body=payload['request']
                if (not isinstance(overrides,dict) or set(overrides)-ASSISTANT_FIELDS
                        or any(not isinstance(v,str) or len(v)>8192 for v in overrides.values())
                        or not isinstance(body,dict) or set(body)-{'instructions','input','max_output_tokens','text'}):
                    raise ValueError('章节请求无效')
                with LOCK:config={**read_config(self.server),**overrides}
                return self.response(200,assistant_response(config,body,180))
            except CloudError as e:return self.response(502,{'error':str(e)})
            except (ValueError,OSError,KeyError,TypeError) as e:return self.response(400,{'error':str(e)})
        if route in {'/api/models/test','/api/models/list'}:
            if self.headers.get('X-Draft-Settings')!='1':return self.response(403,{'error':'请通过本地设置页面测试'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=40000:raise ValueError('配置请求大小无效')
                config=json.loads(self.rfile.read(size))
                if not isinstance(config,dict) or set(config)-CONFIG_FIELDS or any(not isinstance(v,str) for v in config.values()):
                    raise ValueError('模型配置无效')
                if route=='/api/models/list':
                    return self.response(200,model_catalog(config.get('writer_provider'),config))
                return self.response(200,test_model(config))
            except CloudError as e:return self.response(502,{'error':str(e)})
            except (ValueError,OSError) as e:return self.response(400,{'error':str(e)})
        if urlparse(self.path).path in {'/api/gcp/generate','/api/gcp/test'}:
            if self.headers.get('X-Draft-GCP')!='1': return self.response(403,{'error':'请通过Project调用 GCP'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if size<=0 or size>32*1024*1024: raise ValueError('请求过大或为空')
                payload=json.loads(self.rfile.read(size))
                if not isinstance(payload,dict): raise ValueError('请求格式无效')
                result=gcp_request(self.server,payload,urlparse(self.path).path.endswith('/test'))
                return self.response(200,result)
            except CloudError as e: return self.response(502,{'error':str(e),'upstreamStatus':e.code})
            except (ValueError,TypeError,KeyError,AttributeError) as e: return self.response(400,{'error':str(e)})
            except OSError: return self.response(500,{'error':'无法读取本地配置或论文文件'})
        if urlparse(self.path).path=='/api/settings':
            if self.headers.get('X-Draft-Settings')!='1': return self.response(403,{'error':'请通过本地设置页面保存'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if size<=0 or size>40000: raise ValueError('配置请求大小无效')
                config=json.loads(self.rfile.read(size))
                with LOCK: write_config(self.server,config)
                return self.response(200,{'saved':True})
            except json.JSONDecodeError: return self.response(400,{'error':'配置文件或请求格式损坏，请检查本机配置文件；原有 Key 未被覆盖。'})
            except (ValueError,TypeError) as e: return self.response(400,{'error':str(e) if isinstance(e,ValueError) else '配置格式无效'})
            except OSError: return self.response(500,{'error':'无法写入本机配置文件，请检查文件权限和磁盘空间。'})
        if urlparse(self.path).path!='/api/save': return self.response(404,{'error':'Not found'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if size<=0 or size>60*1024*1024: raise ValueError('Project请求过大')
            payload=json.loads(self.rfile.read(size));state=payload['state'];validate(state)
            raw=base64.b64decode(payload['pdfData'],validate=True) if payload.get('pdfData') else None
            if raw and (len(raw)>12*1024*1024 or b'%PDF-' not in raw[:1024]): raise ValueError('PDF 无效或超过 12 MB')
            memory=payload.get('memory')
            if memory is not None:
                import agent_files
                agent_files.validate_memory(memory)
            folder=self.server.root/state['id']
            with LOCK:
                if memory is not None and (folder/'workspace.json').exists():raise ValueError('记忆备份仅能导入为新的 Project')
                if (self.server.root/'.trash'/state['id']).exists():return self.response(409,{'error':'Project 已移入回收站，请先恢复；当前窗口不能覆盖它。'})
                if (folder/'workspace.json').exists():
                    current=read_state(folder)
                    if state.get('revision')!=current['revision']: return self.response(409,{'error':'本地文件或另一窗口已有新修改。请先导出当前备份，再点“从文件夹重载”读取最新版本。'})
                    if current.get('latex'):
                        import latex_project
                        if raw:raise ValueError('LaTeX 项目不接受原始 PDF 覆盖')
                        latex_project.apply_sections(folder,current,state)
                    elif state.get('latex'):raise ValueError('请通过 ZIP 导入创建 LaTeX 项目')
                elif state.get('revision',0)!=0 or state.get('latex'): raise ValueError('请通过 ZIP 导入创建 LaTeX 项目；新Project版本必须从0开始')
                state['revision']=state.get('revision',0)+1;state['updated']=now();write_state(folder,state,raw)
                if memory is not None:agent_files.import_memory(folder,memory)
            self.response(200,{'revision':state['revision'],'folder':str(folder),**({'state':state} if state.get('latex') else {})})
        except (ValueError,KeyError,TypeError,OSError) as e: self.response(400,{'error':str(e)})

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8768);parser.add_argument('--root',type=Path,default=BASE/'workspaces');parser.add_argument('--no-open',action='store_true');args=parser.parse_args()
    root=args.root.expanduser().resolve();root.mkdir(parents=True,exist_ok=True)
    try:
        server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    except OSError:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{args.port}/api/health',timeout=2) as r: running=json.load(r)
            if running.get('app')=='paper-local' and running.get('root')==str(root):
                print('Project已经启动。',flush=True)
                if not args.no_open: webbrowser.open(f'http://127.0.0.1:{args.port}/')
                return
        except Exception: pass
        raise SystemExit('端口已被占用。请关闭旧服务，或用 --port 指定其他端口。')
    server.root=root
    print(f'Local URL: http://127.0.0.1:{args.port}/\nWorkspace folder: {root}',flush=True)
    if not args.no_open: webbrowser.open(f'http://127.0.0.1:{args.port}/')
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
if __name__=='__main__':
    local_python=BASE/'.venv'/'bin'/'python'
    if local_python.exists() and Path(sys.prefix).resolve()!=(BASE/'.venv').resolve():
        os.execv(str(local_python),[str(local_python),str(BASE/'server.py'),*sys.argv[1:]])
    main()

'use strict';
const gcpFields={gcp_auth:'gcp-auth',gcp_key:'gcp-key',gcp_project:'gcp-project',gcp_location:'gcp-location',gcp_model:'gcp-model'};
function gcpConfig(){return Object.fromEntries(Object.entries(gcpFields).map(([key,id])=>[key,$(id).value.trim()]));}
const opencodeFields={opencode_plan:'opencode-plan',opencode_key:'opencode-key',opencode_model:'opencode-model'};
function opencodeConfig(model){
  return {opencode_plan:$('opencode-plan').value,opencode_key:$('opencode-key').value.trim(),opencode_model:model||$('opencode-model').value.trim()};
}
const assistantFields={openai_route:'openai-route',openai_key:'openai-key',openai_model:'openai-model',sub2api_url:'sub2api-url',sub2api_key:'sub2api-key',sub2api_model:'sub2api-model'};
function assistantConfig(){
  const config=Object.fromEntries(Object.entries(assistantFields).map(([key,id])=>[key,$(id).value.trim()]));
  config.openai_route ||= 'openai';
  return config;
}
function sub2apiConfig(){
  const {sub2api_url,sub2api_key,sub2api_model}=assistantConfig();
  return {sub2api_url,sub2api_key,sub2api_model};
}
const writerLabels={gcp:'GCP',gemini:'Gemini API',openai:'OpenAI',sub2api:'Sub2API',antigravity:'Antigravity CLI',opencode:'OpenCode API'};
let selectedWriter=null;
const writerEffortMemory=new Map();
try{const saved=JSON.parse(localStorage.getItem('draft-writer-efforts')||'{}');for(const [key,value] of Object.entries(saved))if(['default','low','medium','high'].includes(value))writerEffortMemory.set(key,value);}catch{}
function supportedEfforts(provider,model){
  if(['openai','sub2api'].includes(provider)){
    if(/^gpt-(5|6)([.-]|$)/.test(model)&&!['-pro','-chat','-image'].some(x=>model.includes(x)))return ['low','medium','high'];
    if(/^o[134](-|$)/.test(model)&&!model.includes('-pro')&&!/^o1-(mini|preview)/.test(model))return ['low','medium','high'];
  }else if(['gcp','gemini'].includes(provider)){
    if(/^gemini-4-(carbon|argon)(-|$)/.test(model))return ['low','medium','high'];
    if(!model.includes('image')&&/^gemini-(3\.1-(pro|flash-lite)|3\.[5-8]-flash|3-flash)(-|$)/.test(model))return ['low','medium','high'];
  }
  return [];
}
function refreshComposerEffort(){
  const model=configuredWriters().find(x=>x.id===selectedWriter),picker=$('composer-effort');
  const levels=model?supportedEfforts(model.provider,model.model):[];
  picker.replaceChildren(new Option('默认','default'),...levels.map(level=>new Option(level,level)));
  const saved=writerEffortMemory.get(selectedWriter);
  picker.value=levels.includes(saved)?saved:'default';
  picker.disabled=busy||!levels.length||(typeof settingsLoading!=='undefined'&&settingsLoading);
  picker.title=levels.length?'选择下一条消息的思考强度':'此模型使用默认思考设置';
}
$('composer-effort').onchange=()=>{
  if(busy||!selectedWriter)return;
  writerEffortMemory.set(selectedWriter,$('composer-effort').value);
  try{localStorage.setItem('draft-writer-efforts',JSON.stringify(Object.fromEntries(writerEffortMemory)));}catch{}
};
const fableModel='claude-fable-5-2';
function configuredWriters(forTest=false){
  const entries=[],cloud=gcpConfig();
  const add=(provider,primary,extra)=>{
    for(const model of new Set([primary,...extra.split(/[,，;\n]+/)].map(x=>x.trim().replace(/^models\//,'')).filter(Boolean)))
      if(!entries.some(entry=>entry.provider===provider&&entry.model===model))entries.push({provider,model,id:provider+':'+model});
  };
  if(forTest||((cloud.gcp_auth==='adc'||cloud.gcp_key)&&(cloud.gcp_auth==='express'||cloud.gcp_project)))add('gcp',cloud.gcp_model||'gemini-4-argon',$('gcp-models').value);
  if(forTest||cloud.gcp_project)add('gcp',fableModel,'');
  if(forTest||$('key').value.trim())add('gemini',$('model').value,$('gemini-models').value);
  if(forTest||$('openai-key').value.trim())add('openai',$('openai-writer-model').value.trim()||$('openai-model').value.trim()||'gpt-4.1',$('openai-writer-models').value);
  if(forTest)add('openai',$('openai-model').value.trim()||'gpt-4.1','');
  if(forTest||$('sub2api-key').value.trim())add('sub2api',$('sub2api-writer-model').value||$('sub2api-model').value,$('sub2api-writer-models').value);
  if(forTest)add('sub2api',$('sub2api-model').value,'');
  add('antigravity',$('antigravity-model').value||'agy','');
  if(forTest||$('opencode-key').value.trim())add('opencode',$('opencode-model').value,$('opencode-models').value);
  return entries;
}
function refreshComposerModels(){
  const picker=$('composer-model'),entries=configuredWriters();
  const provider=$('writer-provider').value;
  const configured=entries.find(x=>x.provider===provider);
  const fallback=['opencode','sub2api'].includes(provider)?undefined:entries.find(x=>!['antigravity','opencode','sub2api'].includes(x.provider));
  const chosen=entries.find(x=>x.id===selectedWriter)||configured||fallback;
  selectedWriter=chosen?.id||null;
  picker.replaceChildren(...(chosen?[]:[new Option('选择模型','')]),...entries.map(x=>new Option(x.model==='agy'&&x.provider==='antigravity'?writerLabels[x.provider]:x.model+' · '+writerLabels[x.provider],x.id)),new Option('配置模型…','settings'));
  picker.value=chosen?.id||'';
  refreshComposerEffort();
  picker.disabled=busy||(typeof settingsLoading!=='undefined'&&settingsLoading);
}
$('composer-model').onchange=()=>{
  if(busy)return;
  const choice=$('composer-model').value;if(!choice)return;
  if(choice==='settings'){$('dialog').showModal();refreshComposerModels();return;}
  selectedWriter=choice;refreshComposerEffort();
  status('下一条消息将使用：'+(choice==='antigravity:agy'?'Antigravity CLI':choice.slice(choice.indexOf(':')+1)));
};
function updateProviderUI(){
  refreshComposerModels();
  const testPicker=$('test-model-picker'),previous=testPicker.value;
  const models=configuredWriters(true);
  testPicker.replaceChildren(...models.map(x=>new Option(x.model==='agy'&&x.provider==='antigravity'?writerLabels[x.provider]:(x.provider==='gcp'?'Vertex AI':writerLabels[x.provider])+' · '+x.model,x.id)));
  if(models.some(x=>x.id===previous))testPicker.value=previous;
  const provider=$('writer-provider').value,cloud=provider==='gcp',mode=$('gcp-auth').value;
  $('gcp-settings').hidden=!cloud;$('gemini-settings').hidden=provider!=='gemini';$('openai-writer-settings').hidden=provider!=='openai';
  $('antigravity-settings').hidden=provider!=='antigravity';
  $('opencode-settings').hidden=provider!=='opencode';
  $('sub2api-writer-settings').hidden=provider!=='sub2api';
  $('gcp-key-row').hidden=mode==='adc';$('gcp-project-row').hidden=false;$('gcp-location-row').hidden=mode==='express';$('gcp-adc-help').hidden=mode!=='adc';
  const modelsByProvider={opencode:$('opencode-model').value.trim(),openai:$('openai-writer-model').value.trim()||$('openai-model').value.trim()||'gpt-4.1',sub2api:$('sub2api-writer-model').value.trim()||$('sub2api-model').value.trim(),antigravity:$('antigravity-model').value.trim(),gcp:$('gcp-model').value||'gemini-4-argon',gemini:$('model').value.replace('models/','')};
  $('writer-status').textContent=provider==='antigravity'&&!modelsByProvider[provider]?writerLabels[provider]:writerLabels[provider]+' · '+(modelsByProvider[provider]||'请选择模型');
}
function writerConfig(){
  if(typeof settingsLoading!=='undefined'&&(settingsLoading||!settingsLoaded))throw new Error('正在恢复 API 配置，请稍等。');
  const choice=configuredWriters().find(x=>x.id===selectedWriter);
  const provider=choice?.provider||$('writer-provider').value||'gcp';
  if(provider==='antigravity')return {provider,model:choice?.model||$('antigravity-model').value.trim()||'agy'};
  if(provider==='sub2api'){
    const config=sub2apiConfig();
    const model=choice?.model||$('sub2api-writer-model').value.trim()||config.sub2api_model;
    if(!config.sub2api_key||!model)throw new Error('请填写 Sub2API 的 Key 和模型。');
    return {provider,model,config:{...config,sub2api_writer_model:model}};
  }
  if(provider==='opencode'){
    const config=opencodeConfig(choice?.model);
    if(!config.opencode_key)throw new Error('请在 API 设置中填写 OpenCode API Key。');
    if(!config.opencode_model)throw new Error('请选择或输入有效的 OpenCode 模型 ID。');
    return {provider,model:config.opencode_model,config};
  }
  if(provider==='openai'){
    const key=$('openai-key').value.trim(),model=choice?.model||$('openai-writer-model').value.trim()||$('openai-model').value.trim()||'gpt-4.1';
    if(!key)throw new Error('请在 API 设置中填写 OpenAI API Key。');
    return {provider,key,model};
  }
  if(provider==='gemini'){
    const key=$('key').value.trim(),model=choice?.model||$('model').value;
    if(!key||!model)throw new Error('请在备用选项中填写 Gemini Key 并选择模型。');
    return {provider,key,model};
  }
  const config=gcpConfig();if(choice)config.gcp_model=choice.model;
  if(config.gcp_model===fableModel){
    if(!config.gcp_project)throw new Error('请填写 Google Cloud 项目 ID。');
    return {provider:'gcp',model:fableModel,config:{gcp_model:fableModel,gcp_project:config.gcp_project,gcp_auth:'adc',gcp_location:'global'}};
  }
  if(config.gcp_auth!=='adc'&&!config.gcp_key)throw new Error('请先在 API 设置中填写 GCP Key，也可以切换为 Gemini API 备用。');
  if(config.gcp_auth!=='express'&&!config.gcp_project)throw new Error('请填写 GCP 项目 ID。');
  return {provider:'gcp',model:config.gcp_model||'gemini-4-argon',config};
}
const agentActivityByThread=new Map();
function agentActivityKey(){return (project?.id||'')+':'+(selected()?.id||'general')+':'+(active()?.conversationId||'legacy');}
function parkAgentActivity(){
  $('agent-parking').append($('agent-activity'),$('agent-output'));
}
function mountAgentTurn(lines){
  parkAgentActivity();document.querySelectorAll('.agent-pending,.agent-pending-user').forEach(e=>e.remove());
  if(lines.prompt)renderEntry({role:'user',text:lines.prompt}).className+=' agent-pending-user';
  const article=document.createElement('article');article.className='message model agent-pending';
  const label=document.createElement('div');label.className='who';label.textContent=(lines.writerLabel||'写作 Agent')+' · '+(lines.completion||'正在回复');
  article.append(label,$('agent-activity'),$('agent-output'));$('messages').append(article);
  $('welcome').hidden=true;
  return article;
}
function restoreAgentActivity(){
  const lines=agentActivityByThread.get(agentActivityKey());
  $('agent-activity').hidden=!lines?.length;
  if(lines?.length)$('agent-events').textContent=lines.join('\n');
  $('agent-live').hidden=!lines?.completion;$('agent-live').textContent=lines?.completion||'';
  $('agent-output').hidden=!lines?.preview;$('agent-output-text').textContent=lines?.preview||'';
  if(lines&&!lines.success)mountAgentTurn(lines);
}
function traceLabel(event){
  const prefix=event.agent==='gpt'?'GPT · ':event.agent==='openai'?'OpenAI · ':event.agent==='gcp'?'GCP · ':event.agent==='gemini'?'Gemini · ':'';
  return (event.status==='ok'?'✓ ':'⚠ ')+prefix+(event.tool?'['+event.tool+'] ':'')+traceDetail(event)+(Number.isFinite(event.elapsed)?' · '+event.elapsed+'s':'');
}
function traceDetail(event){
  if(event.status!=='ok')return (event.tool||'读取')+'：'+((window.DraftLanguage?.systemText(event.message)??event.message)||'未完成');
  if(event.tool==='search_reference_papers')return '定位参考论文 · '+event.matches+' 个匹配';
  if(event.tool==='read_reference_paper')return '读取参考论文：'+event.paper+' · '+event.section;
  if(event.tool==='read_style_memory')return '读取 '+(event.author?event.author+' · ':'')+event.section+' 章节风格记忆';
  if(event.tool==='recommend_writing_strategy')return 'GPT 比较 '+event.section+' 写作路线';
  if(event.tool==='find_style_examples')return '论文库：读取 '+event.matches+' 个写作范例';
  if(event.tool==='ask_paper_assistant')return '请求查证：'+event.question;
  if(event.tool==='return_evidence')return '返回 '+event.sources+' 份来源'+(event.pages?.length?' · 原始图像第 '+event.pages.join('、')+' 页':'')+(event.conflicts?' · '+event.conflicts+' 处冲突':'');
  if(event.tool==='read_section'){
    const section=typeof sections==='undefined'?null:sections.find(s=>s.id===event.source||s.filename===event.source);
    const name=section?.title||event.source;
    return event.initialized===false?name+' · '+'章节尚未提取，需查原始 PDF':'读取 '+name+' · v'+event.version;
  }
  if(event.tool==='read_pdf_pages')return '查看'+(event.source==='compiled_pdf'?'编译':'原始')+' PDF 第 '+event.pages.join('、')+' 页'+(event.mode==='image'?'图像':'文字');
  if(event.tool==='search_paper')return '搜索资料 · 找到 '+event.matches+' 处匹配';
  return '查看章节目录 · '+event.sections+' 个章节';
}
async function runWritingAgent(writer,prompt,signal,mode='revise',skills=[]){
  const runId=W.uid(),config={...assistantConfig(),writer_provider:writer.provider};
  if(writer.provider==='gcp')Object.assign(config,writer.config);
  if(writer.provider==='opencode')Object.assign(config,writer.config);
  if(writer.provider==='sub2api')Object.assign(config,writer.config);
  if(writer.provider==='antigravity')config.antigravity_model=writer.model==='agy'?'':writer.model;
  if(writer.provider==='openai')config.openai_writer_model=writer.model;
  if(writer.provider==='gemini')Object.assign(config,{gemini_key:writer.key,gemini_model:writer.model});
  const effort=writerEffortMemory.get(writer.provider+':'+writer.model.replace(/^models\//,''))||'default';
  config.writer_reasoning_effort=supportedEfforts(writer.provider,writer.model.replace(/^models\//,'')).includes(effort)?effort:'default';
  const headers={'Content-Type':'application/json','X-Draft-Agent':'1'};
  const cancel=()=>{fetch('/api/agent/cancel',{method:'POST',headers,body:JSON.stringify({runId}),keepalive:true}).catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  $('agent-activity').hidden=false;$('agent-activity').open=true;$('agent-events').textContent='默认只读取当前章节，尚未查阅其他资料。';
  const events=[];events.prompt=prompt;events.writerLabel=writer.model===fableModel&&writer.provider==='gcp'?'Claude':['gcp','gemini'].includes(writer.provider)?'Gemini':writerLabels[writer.provider];agentActivityByThread.set(agentActivityKey(),events);let result=null;
  mountAgentTurn(events).scrollIntoView({block:'end',behavior:'smooth'});
  const started=Date.now();let stepStarted=started,lastEvent=started,phase='正在连接本地 Agent',timer,preview='',streamInfo='',roundHasText=false,currentRound=0;
  $('agent-output').hidden=true;$('agent-output-text').textContent='';
  const tick=()=>{
    const now=Date.now(),quiet=Math.floor((now-lastEvent)/1000);
    $('agent-live').hidden=false;
    $('agent-live').textContent=phase+' · 本步骤 '+Math.floor((now-stepStarted)/1000)+'s · 总计 '+Math.floor((now-started)/1000)+'s'+streamInfo+(quiet>=15?' · '+quiet+'s 未收到新输出，仍在等待服务响应':'');
    timer=setTimeout(tick,1000);
  };tick();
  try{
    const response=await fetch('/api/agent/run' ,{method:'POST',headers,signal,body:JSON.stringify({runId,config,workspaceId:project.id,revision,sectionId:selected()?.id||null,prompt,mode,selection:W.selectionRequest(selected()),...(skills.length?{skills}:{})})});
    if(!response.ok){let error;try{error=await response.json();}catch{}throw new Error(error?.error||'本地 Agent 未响应，请重新启动 Caret。');}
    const handle=event=>{
      lastEvent=Date.now();
      if(mode==='discuss'&&event.type==='writer_delta')return;
      if(event.type==='writer_start'){currentRound=event.round;roundHasText=false;streamInfo='';phase='正在等待写作模型响应';stepStarted=Date.now();}
      if(event.type==='writer_status'){
        const labels={requesting:'请求已发起，等待写作模型响应',connected:'写作模型已响应，等待首批数据',receiving:'已收到模型数据，尚无正文',tool:'模型已返回工具请求，尚无正文',text:'写作模型正在输出回复',completed:'本轮模型输出结束'};
        phase=labels[event.stage]||'正在等待写作模型响应';
        streamInfo=' · 已收到 '+event.chunks+' 批数据 · 正文 '+event.characters+' 字符';
        $('agent-live').textContent=phase+streamInfo+' · 本轮 '+event.elapsed+'s';
      }
      if(event.type==='writer_delta'){const messages=$('messages'),follow=messages.scrollHeight-messages.scrollTop-messages.clientHeight<100;if(!roundHasText&&preview)preview+='\n\n—— 第 '+currentRound+' 轮 ——\n';roundHasText=true;preview+=event.text;events.preview=preview;$('agent-output').hidden=false;$('agent-output-text').textContent=preview;phase='写作模型正在输出回复';if(follow){if(messages.scrollTo)messages.scrollTo({top:messages.scrollHeight,behavior:'instant'});else messages.scrollTop=messages.scrollHeight;}}

      if(event.type==='error'){events.push('⚠ '+event.error);$('agent-events').textContent=events.join('\n');throw new Error(event.error);}
      if(event.type==='progress')status((window.DraftLanguage?.systemText(event.message)??event.message));
      if(event.type==='activity'){phase=(window.DraftLanguage?.systemText(event.message)??event.message);stepStarted=Date.now();events.push('→ '+(window.DraftLanguage?.systemText(event.message)??event.message)+' · 开始于 '+event.elapsed+'s');$('agent-events').textContent=events.join('\n');status((window.DraftLanguage?.systemText(event.message)??event.message));}
      if(event.type==='tool'){events.push(traceLabel(event));$('agent-events').textContent=events.join('\n');status(events.at(-1));}
      if(event.type==='result')result=event;
    };
    const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
    try{while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let newline;while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline);buffer=buffer.slice(newline+1);if(line.trim())handle(JSON.parse(line));}}buffer+=decoder.decode();if(buffer.trim())handle(JSON.parse(buffer));}
    finally{reader.releaseLock();}
    if(!result)throw new Error('Agent 连接中断，输入已保留，请重试。');
    if(!events.length)$('agent-events').textContent='本轮仅使用当前章节和必要对话，没有读取其他章节或 PDF。';
    if(pdf)$('filesize').textContent=(pdf.blob.size/1024/1024).toFixed(2)+' MB · 本地资料，按需读页';
    return result;
  }catch(error){events.push(signal.aborted?'已停止，当前稿未改写。':'运行未完成：'+error.message);$('agent-events').textContent=events.join('\n');throw error;}finally{clearTimeout(timer);$('agent-live').textContent=(result?'本轮已完成':signal.aborted?'本轮已停止':'本轮未完成')+' · 总计 '+Math.floor((Date.now()-started)/1000)+'s';events.completion=$('agent-live').textContent;if(result){events.success=true;$('agent-output').hidden=true;events.preview='';}signal.removeEventListener('abort',cancel);}
}
['writer-provider','gcp-auth','model'].forEach(id=>$(id).addEventListener('change',()=>{selectedWriter=null;updateProviderUI();}));
['gcp-model','openai-writer-model','openai-model','gcp-models','gemini-models','openai-writer-models','gcp-key','gcp-project','key','openai-key'].forEach(id=>$(id).addEventListener('input',updateProviderUI));
['opencode-model','opencode-models','opencode-key','sub2api-key','sub2api-model','sub2api-writer-model','sub2api-writer-models','antigravity-model'].forEach(id=>$(id).addEventListener('input',updateProviderUI));

function catalogConfig(provider){
  if(provider==='gcp')return gcpConfig();
  if(provider==='gemini')return {gemini_key:$('key').value.trim()};
  if(provider==='openai')return {openai_key:$('openai-key').value.trim()};
  if(provider==='sub2api')return sub2apiConfig();
  if(provider==='opencode')return opencodeConfig();
  return {};
}
async function loadModelCatalog(provider,button,picker,notice){
  const config=catalogConfig(provider);
  button.disabled=true;
  notice.textContent='正在获取模型…';
  try{
    const response=await fetch('/api/models/list',{method:'POST',headers:{'Content-Type':'application/json','X-Draft-Settings':'1'},
      signal:AbortSignal.timeout(35000),body:JSON.stringify({...config,writer_provider:provider})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'获取模型失败，请重试。');
    if(JSON.stringify(config)!==JSON.stringify(catalogConfig(provider))){
      notice.textContent='配置已更改，请重新获取模型。';
      return;
    }
    const original=picker.value;
    const options=data.models.map(model=>new Option(model.name===model.id?model.id:model.name+' · '+model.id,model.id));
    picker.replaceChildren(new Option('请选择模型',''),...options);
    if(provider==='gemini'&&original&&!options.some(option=>option.value===original))
      picker.append(new Option(original,original));
    if(provider==='gemini')picker.value=original;
    picker.hidden=false;
    notice.textContent=data.source==='reference'?'密钥模式显示 Google Cloud 参考目录。选定后可测试连接。'
      :data.models.length?'已获取模型，请从列表选择。':'此入口没有返回模型。';
  }catch(e){notice.textContent=e.message||'获取模型失败，请重试。';}
  finally{button.disabled=false;}
}
$('load').onclick=()=>loadModelCatalog('gemini',$('load'),$('model'),$('connection'));
for(const target of document.querySelectorAll('[data-model-catalog]')){
  const row=document.createElement('div');row.className='model-catalog-controls';
  const button=document.createElement('button');button.type='button';button.textContent='获取模型';
  const picker=document.createElement('select');picker.hidden=true;picker.setAttribute('aria-label','模型列表');
  const notice=document.createElement('small');notice.setAttribute('role','status');
  row.append(button,picker,notice);target.after(row);
  const provider=target.dataset.modelCatalog;
  const reset=()=>{picker.hidden=true;picker.replaceChildren();notice.textContent='';};
  const controls={gcp:['gcp-auth','gcp-key','gcp-project','gcp-location'],openai:['openai-key'],
    sub2api:['sub2api-url','sub2api-key'],opencode:['opencode-plan','opencode-key']};
  for(const id of controls[provider]||[]){
    $(id).addEventListener('input',reset);$(id).addEventListener('change',reset);
  }
  button.onclick=()=>loadModelCatalog(provider,button,picker,notice);
  picker.onchange=()=>{
    if(!picker.value)return;
    target.value=picker.value;
    target.dispatchEvent(new Event('input',{bubbles:true}));
  };
};
$('test-model').onclick=async()=>{
  const button=$('test-model'),picker=$('test-model-picker'),status=$('model-test-result');
  const choice=configuredWriters(true).find(x=>x.id===picker.value);
  if(!choice)return;
  const {provider,model}=choice;
  const config={};
  if(provider==='gcp')Object.assign(config,gcpConfig(),{gcp_model:model});
  if(provider==='gemini')Object.assign(config,{gemini_model:model,gemini_key:$('key').value.trim()});
  if(provider==='openai')Object.assign(config,{openai_writer_model:model,openai_key:$('openai-key').value.trim()});
  if(provider==='opencode')Object.assign(config,opencodeConfig(model));
  if(provider==='sub2api')Object.assign(config,sub2apiConfig(),{sub2api_writer_model:model});
  if(provider==='antigravity'&&model!=='agy')config.antigravity_model=model;
  if(provider==='gcp'&&model===fableModel)delete config.gcp_key;
  const label=picker.options[picker.selectedIndex].textContent;
  button.disabled=true;status.textContent=label+' · '+'正在测试…';
  try{
    const response=await fetch('/api/models/test',{method:'POST',headers:{'Content-Type':'application/json','X-Draft-Settings':'1'},body:JSON.stringify({...config,writer_provider:provider}),signal:AbortSignal.timeout(125000)});
    const data=await response.json();
    if(!response.ok||!data.ok||data.model!==model||data.provider!==provider)throw new Error(data.error||'模型未返回测试文本。');
    status.textContent=label+' · '+'连接成功';
  }catch(e){status.textContent=label+' · '+(e.name==='TimeoutError'?'测试超时，请检查网络后重试。':e.message);}
  finally{button.disabled=false;}
};

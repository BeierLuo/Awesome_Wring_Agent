'use strict';
(() => {
  const scopeNames={global:'所有论文',section_type:'跨论文同类章节',project:'本论文',section:'本章节'};
  const kindNames={preference:'写作偏好',library_preference:'参考写法偏好',author_style:'作者风格补充'};
  const statusNames={active:'已生效',pending:'待确认',disabled:'已停用',rejected:'已拒绝',accepted:'已合并'};
  const types=['abstract','introduction','related_work','preliminary','motivation','method','experiments','results','ablation','discussion','limitations','conclusion','appendix','references'];
  const templates=[
    {id:'de_aify',title:'去 AI 套话（De-AIfy）',scope:'global',rule:'避免使用 delve、tapestry、underscore、leverage、comprehensive、pivotal 等高频 AI 套话与空泛排比，优先使用准确具体的学术表达。'},
    {id:'no_overclaim',title:'客观克制（防 Overclaim）',scope:'global',rule:'无理论证明或充分消融实验支撑时，避免使用 prove、guarantee、optimal、significantly outperform 等绝对化表述，改用 demonstrate、empirically show、competitive 等克制措辞。'},
    {id:'concise_active',title:'紧凑主动语态',scope:'global',rule:'优先使用主动语态和结构清晰的短句，减少冗长的名词化堆砌和无信息量的过渡句。'},
    {id:'intro_contrib',title:'Introduction 贡献点对齐',scope:'section_type',sectionType:'introduction',rule:'Introduction 末尾列出的贡献点需与 Method 模块顺序及实验验证一一对应，不引入正文未验证的宣称。'}
  ];
  const openButton=document.createElement('button');openButton.id='preferences-open';openButton.type='button';openButton.textContent='写作偏好';
  const rail=$('workspace-rail'),anchor=$('consistency-open')||$('rail-more');
  if(rail&&anchor&&typeof rail.insertBefore==='function'&&typeof document.createElementNS==='function'){
    const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    path.setAttribute('d','M12 3l2.4 5.2L20 9l-4.2 3.8L17 19l-5-2.8L7 19l1.2-6.2L4 9l5.6-.8z');
    icon.append(path);openButton.replaceChildren(icon);openButton.title='写作偏好';openButton.setAttribute('aria-label','写作偏好');
    rail.insertBefore(openButton,anchor);
  }else $('conversation-toolbar').append(openButton);
  const notice=document.createElement('span');notice.id='preference-notice';notice.setAttribute('role','status');$('conversation-toolbar').append(notice);
  const page=document.createElement('dialog');page.id='preferences-page';page.setAttribute('aria-label','写作偏好');
  page.innerHTML=`<header><div><small>Caret / Memory</small><h1>写作偏好</h1></div><div class="pref-header-actions"><button id="pref-mark" type="button">标记满意版本</button><button id="pref-history-btn" type="button">版本历史</button><button id="pref-close" type="button">返回写作</button></div></header>
    <div class="pref-controls"><label>查看章节 <select id="pref-section"></select></label><button id="pref-add" type="button" class="pref-primary">新增偏好</button><button id="pref-refresh" type="button">刷新</button><label><input id="pref-learning" type="checkbox">从聊天学习</label></div>
    <p class="pref-description">记录你的长期个人写作习惯（如禁用词、语气克制程度、术语口径），每次对话与改稿自动生效；开启「从聊天学习」时，后台会从对话中提炼长期习惯并交由你确认。</p>
    <nav id="pref-tabs"></nav><p id="pref-status" role="status"></p><div id="pref-content"></div>`;
  document.body.append(page);
  const editor=document.createElement('dialog');editor.id='preference-editor';
  editor.innerHTML=`<form id="pref-edit-form"><h2>编辑写作偏好</h2>
    <label>具体规则<textarea id="pref-rule" rows="5" maxlength="800" placeholder="例如：避免使用 delve、comprehensive 等高频 AI 套话；无实验支撑时不要使用 optimal 等绝对表述。" required></textarea></label>
    <div class="pref-scope-field"><span class="pref-field-label">适用范围</span><div id="pref-scope-pills" class="pref-scope-pills" role="radiogroup" aria-label="适用范围"></div><select id="pref-scope" hidden></select></div>
    <details id="pref-advanced"><summary>高级设置（跨论文同类章节、备注原因）</summary><div class="pref-advanced-body">
      <label class="pref-inline-check"><input id="pref-use-section-type" type="checkbox">改为跨论文同类章节生效</label>
      <label id="pref-type-wrap">章节类型<select id="pref-type"></select></label>
      <label>备注原因（选填）<input id="pref-reason" maxlength="500" placeholder="留空默认记录为“手动更新”"></label>
    </div></details>
    <div id="pref-legacy-fields" hidden><small class="pref-legacy-hint">历史遗留类型字段（仅旧条目编辑）</small>
      <label>类型<select id="pref-kind"></select></label>
      <label>作者<select id="pref-author"><option value="">不指定</option><option value="xuefeng">Xuefeng Du</option><option value="hongxin">Hongxin Wei</option><option value="radiolab">Radio Lab 风格</option></select></label>
      <div id="pref-evidence-preview" class="pref-evidence-preview"></div>
      <details><summary>作者总结的原文证据</summary><p>作者风格补充必须提供原文证据。聊天生成的建议会自动附带；普通个人偏好无需填写。</p><textarea id="pref-evidence" rows="4" aria-label="原文证据 JSON"></textarea></details>
    </div>
    <p id="pref-edit-status" role="status"></p><footer><button type="button" id="pref-edit-cancel">取消</button><button type="submit" class="pref-primary">保存并生效</button></footer></form>`;
  document.body.append(editor);
  const mainTabs={effective:'本章节生效',pending:'待确认',all:'全部偏好',used:'本轮使用'};
  let data=null,tab='effective',workspaceId=null,sectionId=null,editing=null,snapshot=null,requestToken=0,working=false,editorBaseline='',editingVersion=null;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(label,fn,cls)=>{const n=el('button',label,cls);n.type='button';n.onclick=fn;return n;};
  function context(){return {...workspaceId?{workspaceId}:{},...sectionId?{sectionId}:{}};}
  function status(message){$('pref-status').textContent=message;}
  async function api(extra={},body=null){
    const query=new URLSearchParams({...context(),...extra});
    return localAPI('/api/preferences'+(body?'':'?'+query),{headers:{'Content-Type':'application/json','X-Draft-Preferences':'1'},...body?{method:'POST',body:JSON.stringify({...context(),expected:data.version,...body})}:{}});
  }
  function relevant(item){return !item.workspaceId||item.workspaceId===workspaceId;}
  function isLegacyKind(item){return ['library_preference','author_style'].includes(item.kind);}
  function hasTemplate(t){return (data?.items||[]).some(i=>['active','disabled'].includes(i.status)&&i.rule===t.rule&&i.scope===t.scope&&(t.scope!=='section_type'||i.sectionType===t.sectionType));}
  async function load(){
    const token=++requestToken;status('正在读取偏好…');
    try{const result=await api();if(token!==requestToken||!page.open)return;data=result;
      $('pref-section').replaceChildren(new Option('全文讨论', ''),...data.sections.map(s=>new Option(s.title,s.id)));$('pref-section').value=sectionId||'';
      $('pref-learning').checked=data.learning;render();status('当前版本 '+data.version.slice(0,8)+' · 更新从下一轮生效');
    }catch(e){if(token===requestToken)status(e.message);}
  }
  async function change(payload){
    if(working)return;working=true;page.setAttribute('aria-busy','true');
    try{await api({},payload);await load();return true;}catch(e){status(e.message);return false;}
    finally{working=false;page.removeAttribute('aria-busy');}
  }
  function scopeBadge(i){
    if(i.scope==='section_type')return '所有论文的 '+(i.sectionType||'');
    if(i.scope==='section')return scopeNames.section+' · '+(data?.sections.find(s=>s.id===i.sectionId)?.title||i.sectionId||'');
    return scopeNames[i.scope]||i.scope;
  }
  function describe(i){
    const parts=[scopeBadge(i),isLegacyKind(i)?kindNames[i.kind]:'',i.author,statusNames[i.status]].filter(Boolean);
    return parts.join(' · ');
  }
  function card(i,readonly=false){
    const article=el('article',undefined,'pref-card');article.append(el('small',describe(i)),el('p',i.rule,'pref-rule'));
    if(i.source?.quote){const quote=el('blockquote',i.source.quote);article.append(quote);}
    if(i.reason)article.append(el('p','更新依据：'+i.reason));
    if(i.source?.runId)article.append(el('small','来源会话轮次：'+i.source.runId));
    if(i.targetId)article.append(el('small','拟修订已有规则，接受后替换该规则。'));
    for(const e of i.evidence||[])article.append(el('blockquote',e.paper+' · 第 '+e.page+' 页\n'+e.quote));
    if(!readonly){const actions=el('footer');
      if(i.status==='pending'){
        actions.append(button('修改建议',()=>edit(i)),button('接受',()=>change({action:'accept',id:i.id,reason:'用户确认聊天建议'})),button('拒绝',()=>change({action:'reject',id:i.id,reason:'用户拒绝聊天建议'})));
      }else if(['active','disabled'].includes(i.status)){
        actions.append(button('编辑与调整范围',()=>edit(i)),button(i.status==='active'?'停用':'重新启用',()=>change({action:i.status==='active'?'disable':'enable',id:i.id,reason:'用户调整生效状态'})));
      }
      article.append(actions);
    }return article;
  }
  function renderTemplates(openByDefault){
    const details=el('details',undefined,'pref-templates');
    if(openByDefault)details.open=true;
    details.append(el('summary','学术写作常用模板（一键添加）'));
    const grid=el('div',undefined,'pref-template-grid');
    for(const t of templates){
      const added=hasTemplate(t);
      const box=el('article',undefined,'pref-template-card');
      const head=el('div',undefined,'pref-template-head');
      head.append(el('strong',t.title),el('small',t.scope==='section_type'?'所有论文的 '+t.sectionType:scopeNames[t.scope]));
      box.append(head,el('p',t.rule));
      const btn=button(added?'已添加':'一键添加',async()=>{
        if(hasTemplate(t))return;
        await change({action:'save',item:{kind:'preference',scope:t.scope,sectionType:t.sectionType||'',author:'',rule:t.rule,evidence:[]},reason:'应用学术写作模板：'+t.title});
      },added?'pref-template-added':'');
      if(added)btn.disabled=true;
      box.append(btn);
      grid.append(box);
    }
    details.append(grid);
    return details;
  }
  function renderLegacyArchive(){
    const legacyItems=data.items.filter(i=>relevant(i)&&isLegacyKind(i)&&i.status!=='pending');
    const authorMems=(data.authorMemories||[]).filter(m=>m&&typeof m.text==='string'&&m.text.trim());
    const legacyFiles=(data.legacy||[]).filter(l=>l&&typeof l.text==='string'&&l.text.trim());
    if(!legacyItems.length&&!authorMems.length&&!legacyFiles.length)return null;
    const box=el('details',undefined,'pref-legacy-archive');
    box.append(el('summary','历史遗留参考（旧版作者记忆与论文偏好）'));
    box.append(el('p','以下为旧版静态作者记忆与历史参考条目，仅作兼容保留；日常参考范文请直接使用输入框上方的「章节写作方案」。','pref-legacy-desc'));
    for(const legacy of legacyFiles){const d=el('details');d.append(el('summary',legacy.title),el('pre',legacy.text));box.append(d);}
    for(const m of authorMems){const d=el('details');d.append(el('summary',m.author+' / '+m.section),el('pre',m.text));box.append(d);}
    for(const item of legacyItems)box.append(card(item));
    return box;
  }
  function render(){
    $('pref-history-btn').setAttribute('aria-current',String(tab==='history'));
    $('pref-tabs').replaceChildren(...Object.entries(mainTabs).filter(([key])=>key!=='used'||snapshot).map(([key,label])=>{
      const b=button(label+(key==='pending'?' ('+data.items.filter(i=>i.status==='pending'&&relevant(i)).length+')':''),()=>{tab=key;render();});
      b.setAttribute('aria-current',String(tab===key));return b;
    }));
    const content=$('pref-content');content.replaceChildren();
    if(tab==='history'){
      content.append(button('返回偏好列表',()=>{tab='effective';render();}),el('p','每次修改都记录在独立的本地 Git 仓库。选择版本可比较差异或恢复，恢复也会留下新记录。'));
      for(const h of data.history){const a=el('article',undefined,'pref-card');a.append(el('strong',h.reason||h.action),el('p',new Date(h.at).toLocaleString()+' · '+h.actor+' · '+h.version.slice(0,8)),button('比较与恢复',()=>showVersion(h.version)));content.append(a);}
      if(data.historyMore)content.append(button('加载更早版本',async()=>{try{const next=await api({historyOffset:data.historyOffset+50});data.history.push(...next.history);data.historyOffset=next.historyOffset;data.historyMore=next.historyMore;render();}catch(e){status(e.message);}}));return;
    }
    const rows=tab==='used'?(snapshot?.items||[]):tab==='effective'?data.effective:data.items.filter(i=>relevant(i)&&(tab==='pending'?i.status==='pending':i.status!=='pending'&&!isLegacyKind(i)));
    if(tab==='used')content.append(el('p','这次写作实际读取的版本：'+(snapshot?.version||'未记录')+'。后续修改不会改变这份记录。'));
    if(!rows.length)content.append(el('p',tab==='pending'?'没有待确认建议。':'当前范围尚无偏好。可以新增，或在聊天中明确说明你的长期习惯。'));
    rows.forEach(i=>content.append(card(i,tab==='used')));
    if(tab==='effective'||tab==='all')content.append(renderTemplates(rows.length===0));
    if(tab==='used'&&snapshot?.legacyProjectPreferences){const d=el('details');d.append(el('summary','本轮读取的旧版论文偏好'),el('pre',snapshot.legacyProjectPreferences));content.append(d);}
    if(tab==='effective'||tab==='all'){const archive=renderLegacyArchive();if(archive)content.append(archive);}
  }
  function renderScopePills(){
    const pills=$('pref-scope-pills');
    const current=$('pref-scope').value;
    const useSectionType=$('pref-use-section-type').checked;
    const options=[
      {value:'global',label:'所有论文',disabled:false},
      {value:'project',label:'本论文',disabled:!workspaceId},
      {value:'section',label:'本章节',disabled:!workspaceId||!sectionId}
    ];
    pills.replaceChildren(...options.map(opt=>{
      const b=button(opt.label,()=>{
        if(opt.disabled)return;
        $('pref-use-section-type').checked=false;
        $('pref-scope').value=opt.value;
        syncAdvancedScope();
      },'pref-scope-pill');
      b.disabled=opt.disabled;
      b.setAttribute('role','radio');
      b.setAttribute('aria-checked',String(!useSectionType&&current===opt.value));
      return b;
    }));
  }
  function syncAdvancedScope(){
    const useSectionType=$('pref-use-section-type').checked;
    if(useSectionType){
      $('pref-scope').value='section_type';
      if(!$('pref-type').value&&data?.context?.section_type)$('pref-type').value=data.context.section_type;
    }else if($('pref-scope').value==='section_type'){
      $('pref-scope').value=sectionId?'section':workspaceId?'project':'global';
    }
    $('pref-type-wrap').hidden=!useSectionType;
    renderScopePills();
  }
  function edit(item=null){
    if(working)return;editing=item;editingVersion=data.version;
    const legacyEdit=Boolean(item&&isLegacyKind(item));
    $('pref-kind').replaceChildren(...Object.entries(kindNames).map(([k,v])=>new Option(v,k)));
    $('pref-scope').replaceChildren(...Object.entries(scopeNames).map(([k,v])=>new Option(v,k)));
    $('pref-type').replaceChildren(new Option('选择章节类型',''),...types.map(t=>new Option(t,t)));
    $('pref-kind').value=item?.kind||'preference';
    const initialScope=item?.scope||(sectionId?'section':workspaceId?'project':'global');
    $('pref-scope').value=initialScope;
    $('pref-use-section-type').checked=initialScope==='section_type';
    $('pref-type').value=item?.sectionType||data.context.section_type||'';
    $('pref-author').value=item?.author||'';
    $('pref-rule').value=item?.rule||'';
    $('pref-reason').value='';
    $('pref-evidence').value=JSON.stringify(item?.evidence||[],null,2);
    $('pref-advanced').open=initialScope==='section_type';
    $('pref-legacy-fields').hidden=!legacyEdit;
    const preview=$('pref-evidence-preview');preview.replaceChildren();
    if(legacyEdit&&Array.isArray(item?.evidence)&&item.evidence.length){
      for(const e of item.evidence)preview.append(el('blockquote',e.paper+' · 第 '+e.page+' 页\n'+e.quote));
    }
    syncAdvancedScope();
    $('pref-edit-status').textContent='';
    $('pref-edit-form').querySelector('button[type=submit]').textContent=item?.status==='pending'?'保存建议':'保存并生效';
    editorBaseline=editState();editor.showModal();
  }
  $('pref-use-section-type').onchange=syncAdvancedScope;
  function editState(){return ['pref-kind','pref-scope','pref-type','pref-author','pref-rule','pref-reason','pref-evidence'].map(id=>$(id).value).join('\n');}
  function closeEditor(){if(editState()!==editorBaseline&&!confirm('放弃尚未保存的偏好修改？'))return;editor.close();}
  $('pref-edit-cancel').onclick=closeEditor;editor.addEventListener('cancel',e=>{e.preventDefault();closeEditor();});
  $('pref-edit-form').onsubmit=async e=>{e.preventDefault();if(working)return;
    try{
      const scope=$('pref-use-section-type').checked?'section_type':$('pref-scope').value;
      const item={kind:$('pref-kind').value||'preference',scope,sectionType:$('pref-type').value,author:$('pref-author').value,rule:$('pref-rule').value,evidence:JSON.parse($('pref-evidence').value||'[]')};
      const reason=$('pref-reason').value.trim()||'手动更新';
      const ok=await change({action:'save',expected:editingVersion,id:editing?.id,item,reason});if(ok)editor.close();else $('pref-edit-status').textContent=$('pref-status').textContent;
    }catch(err){$('pref-edit-status').textContent=err.message;}
  };
  async function showVersion(version){
    try{const result=await api({version});if(!page.open)return;data=result;const content=$('pref-content');content.replaceChildren();
      content.append(button('返回版本列表',()=>{tab='history';render();}),el('h2','版本 '+version.slice(0,8)),el('p','以下差异从所选历史版本到当前版本。恢复会生成新提交，不会修改论文正文。'),el('p','比较规则内容与适用范围：'));
      const oldItems=new Map(result.detail.state.items.map(i=>[i.id,i])),currentItems=new Map(result.items.map(i=>[i.id,i]));
      let changed=0;
      for(const id of new Set([...oldItems.keys(),...currentItems.keys()])){
        const before=oldItems.get(id),after=currentItems.get(id);if(JSON.stringify(before)===JSON.stringify(after))continue;changed++;
        const row=el('article',undefined,'pref-card pref-diff');
        for(const [label,item] of [['历史版本',before],['当前版本',after]]){const column=el('div');column.append(el('strong',label),el('small',item?describe(item):'此版本不存在'),el('p',item?.rule||'', 'pref-rule'));row.append(column);}content.append(row);
      }
      if(!changed)content.append(el('p','与当前偏好内容相同。'));
      const raw=el('details');raw.append(el('summary','Git 原始差异'),el('pre',result.detail.diff||'与当前偏好内容相同。'));content.append(raw);
      const chooser=el('select');chooser.setAttribute('aria-label','恢复范围');chooser.append(new Option('恢复整套偏好',''));
      const items=new Map([...result.items,...result.detail.state.items].map(i=>[i.id,i]));for(const i of items.values())chooser.append(new Option((scopeNames[i.scope]||'')+' · '+i.rule.slice(0,65),i.id));
      content.append(chooser,button('恢复所选版本',async()=>{if(!confirm(chooser.value?'将这条偏好恢复到所选版本？':'将整套偏好恢复到所选版本？其他论文的偏好也会受影响，论文正文不会改变。'))return;tab='history';await change({action:'restore',expected:result.version,id:chooser.value||undefined,revision:version,reason:'恢复偏好至 '+version.slice(0,8)});}));
    }catch(e){status(e.message);}
  }
  async function open(used=null){workspaceId=project?.id||null;sectionId=selected()?.id||null;snapshot=used;tab=used?'used':'effective';if(!page.open)page.showModal();await load();}
  openButton.onclick=()=>open();$('pref-close').onclick=()=>page.close();$('pref-refresh').onclick=load;$('pref-add').onclick=()=>data&&edit();
  $('pref-history-btn').onclick=()=>{if(!data)return;tab=tab==='history'?'effective':'history';render();};
  $('pref-section').onchange=()=>{sectionId=$('pref-section').value||null;load();};
  $('pref-learning').onchange=async()=>{const enabled=$('pref-learning').checked;if(!await change({action:'learning',enabled,reason:enabled?'开启聊天偏好学习':'暂停聊天偏好学习'}))$('pref-learning').checked=data.learning;};
  $('pref-mark').onclick=async()=>{if(!data)return;const reason=window.prompt('为当前满意版本命名，例如：Introduction 满意版');if(reason?.trim())await change({action:'mark',reason:reason.trim()});};
  const renderBefore=renderEntry;renderEntry=function(entry){const node=renderBefore(entry);const used=entry.agent?.context?.preferences;if(used){const btn=button('本轮偏好 · '+used.items.length+' 条',()=>open(used),'pref-used-button');const cardActions=node.querySelector?.('.lp-edit-head-actions');(cardActions||node).append(btn);}return node;};
  const jobs=new Map();
  window.DraftPreferences={open,afterTurn(result){
    const learning=result.preferenceLearning;if(!learning||learning.status==='skipped')return;
    if(learning.status==='failed'){notice.textContent=learning.message;return;}
    const wid=project?.id,runId=result.runId;
    if(jobs.has(runId))return;
    notice.textContent='正在整理写作偏好…';
    let attempts=0;
    const poll=async()=>{try{
      const value=await localAPI('/api/preferences/job?'+new URLSearchParams({runId,workspaceId:wid}),{headers:{'X-Draft-Preferences':'1'}});
      if(value.status==='running'&&attempts++<36){jobs.set(runId,setTimeout(poll,5000));return;}
      jobs.delete(runId);
      notice.textContent=value.status==='done'?(value.active||value.pending?'偏好更新：'+value.active+' 条生效，'+value.pending+' 条待确认':'本轮没有新增长期偏好'):value.message||'偏好分析仍在后台进行，可稍后刷新偏好页面。';
      if(page.open)await load();
    }catch{jobs.delete(runId);notice.textContent='偏好状态暂时无法读取，可打开页面刷新。';}};
    jobs.set(runId,setTimeout(poll,1000));
  }};
})();

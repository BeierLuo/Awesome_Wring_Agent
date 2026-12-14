const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');const root=path.resolve(__dirname,'..');
const dom=new JSDOM('<body><div id="conversation-toolbar"></div></body>',{url:'http://127.0.0.1:8768/',runScripts:'outside-only'}),w=dom.window;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};w.confirm=()=>true;w.prompt=()=> '满意版';
let state={version:'a'.repeat(40),learning:true,context:{section_type:'introduction'},sections:[{id:'intro',title:'Introduction'}],items:[{id:'one',rule:'No because <img src=x onerror=alert(1)>',scope:'global',kind:'preference',status:'active',source:{quote:'以后不要 because'}},{id:'two',rule:'Candidate',scope:'section',workspaceId:'paper',sectionId:'intro',kind:'preference',status:'pending'}],history:[{version:'b'.repeat(40),reason:'初始版',actor:'user',at:new Date().toISOString()}],legacy:[],authorMemories:[]};state.effective=[state.items[0]];
const requests=[];
w.eval(`var $=id=>document.getElementById(id),project={id:'paper'};function selected(){return {id:'intro'}};function renderEntry(){return document.createElement('article')}`);
w.localAPI=async(url,options)=>{
  requests.push({url,options});
  if(options.method==='POST'){
    const body=JSON.parse(options.body);
    assert.equal(body.expected,state.version);
    if(body.action==='accept'){state.items[1].status='active';state.effective.push(state.items[1]);}
    if(body.action==='save'){
      const saved={id:'saved-'+state.items.length,...body.item,status:'active',reason:body.reason};
      state.items.push(saved);
      if(saved.scope==='global'||saved.scope==='section'||saved.scope==='project'||(saved.scope==='section_type'&&saved.sectionType==='introduction'))state.effective.push(saved);
    }
    return {version:state.version};
  }
  if(url.includes('version='))return {...state,detail:{diff:'- old\n+ new',state}};
  return structuredClone(state);
};
w.eval(fs.readFileSync(path.join(root,'ui/preferences.js'),'utf8'));
const tick=()=>new Promise(r=>setTimeout(r,0));
(async()=>{
 w.document.getElementById('preferences-open').click();await tick();
 assert.ok(w.document.getElementById('preferences-page').open);
 assert.ok(w.document.getElementById('pref-content').textContent.includes('No because'));
 assert.equal(w.document.getElementById('pref-content').querySelector('img'),null,'Preference text is not executable HTML');
 const tabLabels=[...w.document.querySelectorAll('#pref-tabs button')].map(b=>b.textContent);
 assert.deepEqual(tabLabels,['本章节生效','待确认 (1)','全部偏好']);
 assert.equal(w.document.querySelector('.pref-legacy-archive'),null,'No legacy archive rendered when empty');
 const tab=label=>[...w.document.querySelectorAll('#pref-tabs button')].find(b=>b.textContent.startsWith(label)).click();
 tab('待确认');assert.match(w.document.getElementById('pref-content').textContent,/Candidate/);
 [...w.document.querySelectorAll('#pref-content button')].find(b=>b.textContent==='接受').click();await tick();await tick();
 assert.equal(state.items[1].status,'active');
 tab('本章节生效');
 const addPresetBtn=[...w.document.querySelectorAll('.pref-template-card button')][0];
 assert.equal(addPresetBtn.textContent,'一键添加');
 addPresetBtn.click();await tick();await tick();
 assert.equal([...w.document.querySelectorAll('.pref-template-card button')][0].textContent,'已添加');
 assert.equal([...w.document.querySelectorAll('.pref-template-card button')][0].disabled,true);
 w.document.getElementById('pref-add').click();assert.ok(w.document.getElementById('preference-editor').open);
 assert.equal(w.document.getElementById('pref-legacy-fields').hidden,true,'Legacy fields hidden for normal add');
 w.document.getElementById('pref-rule').value='Prefer direct statements';
 w.document.getElementById('pref-edit-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
 assert.equal(w.document.getElementById('preference-editor').open,false);
 const savePayload=JSON.parse(requests.at(-2).options.body);
 assert.equal(savePayload.item.scope,'section');
 assert.equal(savePayload.reason,'手动更新');
 w.document.getElementById('pref-history-btn').click();
 [...w.document.querySelectorAll('#pref-content button')].find(b=>b.textContent==='比较与恢复').click();await tick();
 assert.match(w.document.getElementById('pref-content').textContent,/- old/);
 const entry=w.renderEntry({agent:{context:{preferences:{version:'c'.repeat(40),items:[{...state.items[0],rule:'Historical rule'}]}}}});entry.querySelector('button').click();await tick();
 assert.match(w.document.getElementById('pref-content').textContent,/Historical rule/);
 assert.ok(requests.every(r=>r.options.headers['X-Draft-Preferences']==='1'));
 dom.window.close();console.log('PASS: simplified preference page, 3 tabs, presets, optional reason, hidden legacy fields, history and safe text rendering');
})().catch(e=>{dom.window.close();console.error(e);process.exitCode=1;});

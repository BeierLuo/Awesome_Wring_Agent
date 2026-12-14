const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
const dom=new JSDOM(fs.readFileSync(path.join(root,'ui/index.html'),'utf8'),{runScripts:'outside-only',url:'http://127.0.0.1:8769/',pretendToBeVisual:true});
const w=dom.window;w.confirm=()=>true;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
w.HTMLDialogElement.prototype.close=function(){this.open=false;};
let resizePreview;w.ResizeObserver=class{constructor(callback){this.callback=callback;}observe(target){if(target.id==='pdf-scroll')resizePreview=this.callback;}};
w.HTMLElement.prototype.scrollTo=function(){};
w.eval(`
var $=id=>document.getElementById(id),busy=false,latexCompiling=false,inputTimer;
var project={id:'one',latex:{main:'main.tex',sourceHash:'v1',hashes:{'main.tex':'abc'},files:[{path:'main.tex',editable:true,size:50}]}},sections=[];
var latexInfo={workspaceId:'one',compiled:{runId:'build1',sourceHash:'v1'},lastBuild:{ok:true}};
var latexOpenedFile=null,compileCount=0,requests=[],pendingInfo=null;
var selectedSection=0;sections=[{id:'abstract',title:'Abstract',source_file:'main.tex',text:'Original source',versions:[{id:'v1'}],format:'latex'}];
function selected(){return sections[selectedSection];} function active(){return selected();} var lastChatRender=null;function renderChat(options){lastChatRender={id:selected().id,latest:options?.latest};$('prompt').value=selected().input||'';}
var parkedSources=new Map();function hasSourceEdits(path){return (fileDirty()&&(!path||path===latexOpenedFile.path))||[...parkedSources].some(([p,v])=>v.base&&(!path||p===path));}
function fileDirty(){return latexOpenedFile&&$('latex-source').value!==latexOpenedFile.text;}
function renderLatexProject(){} function showLatexBuild(){} function renderSections(){} function setBusy(value){busy=value;renderLatexProject();}
function localStatus(){}
async function persist(){return true;}
async function loadProject(id){project={id,latex:{main:'main.tex',sourceHash:'v1',hashes:{'main.tex':'abc'},files:[{path:'main.tex',editable:true,size:50}]}};latexInfo=null;renderLatexProject();}
var pdfLinks=[{rect:[60,100,72,112],page:2,x:0.25,y:0.5},{rect:[75,100,100,112],url:'https://example.org/paper'}];
async function localAPI(url){requests.push(url);if(url.includes('/latex/selection-highlight?'))return {runId:latexInfo.compiled.runId,rects:[[1,10,12.5,2,1.5]]};if(url.includes('/latex/selection?'))return {sectionId:'abstract',path:'main.tex',start:0,end:15,text:'Original source',version:'v1'};if(url.includes('pdf-text'))return {links:pdfLinks,width:600,height:800,blocks:[[[['H',60,100,68,112],['i',68,100,72,112]]]]};if(url.includes('inverse-search'))return {path:'main.tex',line:1,column:0,sha256:'abc'};if(url.includes('pdf-info')){if(pendingInfo)return pendingInfo;return {pages:3,sizes:[[600,800],[600,800],[600,800]]};}return {path:'main.tex',text:'Original source',revision:1,sha256:'abc'};}
$('latex-file-save').onclick=async()=>{latexOpenedFile.text=$('latex-source').value;};
$('draft-edit').onclick=()=>{};
$('latex-compile').onclick=async()=>{compileCount++;latexInfo={workspaceId:project.id,compiled:{runId:'build2',sourceHash:'v1'},lastBuild:{ok:true}};showLatexBuild();};
`);
assert.equal(w.document.getElementById('workspace-topbar').hidden,true,'Uninitialized layout must not appear alongside the old workspace');
assert.equal(w.document.getElementById('workspace-tabs').hidden,true);
let previewWidth=800,previewHeight=600;
Object.defineProperty(w.document.getElementById('pdf-scroll'),'clientWidth',{get:()=>previewWidth});
Object.defineProperty(w.document.getElementById('pdf-scroll'),'clientHeight',{get:()=>previewHeight});
w.eval(fs.readFileSync(path.join(root,'ui/workspace-core.js'),'utf8'));w.eval('var W=WorkspaceCore;');
w.eval(['project-browser.js','latex-highlight.js','source-shortcuts.js','split-workspace.js'].map(file=>fs.readFileSync(path.join(root,'ui',file),'utf8')).join('\n'));
assert.ok(w.document.getElementById('conversation-toolbar').contains(w.document.getElementById('new-conversation')));
assert.ok(w.document.getElementById('conversation-toolbar').contains(w.document.getElementById('conversation-picker')));
assert.ok(w.document.getElementById('form').contains(w.document.getElementById('composer-model')));
assert.equal(w.document.getElementById('stop'),null);
const tick=()=>new Promise(r=>setTimeout(r,30));
(async()=>{
 await tick();const $=id=>w.document.getElementById(id);
 assert.equal($('workspace-topbar').hidden,false);assert.equal($('workspace-tabs').hidden,false);
 const rail=$('workspace-rail'),more=$('rail-more'),sidebarToggle=$('rail-sidebar');
 assert.equal(rail.hidden,false);
 for(const id of ['workspace-home','manage-projects','settings'])assert.ok(rail.contains($(id)));
 assert.ok($('conversation-mode').contains($('library-open')));
 assert.ok($('workspace-sidebar').contains($('project-picker')));
 assert.ok($('workspace-sidebar').contains($('save-indicator')));
 assert.ok(more.contains($('export'))&&more.contains($('language-switch')));
 sidebarToggle.click();assert.equal(sidebarToggle.getAttribute('aria-expanded'),'false');
 assert.ok(w.document.body.classList.contains('sidebar-collapsed'));
 sidebarToggle.click();assert.equal(sidebarToggle.getAttribute('aria-expanded'),'true');
 more.open=true;more.querySelector('summary').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert.equal(more.open,false);assert.equal(w.document.activeElement,more.querySelector('summary'));
 more.open=true;sidebarToggle.click();assert.equal(more.open,false);sidebarToggle.click();
 const sideGrip=$('sidebar-resize'),sidebar=$('workspace-sidebar');
 assert.ok(sideGrip);assert.equal(sideGrip.getAttribute('aria-controls'),sidebar.id);
 sidebar.getBoundingClientRect=()=>({width:210});
 let sideCaptured=false;sideGrip.setPointerCapture=()=>{sideCaptured=true;};sideGrip.hasPointerCapture=()=>sideCaptured;sideGrip.releasePointerCapture=()=>{sideCaptured=false;};
 sideGrip.onpointerdown({button:0,pointerId:1,clientX:210,preventDefault(){}});
 sideGrip.onpointermove({pointerId:1,clientX:300});await tick();
 sideGrip.onpointerup({pointerId:1});
 assert.equal(w.document.body.style.getPropertyValue('--sidebar-width'),'300px');
 assert.equal(w.localStorage.getItem('caret.sidebarWidth'),'300');
 assert.equal(w.document.body.classList.contains('resizing-sidebar'),false);
 sideGrip.onkeydown({key:'ArrowLeft',preventDefault(){}});assert.equal(sideGrip.getAttribute('aria-valuenow'),'290');
 sideGrip.ondblclick();assert.equal(w.localStorage.getItem('caret.sidebarWidth'),null);
 assert.equal(w.document.body.style.getPropertyValue('--sidebar-width'),'210px');

 let latestScroll=null;$('messages').scrollTo=options=>{latestScroll=options;};
 Object.defineProperty($('messages'),'scrollHeight',{value:4000});
 $('chat-latest').click();assert.equal(latestScroll.top,4000);assert.equal(latestScroll.behavior,'smooth');
 assert.equal($('chat-latest').type,'button','Jumping to latest must not submit the prompt');
 assert.equal($('pdf-pane').hidden,false);assert.equal($('pdf-pages').children.length,3);
 let textLayer=$('pdf-pages').querySelector('.pdf-text-layer');assert.ok(textLayer);
 assert.equal(textLayer.textContent,'Hi\n\n');assert.equal(textLayer.querySelector('.pdf-text-char').style.left,'10%');
 $('pdf-scroll').getBoundingClientRect=()=>({left:0,top:0,right:600,bottom:800});
 const [citation,external]=$('pdf-pages').firstElementChild.querySelectorAll('.pdf-link');
 assert.equal(citation.style.left,'10%');assert.equal(citation.style.top,'12.5%');
 assert.equal(external.href,'https://example.org/paper');assert.equal(external.target,'_blank');
 const destination=$('pdf-pages').children[1];
 destination.getBoundingClientRect=()=>({left:0,top:700,width:400,height:600});
 let linkScroll;$('pdf-scroll').scrollTo=options=>{linkScroll=options;};
 citation.click();
 assert.equal($('pdf-page-input').value,'2');assert.equal(linkScroll.top,990);
 citation.dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true}));
 assert.ok(!w.requests.some(url=>url.includes('inverse-search')));
 delete destination.getBoundingClientRect;$('pdf-page-input').value=1;
 w.Range.prototype.getClientRects=()=>[{left:60,top:100,right:72,bottom:112}];
 const copyRange=w.document.createRange();copyRange.selectNodeContents(textLayer);w.getSelection().removeAllRanges();w.getSelection().addRange(copyRange);
 $('pdf-scroll').dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true}));
 assert.equal($('pdf-edit-selection').hidden,false);
 const liveMarks=$('pdf-pages').querySelectorAll('.pdf-selection-mark');
 assert.equal(liveMarks.length,1,'Adjacent glyphs are painted as one continuous row');
 assert.equal(liveMarks[0].style.left,'10%');assert.ok(Math.abs(parseFloat(liveMarks[0].style.width)-2)<1e-9);
 let liveOverlay=liveMarks[0].parentElement;
 for(let i=0;i<3;i++){w.document.dispatchEvent(new w.Event('selectionchange'));await tick();}
 assert.equal($('pdf-pages').querySelector('.pdf-selection-layer'),liveOverlay,'Unchanged selection keeps its overlay');
 assert.equal(liveOverlay.firstElementChild,liveMarks[0],'Repeated selection events must not rebuild marks');

 assert.equal($('pdf-edit-selection').parentElement,w.document.body);
 assert.equal($('pdf-edit-selection').style.top,'52px');
 assert.ok(parseFloat($('pdf-edit-selection').style.left)>=8);
 w.Range.prototype.getClientRects=()=>[{left:580,top:2,right:598,bottom:16}];
 w.dispatchEvent(new w.Event('resize'));
 assert.equal($('pdf-edit-selection').style.top,'24px','Near the top edge, the action moves below the selection');
 assert.ok(parseFloat($('pdf-edit-selection').style.left)+166<=600);
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert.equal($('pdf-edit-selection').hidden,true);
 assert.ok(w.getSelection().isCollapsed);assert.equal($('pdf-pages').querySelector('.pdf-selection-layer'),null);
 w.Range.prototype.getClientRects=()=>[{left:60,top:100,right:72,bottom:112}];
 w.getSelection().addRange(copyRange);
 $('pdf-scroll').dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true}));
 const normalAPI=w.localAPI;let finishSelection;
 w.localAPI=url=>url.includes('/latex/selection?')?new Promise(resolve=>{finishSelection=resolve;}):normalAPI(url);
 $('pdf-edit-selection').click();
 $('pdf-scroll').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 finishSelection({sectionId:'abstract',path:'main.tex',start:0,end:15,text:'Original source',version:'v1'});await tick();
 assert.equal(w.sections[0].paragraphTarget,undefined);assert.equal($('pdf-edit-selection').disabled,false);
 w.localAPI=normalAPI;w.getSelection().addRange(copyRange);
 $('pdf-scroll').dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true}));
 liveOverlay=$('pdf-pages').querySelector('.pdf-selection-layer');
 const confirmedMark=liveOverlay.firstElementChild;

 w.eval("sections[0].input='Abstract draft';sections.push({id:'method',title:'Method',source_file:'main.tex',text:'Method text',versions:[{id:'m1'}],format:'latex'});selectedSection=1");
 $('prompt').value='Unsent Method question';
 // A feedback/card resize must not jump to the stale page-input value.
 const preview=$('pdf-scroll'),sheets=[...$('pdf-pages').children];
 const sheetHeight=()=>parseFloat($('pdf-pages').style.width)/100*(previewWidth-20)/.75;
 sheets.forEach((sheet,i)=>{sheet.getBoundingClientRect=()=>{const height=sheetHeight(),top=10+i*(height+12)-preview.scrollTop;return {top,bottom:top+height,height};};});
 preview.scrollTo=({top})=>{preview.scrollTop=top;};
 preview.scrollTop=10+sheetHeight()+12+150;
 $('pdf-page-input').value=1; // scroll events can lag behind text selection
 const readingPosition=preview.scrollTop;
 let promptFocusOptions;const originalFocus=$('prompt').focus.bind($('prompt'));
 $('prompt').focus=options=>{promptFocusOptions=options;originalFocus(options);};
 $('pdf-edit-selection').click();assert.equal($('pdf-feedback').hidden,true,'Selecting a passage must not show a transient progress banner');await tick();
 assert.equal($('pdf-feedback').hidden,true,'Successful selection must not show a transient success banner');resizePreview();await tick();
 assert.ok(Math.abs(preview.scrollTop-readingPosition)<.01,'Selecting a passage and resizing feedback must preserve the PDF position, not jump to the preceding page');
 assert.equal(promptFocusOptions?.preventScroll,true,'Composer focus must not scroll the document');
 const oldHeight=sheetHeight(),oldOffset=(preview.scrollTop-10-oldHeight-12)/oldHeight;
 previewHeight=500;resizePreview();await tick();
 assert.ok(Math.abs((preview.scrollTop-10-sheetHeight()-12)/sheetHeight()-oldOffset)<.001,'Automatic fitting preserves the same point within the visible page');
 sheets.forEach(sheet=>delete sheet.getBoundingClientRect);previewHeight=600;preview.scrollTop=0;
 $('prompt').focus=originalFocus;

 assert.equal($('pdf-pages').querySelector('.pdf-passage-layer'),liveOverlay,'Confirming the selected passage reuses the live overlay');
 assert.equal(liveOverlay.firstElementChild,confirmedMark,'Equivalent server coordinates preserve the original highlight nodes');
 assert.equal(w.selectedSection,0,'Selecting a PDF passage switches to its section conversation');
 assert.equal(w.lastChatRender.id,'abstract');assert.equal(w.lastChatRender.latest,true);
 assert.equal($('prompt').value,'Abstract draft','Restore the destination conversation input');
 assert.equal(w.sections[1].input,'Unsent Method question','Preserve the previous conversation input');
 assert.equal($('tab-assistant').getAttribute('aria-selected'),'true');

 assert.equal($('passage-target').hidden,false);assert.match($('passage-target').textContent,/Original source/);
 assert.equal(w.eval('W.selectionRequest(selected()).text'),'Original source');
 await tick();assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,1);
 $('prompt').focus();w.getSelection().removeAllRanges();w.eval('renderSections()');
 assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,1,'Focusing the composer retains the highlight');
 w.eval('selected().paragraphTarget=JSON.parse(JSON.stringify(selected().paragraphTarget))');
 $('latex-preview').click();await tick();
 assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,1,'Reloading PDF DOM restores saved coordinates');
 w.eval("W.commit(selected(),'Revised source','revision');renderSections()");
 assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,1,'Adoption retains the highlight on the existing PDF');
 w.eval("latexInfo.compiled.runId='highlight-build';showLatexBuild()");await tick();await tick();
 assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,1,'Recompiled PDF remaps the highlight');
 assert.equal(w.eval('selected().paragraphTarget.pdfHighlight.runId'),'highlight-build');
 w.eval("selected().text='Original source';selected().versions=[{id:'v1'}];latexInfo.compiled.runId='build1';showLatexBuild()");await tick();

 w.eval('renderSections()');assert.equal($('passage-target').hidden,false,'Selection survives ordinary renders');
 const escape=options=>$('prompt').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true,...options}));
 assert.equal(escape({isComposing:true}),true);
 const dialog=$('projects-dialog');dialog.open=true;assert.equal(escape(),true);dialog.open=false;
 assert.ok(w.sections[0].paragraphTarget);
 $('prompt').focus();$('prompt').value='Keep this draft';
 let savedTarget=true;const normalPersist=w.persist;
 w.persist=async()=>{savedTarget=!!w.sections[0].paragraphTarget;return true;};
 assert.equal(escape(),false);w.persist=normalPersist;await tick();
 assert.equal(savedTarget,false);assert.equal($('prompt').value,'Keep this draft');
 assert.equal($('passage-target').hidden,true);assert.equal($('pdf-pages').querySelectorAll('.pdf-passage-mark').length,0);
 assert.equal(escape(),true,'Esc with no selection keeps its default behavior');
 textLayer=$('pdf-pages').querySelector('.pdf-text-layer');copyRange.selectNodeContents(textLayer);w.getSelection().removeAllRanges();w.getSelection().addRange(copyRange);let copied;const copyEvent=new w.Event('copy',{bubbles:true,cancelable:true});Object.defineProperty(copyEvent,'clipboardData',{value:{setData:(type,text)=>{assert.equal(type,'text/plain');copied=text;}}});w.document.dispatchEvent(copyEvent);assert.equal(copied,'Hi\n\n');w.getSelection().removeAllRanges();
 assert.equal($('pdf-pages').children[0].style.aspectRatio,'600/800');
 assert.ok($('pdf-pages').querySelector('img').src.includes('workspaceId=one'));
 assert.equal(w.document.querySelector('main #workspace-tabs')!==null,true);
 assert.equal($('pdf-fit-page').getAttribute('aria-pressed'),'true');
 assert.ok(parseFloat($('pdf-pages').style.width)*previewWidth/100/(600/800)<=previewHeight-1.99,'Fit page must fit the available height');
 previewHeight=400;w.dispatchEvent(new w.Event('resize'));await tick();
 assert.ok(parseFloat($('pdf-pages').style.width)*previewWidth/100/(600/800)<=398.01,'Fit page must adapt to window resize');
 $('pdf-fit').click();
 $('pdf-zoom-in').click();assert.equal($('pdf-zoom-value').textContent,'110%');$('pdf-fit').click();assert.equal($('pdf-zoom-value').textContent,'100%');
 $('tab-source').click();await tick();assert.equal($('source-pane').hidden,false);assert.equal($('latex-source').value,'Original source');
 const fetchFile=w.localAPI;
 let fileReads=0;
 w.localAPI=async url=>{
   if(url.includes('/latex/file?')){
     fileReads++;return {path:'main.tex',text:'Updated by Assistant',sha256:'new-hash',revision:2};
   }
   return fetchFile(url);
 };
 w.project.latex.sourceHash='another-file-changed';
 await $('tab-source').onclick();
 assert.equal(fileReads,0,'An unrelated file change must not invalidate this editor');
 w.setBusy(true);w.project.latex.hashes['main.tex']='new-hash';w.setBusy(false);await tick();
 assert.equal(fileReads,1);
 assert.equal($('latex-source').value,'Updated by Assistant','Refresh a clean visible editor after adoption');
 $('latex-source').value='Hand edit';w.project.latex.hashes['main.tex']='abc';
 w.setBusy(true);w.setBusy(false);await tick();
 assert.equal($('latex-source').value,'Hand edit');assert.equal(fileReads,1);
 $('latex-source').value=w.latexOpenedFile.text;w.project.latex.sourceHash='v1';w.localAPI=fetchFile;
 await $('tab-source').onclick();
 const pageImage=$('pdf-pages').querySelector('img');
 pageImage.getBoundingClientRect=()=>({left:10,top:20,width:300,height:400});
 textLayer.querySelector('.pdf-text-char').dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true,clientX:160,clientY:220}));await tick();
 assert.equal($('source-pane').hidden,false);assert.equal($('latex-source').selectionStart,0);assert.equal($('latex-source').selectionEnd,'Original source'.length);
 const inverseUrl=new URL(w.requests.find(url=>url.includes('inverse-search')),w.location.href);
 assert.equal(inverseUrl.searchParams.get('x'),'300');assert.equal(inverseUrl.searchParams.get('y'),'400');assert.equal(inverseUrl.searchParams.get('page'),'1');assert.equal(inverseUrl.searchParams.get('v'),'build1');
 const editor=$('latex-source');
 const doubleClick=async()=>{pageImage.dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true,clientX:160,clientY:220}));await tick();};
 const selection=()=>editor.value.slice(editor.selectionStart,editor.selectionEnd);
 const originalAPIForJump=w.localAPI;
 let target={path:'main.tex',line:3,sha256:'abc'};
 w.localAPI=async url=>url.includes('inverse-search')?target:url.includes('path=other.tex')?{path:'other.tex',text:'Heading\nIncluded source',sha256:'other'}:originalAPIForJump(url);
 w.latexOpenedFile.text='Intro\r\nBefore\r\nTarget\r\nAfter\r\nEnd';
 editor.value='Added\nIntro\nBefore\nTarget\nAfter\nRevised end';editor.dispatchEvent(new w.Event('input'));
 await doubleClick();
 assert.equal(selection(),'Target');assert.equal(editor.selectionStart,editor.value.indexOf('Target'));
 {
 // Use viewport-relative line geometry, not offsetTop (which may use another offset parent).
 const originalRects=w.Element.prototype.getClientRects,originalBounds=w.Element.prototype.getBoundingClientRect;
 const originalFocus=editor.focus;
 let measured=false,focusOptions;
 editor.style.fontVariantLigatures='none';editor.style.lineHeight='22px';
 Object.defineProperty(editor,'clientHeight',{value:200,configurable:true});
 editor.focus=options=>{focusOptions=options;};
 w.Element.prototype.getClientRects=function(){
   if(this.parentElement?.style.position==='fixed'&&this.parentElement.style.visibility==='hidden'){
     measured=true;assert.equal(this.parentElement.style.fontVariantLigatures,'none');
     assert.equal(this.textContent,editor.value.slice(editor.selectionStart));
     return [{top:740}];
   }
   return originalRects.call(this);
 };
 w.Element.prototype.getBoundingClientRect=function(){
   if(this.style?.position==='fixed'&&this.style.visibility==='hidden')return {top:40};
   return originalBounds.call(this);
 };
 await doubleClick();
 assert.ok(measured);assert.equal(focusOptions.preventScroll,true);
 assert.equal(editor.scrollTop,611,'Center the first visual row of the target using local geometry');
 assert.equal(editor.parentElement.querySelector('.tex-color-layer').scrollTop,611);
 w.Element.prototype.getClientRects=originalRects;w.Element.prototype.getBoundingClientRect=originalBounds;editor.focus=originalFocus;
 }

 assert.match($('latex-file-status').textContent,/main\.tex · 4$/);
 assert.equal($('latex-file-save').disabled,false);assert.equal(w.compileCount,0);
 editor.value=editor.value.replace('Target\n','');await doubleClick();
 assert.match($('latex-file-status').textContent,/近似位置/);assert.equal(selection(),'After');
 // Use the actual compiled text when a save and further edits followed the build.
 target={...target,line:2,compiledText:'Before\nTarget\nAfter'};
 w.project.latex.sourceHash='saved-after-build';
 editor.value='Added\nIntro\nBefore\nTarget\nAfter\nEnd';
 await doubleClick();assert.equal(selection(),'Target');assert.match($('latex-file-status').textContent,/ · 4$/);
 w.project.latex.sourceHash='v1';
 target={path:'other.tex',line:2,sha256:'other'};
 const kept=editor.value;
 await doubleClick();
 assert.equal(w.latexOpenedFile.path,'other.tex');assert.equal(selection(),'Included source');
 assert.equal(w.parkedSources.get('main.tex').value,kept);
 target={path:'main.tex',line:1,sha256:'wrong'};
 await doubleClick();assert.match($('pdf-feedback').textContent,/重新编译/);assert.equal(editor.value,kept);
 // Read a figure without losing the table draft or replacing the compiled manuscript.
 {
 const table='tables/results.tex',figure='figures/calibration.pdf',plot='figures/example.png';
 w.project.latex.files=[...w.project.latex.files,{path:table,editable:true,size:32},{path:figure,size:240},{path:plot,size:80}];
 w.project.latex.hashes[table]='table';
 w.localAPI=async url=>{
   const params=new URL(url,w.location.href).searchParams;
   if(url.includes('/latex/asset?'))return {size:240,pages:2};
   if(params.get('path')===table)return {path:table,text:'First row',sha256:'table'};
   return originalAPIForJump(url);
 };
 w.renderSections();
 const row=path=>$('project-tree').querySelector('[data-file-path="'+path+'"]');
 await row(table).onclick();
 editor.value='Revised table row';editor.dispatchEvent(new w.Event('input'));editor.setSelectionRange(2,8,'backward');editor.scrollTop=87;
 await row(figure).onclick();assert.equal($('source-fields').hidden,true);
 assert.equal($('asset-page').textContent,'1 / 2');$('asset-next').click();
 assert.match($('asset-view').firstChild.src,/page=2$/);
 await row(plot).onclick();assert.equal($('asset-view').firstChild.alt,plot);
 await row('main.tex').onclick();assert.equal(editor.value,kept);
 assert.ok(row(table).classList.contains('unsaved'));
 await row(table).onclick();assert.equal(editor.value,'Revised table row');assert.equal(editor.selectionStart,2);
 assert.equal(editor.selectionEnd,8);assert.equal(editor.selectionDirection,'backward');assert.equal(editor.scrollTop,87);
 assert.equal(row(table).closest('details').open,true);assert.equal($('pdf-pages').querySelector('img'),pageImage);
 assert.equal(w.compileCount,0);
 const originalSave=$('latex-file-save').onclick,originalCompile=$('pdf-recompile').onclick,saves=[];
 let builds=0;$('latex-file-save').onclick=async()=>{saves.push(w.latexOpenedFile.path);await originalSave();};
 $('pdf-recompile').onclick=async()=>{builds++;};
 await row(plot).onclick();
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'s',metaKey:true,bubbles:true,cancelable:true}));await tick();
 assert.deepEqual(saves,[table,'main.tex']);assert.equal(builds,1);assert.equal($('asset-view').firstChild.alt,plot);
 $('latex-file-save').onclick=originalSave;$('pdf-recompile').onclick=originalCompile;
 await row('main.tex').onclick();
 w.localAPI=originalAPIForJump;
 }
 const slash=(extra={})=>editor.dispatchEvent(new w.KeyboardEvent('keydown',{key:'/',metaKey:true,bubbles:true,cancelable:true,...extra}));
 const sample='  First\n\tSecond\nThird';
 editor.value=sample;editor.focus();editor.setSelectionRange(0,sample.indexOf('Third'),'backward');
 assert.equal(slash(),false);assert.equal(editor.value,'  % First\n\t% Second\nThird');
 assert.equal(editor.selectionDirection,'backward');
 slash();assert.equal(editor.value,sample);assert.equal(editor.selectionEnd,sample.indexOf('Third'));
 editor.setSelectionRange(4,4);slash({metaKey:false,ctrlKey:true});
 assert.equal(editor.value,'  % First\n\tSecond\nThird');assert.equal(editor.selectionStart,6);
 slash();assert.equal(editor.value,sample);assert.equal(editor.selectionStart,4);
 for(const extra of [{isComposing:true},{shiftKey:true},{altKey:true},{metaKey:false},{metaKey:true,ctrlKey:true}])
   assert.equal(slash(extra),true);
 assert.equal(editor.value,sample);
 const press=(element,key,extra={})=>element.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
 const cmd=(key,extra={})=>press(editor,key,{metaKey:true,...extra});
 const setDraft=(value,start,end=start,direction='none')=>{
   editor.value=value;editor.focus();editor.setSelectionRange(start,end,direction);
   editor.dispatchEvent(new w.Event('input',{bubbles:true}));
 };
 setDraft('one\n two\nthree',0,9,'backward');
 assert.equal(press(editor,'Tab'),false);assert.equal(editor.value,'  one\n   two\nthree');
 assert.equal(press(editor,'Tab',{shiftKey:true}),false);
 assert.equal(editor.value,'one\n two\nthree');assert.equal(editor.selectionEnd,9);assert.equal(editor.selectionDirection,'backward');
 setDraft('\tfirst\n second\nlast',0,15);
 press(editor,'Tab',{shiftKey:true});assert.equal(editor.value,'first\nsecond\nlast');
 setDraft('one\n\nlast',4);
 cmd('d');assert.equal(editor.value,'one\nlast');assert.equal(editor.selectionStart,4);
 cmd('d');assert.equal(editor.value,'one');cmd('d');assert.equal(editor.value,'');cmd('d');assert.equal(editor.value,'');
 setDraft('😀 draft',3,8);cmd('b');assert.equal(editor.value,'😀 \\textbf{draft}');assert.equal(selection(),'draft');
 cmd('i',{isComposing:true});assert.equal(selection(),'draft');
 cmd('i',{metaKey:false,ctrlKey:true});assert.equal(editor.value,'😀 \\textbf{\\textit{draft}}');
 setDraft('x',1);cmd('b');assert.equal(editor.value,'x\\textbf{}');assert.equal(editor.selectionStart,9);
 assert.equal(press(editor,'Tab'),true,'Tab can leave the editor with a collapsed selection');
 const term=$('source-find-query'),repl=$('source-find-replacement'),bar=$('source-find');
 const type=(input,value)=>{input.value=value;input.dispatchEvent(new w.Event('input',{bubbles:true}));};
 setDraft('A foo B foo C foo',2,5);cmd('f');
 assert.equal(bar.hidden,false);assert.equal(term.value,'foo');assert.equal(w.document.activeElement,term);
 assert.equal($('source-find-count').textContent,'1 / 3');
 press(term,'Enter');assert.equal(editor.selectionStart,8);
 press(term,'Enter',{shiftKey:true});assert.equal(editor.selectionStart,2);
 $('source-find-prev').click();assert.equal(editor.selectionStart,14);
 $('source-find-next').click();assert.equal(editor.selectionStart,2);
 repl.value='$&\\cite{x}';press(repl,'Enter',{isComposing:true});assert.equal(editor.value,'A foo B foo C foo');
 $('source-find-one').click();assert.equal(editor.value,'A $&\\cite{x} B foo C foo');assert.equal(selection(),'foo');
 repl.value='';$('source-find-all').click();assert.equal(editor.value,'A $&\\cite{x} B  C ');
 assert.equal($('source-find-count').textContent,'无匹配');assert.equal($('source-find-all').disabled,true);
 type(term,'');assert.equal($('source-find-next').disabled,true);
 type(term,'$&');assert.equal(selection(),'$&');assert.equal($('source-find-count').textContent,'1 / 1');
 assert.equal(press(term,'Escape'),false);assert.equal(bar.hidden,true);assert.equal(w.document.activeElement,editor);
 assert.equal(cmd('f',{isComposing:true}),true);assert.equal(bar.hidden,true);
 assert.equal(press($('prompt'),'b',{metaKey:true}),true);assert.equal(w.compileCount,0);
 cmd('f');$('tab-assistant').click();assert.equal(bar.hidden,true);$('tab-source').click();
 // Exercise the actual editor and its keyboard handler against the colored layer.
 const colors=editor.parentElement.querySelector('.tex-color-layer');
 const colored=kind=>[...colors.querySelectorAll('.tex-'+kind)].map(el=>el.textContent);
 const table='\\begin{tabular}\n  \\textbf{EQUAL} & 59.7\\% \\\\% row end\n% \\vspace{-1em}\n\\end{tabular}\n';
 setDraft(table,table.indexOf('EQUAL'));
 assert.equal(colors.textContent,table);assert.equal(colors.getAttribute('aria-hidden'),'true');
 assert.deepEqual(colored('comment'),['% row end','% \\vspace{-1em}']);
 assert.deepEqual(colored('command'),['\\begin','\\textbf','\\%','\\\\','\\end']);
 assert.deepEqual(colored('environment'),['tabular','tabular']);assert.deepEqual(colored('symbol'),['&']);
 const firstLine=colors.firstChild,lastLine=colors.lastChild,originalCaret=editor.selectionStart;
 cmd('/');assert.match(colored('comment')[0],/^% \\textbf/);
 assert.equal(colors.textContent,editor.value);assert.equal(colors.firstChild,firstLine);assert.equal(colors.lastChild,lastLine);
 cmd('/');assert.equal(editor.value,table);assert.equal(editor.selectionStart,originalCaret);
 const literal='\\verb|%&| $x_i^2$\n\\begin{verbatim}\n% \\alpha\n\\end{verbatim}\n\\begin{comment}\n\\label{x}\n\\end{comment}\n<img src=x> 中文😀';
 setDraft(literal,0);assert.deepEqual(colored('comment'),['\\label{x}']);assert.deepEqual(colored('symbol'),['$','_','^','$']);
 assert.equal(colors.querySelector('img'),null);assert.equal(colors.textContent,literal);
 setDraft(literal.replace('\\begin{verbatim}','text'),0);assert.equal(colored('comment')[0],'% \\alpha');
 const longComment='% '+('很长的段落 \\cite{abc} text '.repeat(200));
 setDraft(longComment+'\n\n',15,25,'backward');assert.deepEqual(colored('comment'),[longComment]);
 assert.equal(colors.textContent,editor.value);assert.equal(editor.selectionDirection,'backward');
 Object.defineProperty(editor,'clientWidth',{value:404,configurable:true});
 Object.defineProperty(editor,'clientHeight',{value:200,configurable:true});
 editor.scrollTop=150;editor.scrollLeft=2;editor.dispatchEvent(new w.Event('scroll'));
 assert.equal(colors.style.width,'404px');assert.equal(colors.style.height,'200px');
 assert.equal(colors.scrollTop,150);assert.equal(colors.scrollLeft,2);
 const styleMutations=[];
 const styleObserver=new w.MutationObserver(records=>styleMutations.push(...records));
 styleObserver.observe(colors,{attributes:true,attributeFilter:['style']});
 for(let i=0;i<50;i++){editor.scrollTop=i;editor.dispatchEvent(new w.Event('scroll'));}
 await tick();styleObserver.disconnect();
 assert.equal(styleMutations.length,0,'Scrolling must not invalidate the highlight layer dimensions');

 editor.dispatchEvent(new w.Event('compositionstart'));assert.ok(editor.parentElement.classList.contains('tex-composing'));
 editor.dispatchEvent(new w.Event('compositionend'));assert.ok(!editor.parentElement.classList.contains('tex-composing'));
 w.latexOpenedFile.path='notes.txt';editor.dispatchEvent(new w.Event('input'));
 assert.equal(colors.textContent,'');assert.ok(!editor.parentElement.classList.contains('tex-colored'));
 w.latexOpenedFile.path='main.tex';editor.dispatchEvent(new w.Event('input'));assert.equal(colors.textContent,editor.value);
 editor.value='Unsaved edit';editor.dispatchEvent(new w.Event('input'));
 $('tab-assistant').click();$('tab-source').click();assert.equal(editor.value,'Unsaved edit');
 await $('pdf-recompile').onclick();assert.equal(w.compileCount,0);assert.equal($('pdf-feedback').hidden,false);
 await $('latex-file-save').onclick();await $('pdf-recompile').onclick();await tick();assert.equal(w.compileCount,1);assert.ok($('pdf-pages').querySelector('img').src.includes('build2'));
 w.eval("latexInfo.lastBuild={ok:false,error:'Failed build'};showLatexBuild();");
 assert.equal($('pdf-pane').dataset.buildState,'failed');assert.equal($('pdf-pages').children.length,3);
 const originalFixAPI=w.localAPI;
 w.localStatus=()=>{};
 const repairCalls=[];
 const patch={path:'main.tex',sha256:'abc',old_text:editor.value,new_text:'Repaired source'};
 w.latexRequest=async(action,payload)=>{
   repairCalls.push([action,payload]);
   if(action==='diagnose-fix')return {source:'local',aiAvailable:false,patches:[patch],errors:[]};
   return {state:{sourceHash:'fixed',hashes:{'main.tex':'fixed-sha'}},applied:['main.tex']};
 };
 w.reconcileLatexState=state=>Object.assign(w.project.latex,state);
 w.localAPI=async url=>url.startsWith('/api/latex/file?')
   ? {path:'main.tex',text:patch.new_text,sha256:'fixed-sha'}
   : originalFixAPI(url);
 $('pdf-fix-compile').click();await tick();
 assert.equal($('compile-fix-dialog').open,true);
 assert.equal($('compile-fix-ai').hidden,true);
 editor.value='Unsaved during repair';
 await $('compile-fix-apply').onclick();
 assert.equal(repairCalls.length,1);
 editor.value=patch.old_text;
 await $('compile-fix-apply').onclick();await tick();
 assert.equal(repairCalls[1][0],'apply-fix');
 assert.equal(repairCalls[1][1].patches[0],patch);
 assert.equal(editor.value,patch.new_text,$('compile-fix-status').textContent+' / '+$('latex-file-status').textContent+' / '+w.document.body.className);
 assert.equal($('compile-fix-dialog').open,false);
 assert.equal(w.compileCount,2);
 w.localAPI=originalFixAPI;
 $('pdf-toggle').click();assert.equal($('pdf-pane').hidden,true);$('pdf-toggle').click();assert.equal($('pdf-pane').hidden,false);
 // Cmd+S saves dirty source first, recompiles once, and never submits chat.
 const cmdS=(extra={})=>{const e=new w.KeyboardEvent('keydown',{key:'s',metaKey:true,bubbles:true,cancelable:true,...extra});$('latex-source').dispatchEvent(e);return e;};
 const realSave=$('latex-file-save').onclick,realCompile=$('pdf-recompile').onclick;
 const actions=[];let finishSave;
 $('latex-file-save').onclick=async()=>{actions.push('save');await new Promise(resolve=>finishSave=resolve);w.latexOpenedFile.text=$('latex-source').value;return true;};
 $('pdf-recompile').onclick=async()=>{actions.push('compile');};
 $('latex-source').value='Shortcut source edit';
 assert.equal(cmdS().defaultPrevented,true);cmdS();cmdS({repeat:true});
 assert.deepEqual(actions,['save']);finishSave();await tick();assert.deepEqual(actions,['save','compile']);
 cmdS();await tick();assert.deepEqual(actions,['save','compile','compile'],'Clean source compiles directly');
 $('latex-source').value='Save will fail';$('latex-file-save').onclick=async()=>{actions.push('failed-save');return false;};
 cmdS();await tick();assert.equal(actions.at(-1),'failed-save');assert.equal($('latex-source').value,'Save will fail');
 const actionCount=actions.length;w.busy=true;cmdS();w.busy=false;w.latexCompiling=true;cmdS();w.latexCompiling=false;
 cmdS({isComposing:true});cmdS({keyCode:229});cmdS({repeat:true});cmdS({shiftKey:true});cmdS({metaKey:false});await tick();assert.equal(actions.length,actionCount);
 $('dialog').setAttribute('open','');cmdS();await tick();assert.equal(actions.length,actionCount);$('dialog').removeAttribute('open');
 // A project change during the awaited save must not compile the new project.
 $('latex-file-save').onclick=async()=>{w.project.id='changed-during-save';w.latexOpenedFile.text=$('latex-source').value;return true;};
 cmdS();await tick();assert.equal(actions.length,actionCount);w.project.id='one';
 $('latex-file-save').onclick=realSave;$('pdf-recompile').onclick=realCompile;
 // A compile in another tab can replace the PDF while lazy pages still load.
 // Recover the latest preview without reloading/discarding the source editor.
 const originalAPI=w.localAPI;let recoveryChecks=0;
 w.localAPI=async url=>{
   if(url.startsWith('/api/latex/info?')){recoveryChecks++;return {compiled:{runId:'fresh-build',sourceHash:'v1'},lastBuild:{ok:true}};}
   if(url.includes('pdf-text')&&url.includes('outdated'))throw new Error('PDF 已更新，请等待预览刷新后重试');
   return originalAPI(url);
 };
 $('latex-source').value='Keep my current edit';
 w.eval("latexInfo.compiled.runId='outdated';showLatexBuild();");await tick();
 await new Promise(r=>setTimeout(r,1150));
 assert.ok($('pdf-pages').querySelector('img').src.includes('fresh-build'));
 assert.equal($('pdf-pages').querySelectorAll('.pdf-text-layer').length,3);
 assert.equal($('latex-source').value,'Keep my current edit');
 assert.equal(recoveryChecks,1,'Concurrent failures should share the version refresh');
 assert.equal($('pdf-feedback').hidden,true);
 // A brief connection failure on an unchanged build should retry the text.
 let textAttempts=0;
 w.localAPI=async url=>{
   if(url.startsWith('/api/latex/info?'))return {compiled:{runId:'retry-build',sourceHash:'v1'},lastBuild:{ok:true}};
   if(url.includes('pdf-text')&&new URL(url,w.location.href).searchParams.get('page')==='1'&&textAttempts++===0)throw new Error('Temporary connection failure');
   return originalAPI(url);
 };
 w.eval("latexInfo.compiled.runId='retry-build';showLatexBuild();");await tick();
 await new Promise(r=>setTimeout(r,1150));
 assert.equal(textAttempts,2);assert.equal($('pdf-pages').querySelectorAll('.pdf-text-layer').length,3);
 w.localAPI=originalAPI;$('latex-source').value=w.latexOpenedFile.text;
 // Remote pages combine image/text, cap concurrency, and reuse exact-version
 // data when a preview is reopened; a new build must fetch fresh data.
 const bundles=[],pendingBundles=[];w.DraftRemote=true;
 w.localAPI=async url=>{
   if(url.startsWith('/api/remote/pdf-page?')){bundles.push(url);return new Promise(resolve=>pendingBundles.push(resolve));}
   return originalAPI(url);
 };
 const bundled={links:w.pdfLinks,width:600,height:800,blocks:[[[['H',60,100,68,112]]]],image:'iVBORw0KGgo='};
 w.eval("latexInfo.compiled.runId='remote1';showLatexBuild();");await tick();
 assert.equal(bundles.length,2,'Only two remote pages may load concurrently');
 assert.equal(new URL(bundles[0],w.location.href).searchParams.get('page'),'1');
 pendingBundles.splice(0).forEach(resolve=>resolve(bundled));await tick();assert.equal(bundles.length,3);
 pendingBundles.splice(0).forEach(resolve=>resolve(bundled));await tick();
 assert.equal($('pdf-pages').querySelectorAll('.pdf-text-layer').length,3);
 assert.equal($('pdf-pages').querySelectorAll('.pdf-link').length,6);
 assert.ok($('pdf-pages').querySelector('img').src.startsWith('data:image/png;base64,'));
 $('latex-preview').click();await tick();assert.equal(bundles.length,3,'Reopening the same build uses memory cache');
 w.eval("latexInfo.compiled.runId='remote2';showLatexBuild();");await tick();assert.equal(bundles.length,5);
 pendingBundles.splice(0).forEach(resolve=>resolve({...bundled}));await tick();
 pendingBundles.splice(0).forEach(resolve=>resolve({...bundled}));await tick();
 w.DraftRemote=false;w.localAPI=originalAPI;
 // A response from a previous project must never replace the newly selected project.
 let finish;w.pendingInfo=new Promise(r=>finish=r);
 w.eval("latexInfo.compiled.runId='build3';showLatexBuild();");await tick();await w.loadProject('two');
 finish({pages:7});await tick();assert.equal($('pdf-pages').children.length,0);assert.equal($('pdf-empty').hidden,false);
 // Unsaved files cannot be silently discarded on project switch.
 w.pendingInfo=null;$('tab-source').click();await tick();$('latex-source').value='Keep this';w.confirm=()=>false;
 await w.loadProject('three');assert.equal(w.project.id,'two');assert.equal($('latex-source').value,'Keep this');
 // Plan A layout: Agent rules in left rail, New project beside project picker, reload/backup in More menu, and Paper files drawer.
 assert.equal($('agent-files-open').parentElement,$('workspace-rail'),'Agent rules button lives in the left workspace rail');
 assert.equal($('new').parentElement,$('workspace-project'),'New project button lives beside project picker');
 assert.equal($('delete-project').parentElement,$('workspace-project'),'Delete project button lives beside project picker');
 assert.equal($('reload-project').parentElement,$('rail-actions'),'Reload project lives in More menu');
 assert.equal($('backup').parentElement,$('rail-actions'),'Export backup lives in More menu');
 assert.equal(w.document.querySelector('#rail-actions .import-label')!==null,true,'Import backup lives in More menu');
 assert.equal(w.document.querySelector('#workspace-tools > summary').textContent,'论文文件','Bottom drawer focuses on Paper files');
 assert.equal(w.document.body.classList.contains('theme-claude'),true,'Claude theme is enabled by default');
 $('theme-toggle').click();
 assert.equal(w.document.body.classList.contains('theme-claude'),false,'Theme toggle switches to Classic theme');
 $('theme-toggle').click();
 assert.equal(w.document.body.classList.contains('theme-claude'),true,'Theme toggle switches back to Claude theme');
 // Clicking outside an open modal dialog closes it, while inside clicks and canceled guards keep it open.
 {
  const modal=$('projects-dialog');
  modal.open=true;modal.close=()=>{modal.open=false;};
  modal.getBoundingClientRect=()=>({left:100,top:100,right:500,bottom:400,width:400,height:300});
  modal.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,button:0,clientX:200,clientY:200}));
  modal.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1,clientX:20,clientY:20}));
  assert.equal(modal.open,true,'Dragging from inside to outside must not close the dialog');
  modal.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,button:0,clientX:200,clientY:200}));
  modal.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1,clientX:200,clientY:200}));
  assert.equal(modal.open,true,'Clicking inside the dialog must not close it');
  let blocked=true;
  const guard=e=>{if(blocked)e.preventDefault();};
  modal.addEventListener('cancel',guard);
  modal.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,button:0,clientX:20,clientY:20}));
  modal.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1,clientX:20,clientY:20}));
  assert.equal(modal.open,true,'Backdrop click must respect cancel guard');
  blocked=false;modal.removeEventListener('cancel',guard);
  modal.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,button:0,clientX:20,clientY:20}));
  modal.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1,clientX:20,clientY:20}));
  assert.equal(modal.open,false,'Backdrop click closes an unguarded open dialog');
 }
 // File tree supports upload button, inline rename, and non-main delete controls.
 {
  const uploadBtn=$('project-upload-btn');
  assert.ok(uploadBtn,'File tree upload button is present');
  const tree=$('project-tree');
  const fileRow=tree.querySelector('[data-file-path="main.tex"]');
  assert.ok(fileRow,'main.tex row exists in project tree');
  const mainItem=fileRow.closest('.file-item');
  assert.ok(mainItem&&mainItem.querySelector('.file-rename-btn'),'main.tex has inline rename button');
  assert.equal(mainItem.querySelector('.file-delete-btn'),null,'Active main.tex does not expose delete button');
  mainItem.querySelector('.file-rename-btn').click();
  const input=mainItem.querySelector('.file-rename-input');
  assert.ok(input&&input.value==='main.tex','Clicking rename opens inline input with basename');
  input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(mainItem.querySelector('.file-rename-input'),null,'Escape closes inline rename input');
 }
 // Compile fix button is hidden when build succeeds and shown when build fails.
 {
  const fixBtn=$('pdf-fix-compile');
  assert.ok(fixBtn,'Compile fix button exists in PDF toolbar');
  w.eval("latexInfo={workspaceId:project.id,lastBuild:{ok:false,error:'fail',log:'! Undefined'},compiled:null};showLatexBuild();");
  assert.equal(fixBtn.hidden,false,'Compile fix button becomes visible on failed build');
  w.eval("latexInfo={workspaceId:project.id,lastBuild:{ok:true},compiled:null};showLatexBuild();");
  assert.equal(fixBtn.hidden,true,'Compile fix button hides on successful build');
 }
 dom.window.close();console.log('PASS: split preview, zoom, source tabs, save guard, refreshed builds, failed builds, and project response isolation');
})().catch(e=>{dom.window.close();console.error(e);process.exitCode=1;});

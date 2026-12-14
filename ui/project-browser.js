'use strict';

function bindProjectBrowser(openFile,ops={}){
  const nav=$('project-nav'),tree=$('project-tree'),outline=$('sections-panel');
  let view='files',workspace=null,manifest=null,skipped=null,buttons=new Map(),asset=null,assetVersion=0,renamingPath=null;
  const key=file=>(file.archived?'zip:':'file:')+file.path;
  const editable=file=>file.editable&&file.size<=2*1024*1024;
  const fileBusy=()=>busy||(typeof loadingFile!=='undefined'&&loadingFile);
  const toolbar=document.createElement('div');
  toolbar.className='tree-toolbar';
  const uploadBtn=document.createElement('button');
  uploadBtn.type='button';uploadBtn.id='project-upload-btn';uploadBtn.textContent='+ 添加文件';
  const uploadHint=document.createElement('span');
  uploadHint.className='tree-drop-hint';uploadHint.textContent='可拖入文件或文件夹项';
  const uploadInput=document.createElement('input');
  uploadInput.type='file';uploadInput.id='project-upload-input';uploadInput.multiple=true;uploadInput.hidden=true;
  toolbar.append(uploadBtn,uploadHint,uploadInput);
  if(tree&&nav)nav.insertBefore(toolbar,tree);
  uploadBtn.onclick=()=>{if(!fileBusy()&&project?.latex)uploadInput.click();};
  uploadInput.onchange=async()=>{
    const files=[...uploadInput.files];uploadInput.value='';
    if(files.length&&ops.onUpload)await ops.onUpload(files,'');
  };
  function show(viewName){
    view=viewName;
    tree.hidden=view!=='files';toolbar.hidden=view!=='files';outline.hidden=!!project?.latex&&view!=='outline';
    $('nav-files').setAttribute('aria-pressed',String(view==='files'));
    $('nav-outline').setAttribute('aria-pressed',String(view==='outline'));
  }
  $('nav-files').onclick=()=>show('files');$('nav-outline').onclick=()=>show('outline');

  function startRename(file,item,row,actions){
    if(renamingPath||fileBusy()||file.archived||!ops.onRename)return;
    renamingPath=file.path;
    const parts=file.path.split('/'),base=parts.pop(),dir=parts.join('/');
    const form=document.createElement('span');form.className='file-rename-form';
    const input=document.createElement('input');input.type='text';input.className='file-rename-input';input.value=base;
    const ok=document.createElement('button');ok.type='button';ok.className='file-action-btn file-rename-ok';ok.textContent='✓';ok.title='确认重命名';
    const cancelBtn=document.createElement('button');cancelBtn.type='button';cancelBtn.className='file-action-btn file-rename-cancel';cancelBtn.textContent='✕';cancelBtn.title='取消';
    let done=false;
    const cleanup=()=>{if(done)return;done=true;renamingPath=null;form.remove();row.hidden=false;if(actions)actions.hidden=false;};
    const commit=async()=>{
      if(done)return;
      const raw=input.value.trim();
      if(!raw||raw===base){cleanup();return;}
      const newPath=raw.includes('/')?raw:(dir?dir+'/'+raw:raw);
      cleanup();
      await ops.onRename(file.path,newPath);
    };
    ok.onmousedown=e=>e.preventDefault();
    cancelBtn.onmousedown=e=>e.preventDefault();
    ok.onclick=e=>{e.stopPropagation();commit();};
    cancelBtn.onclick=e=>{e.stopPropagation();cleanup();};
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();commit();}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cleanup();}
    };
    input.onblur=()=>{setTimeout(()=>{if(!done)cleanup();},0);};
    row.hidden=true;if(actions)actions.hidden=true;
    form.append(input,ok,cancelBtn);item.append(form);
    input.focus();
    const dot=base.lastIndexOf('.');
    input.setSelectionRange(0,dot>0?dot:base.length);
  }

  function branches(parent,files){
    const root={dirs:new Map(),files:[]};
    for(const file of files){
      const parts=file.path.split('/');let dir=root;
      for(const name of parts.slice(0,-1)){
        if(!dir.dirs.has(name))dir.dirs.set(name,{dirs:new Map(),files:[]});
        dir=dir.dirs.get(name);
      }
      dir.files.push(file);
    }
    function append(el,dir){
      for(const name of [...dir.dirs.keys()].sort()){
        const group=document.createElement('details'),label=document.createElement('summary');
        label.textContent=name;group.append(label);el.append(group);append(group,dir.dirs.get(name));
      }
      for(const file of dir.files.sort((a,b)=>a.path.localeCompare(b.path))){
        const item=document.createElement('div');item.className='file-item';
        const row=document.createElement('button');
        row.type='button';row.className='file-row';row.textContent=file.path.split('/').pop();
        row.title=file.path;row.dataset.filePath=file.path;
        row.onclick=()=>openFile(file);buttons.set(key(file),row);item.append(row);
        if(!file.archived&&(ops.onRename||ops.onDelete)){
          const actions=document.createElement('span');actions.className='file-actions';
          if(ops.onRename){
            const renameBtn=document.createElement('button');
            renameBtn.type='button';renameBtn.className='file-action-btn file-rename-btn';
            renameBtn.textContent='✎';renameBtn.title='重命名';renameBtn.setAttribute('aria-label','重命名');
            renameBtn.onclick=e=>{e.stopPropagation();startRename(file,item,row,actions);};
            actions.append(renameBtn);
          }
          if(ops.onDelete&&file.path!==project?.latex?.main){
            const delBtn=document.createElement('button');
            delBtn.type='button';delBtn.className='file-action-btn file-delete-btn';
            delBtn.textContent='×';delBtn.title='删除文件';delBtn.setAttribute('aria-label','删除文件');
            delBtn.onclick=e=>{e.stopPropagation();ops.onDelete(file.path);};
            actions.append(delBtn);
          }
          item.append(actions);
        }
        el.append(item);
      }
    }
    append(parent,root);
  }
  function clearDropTargets(){
    tree.classList.remove('drop-target');
    for(const el of tree.querySelectorAll('details.drop-target'))el.classList.remove('drop-target');
  }
  function dropFolder(target){
    const details=target?.closest?.('details[data-dir]');
    if(!details||!tree.contains(details))return {el:tree,dir:''};
    const dir=(details.dataset.dir||'').replace(/^\/+/,'');
    if(!dir||details.firstChild?.textContent==='原始导入包')return {el:tree,dir:''};
    return {el:details,dir};
  }
  if(tree&&ops.onUpload){
    const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
    tree.addEventListener('dragover',e=>{
      if(!project?.latex||fileBusy()||!hasFiles(e))return;
      e.preventDefault();e.dataTransfer.dropEffect='copy';
      clearDropTargets();
      const target=dropFolder(e.target);
      target.el.classList.add('drop-target');
    });
    tree.addEventListener('dragleave',e=>{
      if(!e.relatedTarget||!tree.contains(e.relatedTarget))clearDropTargets();
    });
    tree.addEventListener('drop',async e=>{
      clearDropTargets();
      if(!project?.latex||fileBusy()||!hasFiles(e))return;
      e.preventDefault();
      const files=[...(e.dataTransfer?.files||[])];
      if(!files.length)return;
      const target=dropFolder(e.target);
      await ops.onUpload(files,target.dir);
    });
  }
  function expandDir(dir){
    if(!dir)return;
    const norm='/'+dir.replace(/^\/+/,'');
    for(const el of tree.querySelectorAll('details[data-dir]')){
      if(norm===el.dataset.dir||norm.startsWith(el.dataset.dir+'/'))el.open=true;
    }
  }
  function mark(path,dirty){
    buttons.get(key({path}))?.classList.toggle('unsaved',!!dirty);
  }
  function select(path,archived=false,reveal=false){
    const old=tree.querySelector('[aria-current]');
    const active=buttons.get(key({path,archived}));
    if(old===active&&!reveal)return;
    old?.removeAttribute('aria-current');if(!active)return;
    active.setAttribute('aria-current','page');
    if(reveal||active!==old){
      for(let el=active.parentElement;el&&el!==tree;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
      if(reveal)active.scrollIntoView?.({block:'nearest'});
    }
  }
  function render(path){
    const latex=project?.latex;
    if(workspace!==project?.id){workspace=project?.id;manifest=null;view='files';tree.replaceChildren();buttons.clear();closeAsset();}
    nav.hidden=!latex;show(view);
    if(!latex)return;
    if(manifest!==latex.files||skipped!==latex.skipped){
      const expanded=new Set([...tree.querySelectorAll('details[open]')].map(el=>el.dataset.dir));
      manifest=latex.files;skipped=latex.skipped;buttons=new Map();tree.replaceChildren();
      branches(tree,manifest);
      for(const [path,v] of parkedSources)mark(path,v.base);
      if(skipped?.length){
        const group=document.createElement('details'),label=document.createElement('summary');
        label.textContent='原始导入包';group.append(label);tree.append(group);
        branches(group,skipped.map(path=>({path,archived:true})));
      }
      for(const el of tree.querySelectorAll('details')){
        el.dataset.dir=(el.parentElement.dataset.dir||'')+'/'+el.firstChild.textContent;
        el.open=expanded.has(el.dataset.dir);
      }
    }
    select(asset?.path||path||latex.main,asset?.archived);
  }
  function closeAsset(){
    asset=null;assetVersion++;$('asset-panel').hidden=true;$('source-fields').hidden=false;
    $('source-state').hidden=false;$('asset-view').replaceChildren();
  }
  async function preview(file){
    const version=++assetVersion;asset=file;
    const panel=$('asset-panel'),view=$('asset-view'),detail=$('asset-detail'),pages=$('asset-pages');
    panel.hidden=false;$('source-fields').hidden=true;$('source-state').hidden=true;pages.hidden=true;view.replaceChildren();
    $('file-breadcrumb').textContent=file.path.split('/').join(' / ');select(file.path,file.archived,true);
    const params=new URLSearchParams({workspaceId:project.id,path:file.path});
    if(file.archived)params.set('archived','1');
    const url='/api/latex/asset?'+params;
    const download=$('asset-download');download.href=url+'&download=1';download.download=file.path.split('/').pop();
    const reveal=$('asset-reveal');reveal.hidden=!!file.archived||!!window.DraftRemote;
    reveal.onclick=async()=>{try{await latexRequest('reveal-file',{path:file.path});}catch(e){if(version===assetVersion)detail.textContent=e.message;}};
    const ext=file.path.split('.').pop().toLowerCase();
    const describe=size=>ext.toUpperCase()+' · '+(size<1024?size+' B':Math.round(size/1024)+' KB');
    detail.textContent=file.size===undefined?'':describe(file.size);
    if(file.archived||ext==='pdf'){
      try{
        const info=await localAPI(url+'&info=1');if(version!==assetVersion)return;
        detail.textContent=describe(info.size);
        if(info.pages){
          let page=1;
          const turn=n=>{
            page=n;image.src=url+'&page='+n;
            $('asset-page').textContent=n+' / '+info.pages;
            $('asset-prev').disabled=n===1;$('asset-next').disabled=n===info.pages;
          };
          const image=document.createElement('img');image.alt=file.path;view.append(image);
          image.onerror=()=>{if(version===assetVersion)detail.textContent='无法预览此文件';};
          pages.hidden=info.pages<2;$('asset-prev').onclick=()=>turn(page-1);$('asset-next').onclick=()=>turn(page+1);turn(1);
        }
      }catch(error){if(version===assetVersion)detail.textContent=error.message;}
    }else if(['png','jpeg','jpg','svg'].includes(ext)){
      const image=document.createElement('img');image.alt=file.path;image.src=url;view.append(image);
      image.onerror=()=>{if(version===assetVersion)detail.textContent='无法预览此文件';};
    }
  }
  return {render,select,mark,show,closeAsset,preview,editable,expandDir,get asset(){return asset;}};
}

function bindFolderImport(){
  const picker=$('folder-files');
  $('import-folder').onclick=()=>{if(!busy&&!loadingFile)picker.click();};
  picker.onchange=async()=>{
    const selected=[...picker.files];picker.value='';
    if(!selected.length||busy||loadingFile)return;
    const files=selected.filter(f=>!f.webkitRelativePath.split('/').slice(1).some(part=>part.startsWith('.')));
    if(!files.length||files.length>2000||files.some(f=>f.size>25*1024*1024)||files.reduce((n,f)=>n+f.size,0)>40*1024*1024){
      localStatus('文件夹导入上限为 2000 个文件、每个 25 MB、合计 40 MB。');return;
    }
    clearTimeout(inputTimer);if(project&&!await persist())return;
    loadingFile=true;setBusy(true);
    try{
      const entries=[];
      for(const file of files){
        const data=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);
        });
        entries.push({path:file.webkitRelativePath.split('/').slice(1).join('/'),data});
      }
      const name=files[0].webkitRelativePath.split('/')[0];
      const result=await latexRequest('import-folder',{name:name+'.zip',entries});
      await loadProject(result.state.id);await refreshLibrary();
      if(project?.id===result.state.id)localStatus('文件夹已导入。编辑将保存到 Caret 工作区副本。');
    }catch(error){localStatus(error.message);}finally{loadingFile=false;setBusy(false);}
  };
}

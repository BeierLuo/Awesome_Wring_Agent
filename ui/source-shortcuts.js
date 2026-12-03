'use strict';

function bindSourceShortcuts(source,scrollToOffset){
  const pane=$('source-pane'),bar=$('source-find'),query=$('source-find-query');
  const replacement=$('source-find-replacement'),count=$('source-find-count');
  const prev=$('source-find-prev'),next=$('source-find-next'),one=$('source-find-one'),all=$('source-find-all');
  const editable=()=>!pane.hidden&&!$('source-fields').hidden&&!source.disabled&&!source.readOnly&&!!latexOpenedFile;
  const composing=event=>event.isComposing||event.keyCode===229;
  source.setAttribute('aria-keyshortcuts','Meta+/ Control+/ Meta+F Control+F Tab Shift+Tab Meta+D Control+D Meta+B Control+B Meta+I Control+I');

  function edit(from,to,text,start=from+text.length,end=start,direction='none'){
    source.focus({preventScroll:true});
    if(source.value.slice(from,to)!==text){
      source.setSelectionRange(from,to);
      // A single native edit keeps a multi-line change together in the undo stack.
      if(!document.execCommand?.(text?'insertText':'delete',false,text)){
        source.setRangeText(text,from,to,'end');
        source.dispatchEvent(new Event('input',{bubbles:true}));
      }
    }
    source.setSelectionRange(start,end,direction);
  }

  function changeLines(action){
    const {value,selectionStart:start,selectionEnd:end,selectionDirection:direction}=source;
    const from=value.slice(0,start).lastIndexOf('\n')+1;
    const newline=value.indexOf('\n',end>start?end-1:end);
    const to=newline<0?value.length:newline;
    const lines=value.slice(from,to).split('\n');
    const content=action==='comment'?lines.filter(line=>line.trim()):[];
    const uncomment=content.length>0&&content.every(line=>/^[ \t]*%/.test(line));
    let offset=from,newStart=start,newEnd=end;
    const result=lines.map(line=>{
      let column=0,remove=0,insert='';
      if(action==='comment'){
        if(line.trim()||!content.length){
          column=line.match(/^[ \t]*/)[0].length;
          if(uncomment)remove=line[column+1]===' '?2:1;
          else insert='% ';
        }
      }else if(action==='indent')insert='  ';
      else remove=line.match(/^(?:\t| {1,2})/)?.[0].length||0;
      const pos=offset+column;
      const shift=point=>point<pos?0:insert.length-Math.min(remove,point-pos);
      newStart+=shift(start);newEnd+=shift(end);offset+=line.length+1;
      return line.slice(0,column)+insert+line.slice(column+remove);
    }).join('\n');
    edit(from,to,result,newStart,newEnd,direction);
  }

  function deleteCurrentLine(){
    const {value,selectionStart,selectionEnd,selectionDirection}=source;
    const caret=selectionDirection==='backward'?selectionStart:selectionEnd;
    const start=value.slice(0,caret).lastIndexOf('\n')+1;
    const newline=value.indexOf('\n',caret);
    if(newline<0)edit(Math.max(0,start-1),value.length,'');
    else edit(start,newline+1,'');
  }

  function formatSelection(command){
    const {value,selectionStart:start,selectionEnd:end,selectionDirection:direction}=source;
    const prefix='\\'+command+'{';
    edit(start,end,prefix+value.slice(start,end)+'}',start+prefix.length,end+prefix.length,direction);
  }

  let cachedText=null,cachedQuery=null,hits=[];
  function matches(){
    const text=source.value,term=query.value;
    if(text!==cachedText||term!==cachedQuery){
      hits=[];
      if(term)for(let pos=text.indexOf(term);pos>=0;pos=text.indexOf(term,pos+term.length))hits.push(pos);
      cachedText=text;cachedQuery=term;
    }
    return hits;
  }
  function selectedHit(){
    return source.selectionEnd-source.selectionStart===query.value.length?matches().indexOf(source.selectionStart):-1;
  }
  function showCount(){
    if(bar.hidden)return;
    const total=matches().length,index=selectedHit();
    count.textContent=!query.value?'':!total?'无匹配':index<0?String(total):(index+1)+' / '+total;
    prev.disabled=next.disabled=one.disabled=all.disabled=!total||!editable();
  }
  function find(step=0){
    if(!editable())return;
    const positions=matches();
    if(positions.length){
      const selected=selectedHit();
      let index;
      if(selected>=0)index=(selected+step+positions.length)%positions.length;
      else{
        const caret=source.selectionStart;
        index=positions.findIndex(pos=>pos>=caret);
        if(index<0)index=0;
        if(step<0)index=(index+positions.length-1)%positions.length;
      }
      const pos=positions[index];
      source.setSelectionRange(pos,pos+query.value.length);
      scrollToOffset(source,pos);
    }
    showCount();
  }
  function close(){
    bar.hidden=true;
    cachedText=cachedQuery=null;hits=[];
    query.value=replacement.value=count.textContent='';
  }
  function replaceMatches(every){
    if(!editable()||!matches().length)return;
    if(!every&&selectedHit()<0)find();
    const term=query.value,withText=replacement.value;
    const from=every?hits[0]:source.selectionStart;
    const to=every?hits[hits.length-1]+term.length:source.selectionEnd;
    const text=every?source.value.slice(from,to).split(term).join(withText):withText;
    edit(from,to,text);
    if(every)showCount();else find();
    replacement.focus({preventScroll:true});
  }

  query.addEventListener('input',()=>find());
  source.addEventListener('input',showCount);
  source.addEventListener('select',showCount);
  prev.onclick=()=>find(-1);next.onclick=()=>find(1);
  one.onclick=()=>replaceMatches(false);all.onclick=()=>replaceMatches(true);
  $('source-find-close').onclick=()=>{close();source.focus();};
  function shortcut(event){
    if(event.defaultPrevented||composing(event)||event.altKey||!editable())return;
    const key=event.key.toLowerCase(),mod=event.metaKey!==event.ctrlKey;
    if(key==='f'&&mod&&!event.shiftKey){
      event.preventDefault();
      const selected=source.value.slice(source.selectionStart,source.selectionEnd);
      if(bar.hidden||event.target===source){
        if(selected&&!selected.includes('\n'))query.value=selected;
      }
      bar.hidden=false;query.focus();query.select();find();return;
    }
    if(key==='escape'&&!bar.hidden){
      event.preventDefault();close();source.focus();return;
    }
    if(bar.contains(event.target)&&key==='enter'&&!event.metaKey&&!event.ctrlKey){
      if(event.target!==query&&event.target!==replacement)return;
      event.preventDefault();
      if(event.target===query)find(event.shiftKey?-1:1);
      else replaceMatches(false);
      return;
    }
    if(event.target!==source)return;
    if(key==='tab'&&!event.metaKey&&!event.ctrlKey&&source.selectionStart!==source.selectionEnd){
      event.preventDefault();changeLines(event.shiftKey?'outdent':'indent');return;
    }
    if(!mod||event.shiftKey||!['/','d','b','i'].includes(key))return;
    event.preventDefault();
    if(event.repeat)return;
    if(key==='/')changeLines('comment');
    else if(key==='d')deleteCurrentLine();
    else formatSelection(key==='b'?'textbf':'textit');
  }
  pane.addEventListener('keydown',shortcut);
  $('tab-source').addEventListener('keydown',shortcut);
  return close;
}

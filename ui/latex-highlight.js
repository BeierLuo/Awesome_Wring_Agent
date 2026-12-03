'use strict';

// The textarea owns the manuscript, caret, selection and undo history. This
// non-interactive layer supplies only the glyph colors.
function bindLatexHighlight(editor){
  const frame=document.createElement('div'),layer=document.createElement('pre');
  frame.className='tex-editor-frame';
  layer.className='tex-color-layer';layer.setAttribute('aria-hidden','true');
  editor.before(frame);frame.append(layer,editor);
  let previous=[],lastText=null;

  function align(){
    if(!frame.classList.contains('tex-colored'))return;
    // clientWidth and clientHeight exclude native scrollbar gutters and borders.
    const width=editor.clientWidth+'px',height=editor.clientHeight+'px';
    if(layer.style.width!==width)layer.style.width=width;
    if(layer.style.height!==height)layer.style.height=height;
    layer.scrollTop=editor.scrollTop;layer.scrollLeft=editor.scrollLeft;
  }
  editor.addEventListener('scroll',align);
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(align).observe(editor);
  editor.addEventListener('compositionstart',()=>frame.classList.add('tex-composing'));
  editor.addEventListener('compositionend',()=>frame.classList.remove('tex-composing'));

  function paintLine(text,ending,state){
    const node=document.createElement('span'),tokens=/\\(?:[A-Za-z@]+|.)|%|[$&#_^]+/g;
    let start=0;
    function color(from,to,kind){
      if(start<from)node.append(text.slice(start,from));
      const span=document.createElement('span');
      span.className='tex-'+kind;span.textContent=text.slice(from,to);node.append(span);
      start=to;
    }
    while(tokens.lastIndex<text.length){
      if(state){
        const close='\\end{'+state+'}',end=text.indexOf(close,tokens.lastIndex);
        if(state==='comment'&&(end<0||end>tokens.lastIndex))color(tokens.lastIndex,end<0?text.length:end,'comment');
        if(end<0)break;
        state='';tokens.lastIndex=end;
      }
      const match=tokens.exec(text);
      if(!match)break;
      const token=match[0],end=tokens.lastIndex;
      if(token==='%'){color(match.index,text.length,'comment');break;}
      color(match.index,end,token[0]==='\\'?'command':'symbol');
      if(token==='\\begin'||token==='\\end'){
        const env=/[ \t]*\{([\w*@.-]+)\}/y;
        env.lastIndex=end;
        const name=env.exec(text);
        if(name){
          color(env.lastIndex-1-name[1].length,env.lastIndex-1,'environment');
          tokens.lastIndex=env.lastIndex;
          if(token==='\\begin'&&/^(?:comment|verbatim\*?|Verbatim|lstlisting|minted)$/.test(name[1]))state=name[1];
        }
      }else if(token==='\\verb'){
        const delimiter=end+(text[end]==='*'?1:0);
        if(delimiter<text.length&&!/\s/.test(text[delimiter])){
          const close=text.indexOf(text[delimiter],delimiter+1);
          tokens.lastIndex=close<0?text.length:close+1;
        }
      }
    }
    node.append(text.slice(start)+ending);
    return {node,text,ending,state};
  }

  function refresh(path){
    const enabled=/\.(?:tex|sty|cls|def|cfg|bbx|cbx|tikz|pgf)$/i.test(path||'');
    frame.classList.toggle('tex-colored',enabled);
    if(!enabled){
      if(lastText!==null){layer.replaceChildren();previous=[];lastText=null;}
      return;
    }
    const value=editor.value;
    if(value===lastText)return;
    const lines=value.split('\n');
    const ending=i=>i<lines.length-1?'\n':'';
    const same=(i,j)=>lines[i]===previous[j].text&&ending(i)===previous[j].ending;
    let first=0;
    while(first<lines.length&&first<previous.length&&same(first,first))first++;
    let tail=lines.length,oldTail=previous.length;
    while(tail>first&&oldTail>first&&same(tail-1,oldTail-1)){tail--;oldTail--;}
    let state=first?previous[first-1].state:'';
    const records=previous.slice(0,first),fragment=document.createDocumentFragment();
    // Keep unaffected DOM lines, but propagate changes to multi-line environments.
    for(let i=first;i<lines.length;i++){
      if(i>=tail&&state===(oldTail?previous[oldTail-1].state:''))break;
      const record=paintLine(lines[i],ending(i),state);
      state=record.state;records.push(record);fragment.append(record.node);
      if(i>=tail)oldTail++;
    }
    for(let i=first;i<oldTail;i++)previous[i].node.remove();
    layer.insertBefore(fragment,previous[oldTail]?.node||null);
    previous=records.concat(previous.slice(oldTail));lastText=value;
    align();
  }
  return refresh;
}

"""Local reference papers and cached, source-anchored writing-style examples."""
import hashlib,json,re,shutil,threading,uuid
from file_lock import lock_file
from pathlib import Path
import pymupdf

BASE=Path(__file__).resolve().parent
ROOT=BASE/'style-library'
LOCK=threading.RLock()
ANALYZING=set()
DEFAULT_COLLECTION='default'
COLLECTION_LIMIT=100
AUTO_AUTHOR_THRESHOLD=5
NON_AUTHOR_WORDS={'university','institute','college','department','school','laboratory','lab','center','centre','abstract','introduction','proceedings','conference','workshop','journal','arxiv','preprint','correspondence','equal','contribution','github','google','microsoft','meta','alibaba','tencent','baidu','huawei','bytedance','mit','stanford','berkeley','cmu','eth','china','usa','uk','email','keywords','index','terms'}
ROLES={'background':'背景与重要性','gap':'研究缺口','motivation':'动机与问题','contribution':'贡献概述','method':'方法解释','experiment':'实验设置','result':'结果解读','limitation':'局限与讨论','conclusion':'结论与总结'}

def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2));tmp.replace(path)
def paper_path(root,pid):
    if not isinstance(pid,str) or not re.fullmatch('[0-9a-f]{64}',pid):raise ValueError('参考论文 ID 无效')
    p=Path(root)/pid
    if p.is_symlink():raise ValueError('不支持论文链接目录')
    return p

def read(root,pid):
    path=paper_path(root,pid)/'paper.json'
    if path.is_symlink():raise ValueError('不支持论文元数据链接')
    return json.loads(path.read_text())
def summary(p):
    return {k:p[k] for k in ['id','name','pages','paragraphs','batches','done','status']}


def _clean_author_name(raw):
    text=re.sub(r'[\d\*†‡§¶#@]+',' ',str(raw or ''))
    text=re.sub(r'\s+',' ',text).strip(' ,;:.()[]')
    if not 4<=len(text)<=50:return None
    parts=text.split()
    if not 2<=len(parts)<=4:return None
    if any(p.lower().strip('.') in NON_AUTHOR_WORDS for p in parts):return None
    if not all(re.fullmatch(r"[A-Za-z][A-Za-z'\.-]*",p) for p in parts):return None
    return ' '.join(p[0].upper()+p[1:] if len(p)>1 else p.upper() for p in parts)


def extract_paper_authors(doc, filename=''):
    found=[]
    seen=set()
    def add(candidate):
        cleaned=_clean_author_name(candidate)
        if not cleaned:return
        norm=cleaned.casefold()
        if norm not in seen:
            seen.add(norm);found.append(cleaned)
    # 1. PDF metadata author field
    meta_author=(getattr(doc,'metadata',None) or {}).get('author') or ''
    for part in re.split(r'\s*(?:,|;|\band\b|&)\s*',meta_author):
        add(part)
    # 2. Filename prefix like HongxinWei_ICML2022_... or XuefengDu_NeurIPS2023_...
    stem=Path(filename or '').stem
    first_token=stem.split('_')[0] if '_' in stem else ''
    camel=re.sub(r'(?<=[a-z])(?=[A-Z])',' ',first_token)
    if camel!=first_token:add(camel)
    # 3. First page header before Abstract
    if len(doc)>0:
        first_page=doc[0].get_text('text')[:2200]
        head=re.split(r'(?im)^\s*(?:abstract|摘要)\b',first_page)[0]
        for line in head.splitlines()[1:10]:
            if '@' in line or 'http' in line.lower():continue
            for part in re.split(r'\s*(?:,|;|\band\b|&|·)\s*',line):
                add(part)
            if len(found)>=8:break
    return found[:12]


def _paper_authors(paper):
    if isinstance(paper.get('authors'),list) and paper['authors']:
        return paper['authors']
    stem=Path(paper.get('name','')).stem
    first_token=stem.split('_')[0] if '_' in stem else ''
    camel=re.sub(r'(?<=[a-z])(?=[A-Z])',' ',first_token)
    cleaned=_clean_author_name(camel) if camel!=first_token else None
    return [cleaned] if cleaned else []


def auto_group_authors(root, threshold=AUTO_AUTHOR_THRESHOLD):
    """When >= threshold papers in the default library share an author, auto-create/assign an author collection."""
    with LOCK:
        state=_collection_state(root)
        names=state.setdefault('names',{})
        assignments=state.setdefault('assignments',{})
        auto_map=state.setdefault('auto_authors',{})
        # Clean stale auto_authors whose collections were deleted by user
        for norm,cid in list(auto_map.items()):
            if cid not in names:del auto_map[norm]
        all_items=catalog(root)
        default_papers=[]
        author_counts={}
        author_display={}
        for item in all_items:
            group=assignments.get(item['id'])
            in_default=group not in names
            full=read(root,item['id'])
            authors=_paper_authors(full)
            if in_default:
                default_papers.append((item['id'],authors))
                for a in authors:
                    norm=a.casefold()
                    author_counts.setdefault(norm,[]).append(item['id'])
                    author_display.setdefault(norm,a)
        grouped=[]
        changed=False
        # First assign default papers whose author already has an existing auto collection
        for pid,authors in default_papers:
            if pid in assignments and assignments[pid] in names:continue
            for a in authors:
                cid=auto_map.get(a.casefold())
                if cid and cid in names:
                    assignments[pid]=cid
                    changed=True
                    break
        # Recompute remaining default counts for brand-new auto author collections
        rem_counts={}
        for pid,authors in default_papers:
            if pid in assignments and assignments[pid] in names:continue
            for a in authors:
                rem_counts.setdefault(a.casefold(),[]).append(pid)
        for norm,pids in sorted(rem_counts.items(),key=lambda kv:(-len(kv[1]),kv[0])):
            unassigned=[pid for pid in pids if assignments.get(pid) not in names]
            if len(unassigned)<threshold:continue
            if len(names)>=COLLECTION_LIMIT:break
            display=author_display[norm]
            existing_id=next((cid for cid,cname in names.items() if cname.casefold()==display.casefold()),None)
            if existing_id:
                cid=existing_id
            else:
                cid=uuid.uuid4().hex
                names[cid]=display
            auto_map[norm]=cid
            for pid in unassigned:
                assignments[pid]=cid
            grouped.append({'id':cid,'name':names[cid],'author':display,'count':len(unassigned)})
            changed=True
        if changed:
            write(Path(root)/'collections.json',state)
        return grouped
def delete_paper(root, pid):
    folder=paper_path(root,pid)
    with LOCK:
        if pid in ANALYZING:raise ValueError('这篇论文正在分析，请稍候')
        if not folder.exists():raise ValueError('参考论文不存在，请刷新文献库')
        shutil.rmtree(folder)
        state=_collection_state(root)
        if state['assignments'].pop(pid,None) is not None:
            write(Path(root)/'collections.json',state)
    return {'deleted':pid}


def catalog(root=ROOT):
    Path(root).mkdir(parents=True,exist_ok=True)
    return [summary(read(root,p.name)) for p in sorted(Path(root).iterdir()) if re.fullmatch('[0-9a-f]{64}',p.name) and not p.is_symlink() and (p/'paper.json').exists()]


def _collection_state(root):
    path=Path(root)/'collections.json'
    if path.is_symlink():
        raise ValueError('文献库配置路径无效')
    return json.loads(path.read_text()) if path.exists() else {'names':{},'assignments':{}}


def collections(root):
    state=_collection_state(root)
    items=catalog(root)
    for paper in items:
        group=state['assignments'].get(paper['id'])
        paper['collection']=group if group in state['names'] else DEFAULT_COLLECTION
    groups=[{'id':DEFAULT_COLLECTION,'name':'默认文献库'}]
    groups.extend({'id':ident,'name':name} for ident,name in state['names'].items())
    return {'collections':groups,'items':items}


def require_collection(root, ident):
    if not isinstance(ident,str) or (ident!=DEFAULT_COLLECTION and ident not in _collection_state(root)['names']):
        raise ValueError('文献库不存在，请刷新列表')


def paper_ids(root, ids, *, minimum=0, limit=100):
    if (not isinstance(ids,list) or not minimum<=len(ids)<=limit
            or any(not isinstance(pid,str) for pid in ids) or len(set(ids))!=len(ids)):
        raise ValueError('参考论文选择无效')
    for pid in ids:
        try:
            read(root,pid)
        except FileNotFoundError:
            raise ValueError('参考论文不存在，请刷新文献库') from None
    return ids


def update_collection(root, action, *, ident=None, name=None, ids=None):
    with LOCK:
        state=_collection_state(root)
        names=state['names']
        assignments=state['assignments']
        if action in ('create','rename'):
            name=name.strip() if isinstance(name,str) else ''
            if not name or len(name)>120 or any(ord(char)<32 for char in name):
                raise ValueError('文献库名称应为 1–120 字符')
            if name in ('默认文献库','Default library') or any(
                key!=ident and existing.casefold()==name.casefold() for key,existing in names.items()
            ):
                raise ValueError('已存在同名文献库')
        if action=='create':
            if len(names)>=COLLECTION_LIMIT:
                raise ValueError('已达到文献库数量上限')
            ident=uuid.uuid4().hex
            names[ident]=name
        elif action in ('rename','delete'):
            if not isinstance(ident,str) or ident not in names:
                raise ValueError('请选择可管理的文献库')
            if action=='rename':
                names[ident]=name
            else:
                del names[ident]
                state['assignments']={pid:group for pid,group in assignments.items() if group!=ident}
                ident=DEFAULT_COLLECTION
        elif action=='move':
            require_collection(root,ident)
            for pid in paper_ids(root,ids,minimum=1):
                if ident==DEFAULT_COLLECTION:
                    assignments.pop(pid,None)
                else:
                    assignments[pid]=ident
        else:
            raise ValueError('未知文献库操作')
        write(Path(root)/'collections.json',state)
        return ident

def ingest(raw,name,root=ROOT):
    if not isinstance(raw,bytes) or not 0<len(raw)<=25*1024*1024 or b'%PDF-' not in raw[:1024]:raise ValueError('请上传25 MB以内的 PDF')
    pid=hashlib.sha256(raw).hexdigest();folder=paper_path(root,pid)
    with LOCK:
        if (folder/'paper.json').exists():return summary(read(root,pid))
        paragraphs=[]
        try:document=pymupdf.open(stream=raw,filetype='pdf')
        except (pymupdf.FileDataError,RuntimeError):raise ValueError('无法解析 PDF，请检查文件是否完整') from None
        with document as doc:
            if doc.needs_pass or len(doc)>200:raise ValueError('请使用未加密、200页以内的 PDF')
            page_count=len(doc)
            paper_authors=extract_paper_authors(doc,name)
            for number,page in enumerate(doc,1):
                # PDF text blocks are source excerpts, not guaranteed semantic paragraph boundaries.
                for block in page.get_text('blocks',sort=True):
                    text=block[4].strip()
                    if len(text)<60:continue
                    for offset in range(0,len(text),4500):
                        fragment=text[offset:offset+4500]
                        paragraphs.append({'id':f'p{number}-b{len(paragraphs)+1}','page':number,'text':fragment})
        if not paragraphs:raise ValueError('没有可提取文字，请先给扫描 PDF 添加 OCR 文字层')
        if sum(len(x['text']) for x in paragraphs)>800000:raise ValueError('论文文字过多，请缩小 PDF')
        chunks=[];chunk=[];size=0
        for p in paragraphs:
            if size+len(p['text'])>18000 and chunk:chunks.append(chunk);chunk=[];size=0
            chunk.append(p);size+=len(p['text'])
        if chunk:chunks.append(chunk)
        paper={'id':pid,'name':Path(name).name[:240],'authors':paper_authors,'pages':page_count,'paragraphs':len(paragraphs),'batches':len(chunks),'done':0,'status':'待分析','chunks':chunks,'analyses':[]}
        folder.mkdir(parents=True,exist_ok=True);(folder/'original.pdf').write_bytes(raw);write(folder/'paper.json',paper)
        return summary(paper)

SCHEMA={'type':'object','additionalProperties':False,'properties':{
 'overview':{'type':'string'},'examples':{'type':'array','items':{'type':'object','additionalProperties':False,'properties':{
 'paragraph_id':{'type':'string'},'role':{'type':'string','enum':list(ROLES)},'section':{'type':'string'},'purpose':{'type':'string'},'logic':{'type':'string'},'sentence_moves':{'type':'array','items':{'type':'string'}},'wording':{'type':'string'}},'required':['paragraph_id','role','section','purpose','logic','sentence_moves','wording']}}},'required':['overview','examples']}

def analyze_next(root,pid,generate,instructions):
    with LOCK:
        if pid in ANALYZING:raise ValueError('这篇论文正在分析，请稍候')
        p=read(root,pid)
        if p['done']==p['batches']:return summary(p)
        ANALYZING.add(pid)
    handle=(paper_path(root,pid)/'analysis.lock').open('a')
    try:
        try:lock_file(handle,blocking=False)
        except BlockingIOError:raise ValueError('这篇论文正在分析，请稍候') from None
        p=read(root,pid)
        if p['done']==p['batches']:return summary(p)
        chunk=p['chunks'][p['done']]
        body={'store':False,'instructions':instructions,'input':[{'role':'user','content':[{'type':'input_text','text':json.dumps({'paper':p['name'],'batch':p['done']+1,'batches':p['batches'],'excerpts':chunk},ensure_ascii=False)}]}],'max_output_tokens':10000,'text':{'format':{'type':'json_schema','name':'writing_style','strict':True,'schema':SCHEMA}}}
        response=generate(body)
        if response.get('status','completed')!='completed':raise ValueError('风格分析未完整生成，可重试当前批次')
        text=''.join(c.get('text','') for x in response.get('output',[]) for c in x.get('content',[]) if c.get('type')=='output_text')
        result=json.loads(text);ids={x['id'] for x in chunk}
        if not isinstance(result.get('overview'),str) or not isinstance(result.get('examples'),list):raise ValueError('风格分析格式无效')
        if len(result['overview'])>2400 or len(result['examples'])>12:raise ValueError('分析过长或未按范例结构返回，未保存，可重试')
        for e in result['examples']:
            if e.get('paragraph_id') not in ids or e.get('role') not in ROLES:raise ValueError('分析包含无法核对的原文来源，未保存')
            for key in ['section','purpose','logic','wording']:
                if not isinstance(e.get(key),str) or len(e[key])>6000:raise ValueError('风格分析字段无效')
            if not isinstance(e.get('sentence_moves'),list) or any(not isinstance(s,str) for s in e['sentence_moves']):raise ValueError('句子分析格式无效')
        with LOCK:
            p['analyses'].append(result);p['done']+=1;p['status']='已分析' if p['done']==p['batches'] else '分析中（可继续）';write(paper_path(root,pid)/'paper.json',p)
        return summary(p)
    finally:
        handle.close()
        with LOCK:ANALYZING.discard(pid)

def selected(folder):
    path=Path(folder)/'style-reference.json'
    return json.loads(path.read_text()) if path.exists() else {'paper_ids':[],'role':'','query':''}
def save_selection(folder,root,data):
    ids=data.get('paper_ids',[]);role=data.get('role','');query=data.get('query','')
    if not isinstance(ids,list) or len(ids)>3 or len(set(ids))!=len(ids):raise ValueError('最多指定3篇参考论文')
    for pid in ids:read(root,pid)
    if not isinstance(role,str) or role not in {'',*ROLES} or not isinstance(query,str) or len(query)>1000:raise ValueError('写作参考设置无效')
    result={'paper_ids':ids,'role':role,'query':query};write(Path(folder)/'style-reference.json',result);return result

def search(root,ids=None,role='',query='',limit=4,section=None):
    if section is not None:
        from style_memory import SECTIONS,section_key
        if section=='unknown':return {'examples':[],'pending':[],'source_section':None,'notice':'当前章节类型未确认，不提供跨章节参考。'}
        if section not in SECTIONS:raise ValueError('参考章节类型无效')
    if not isinstance(role,str) or role not in {'',*ROLES}:raise ValueError('段落作用无效')
    if not isinstance(query,str) or len(query)>1000:raise ValueError('检索要求最多1000字符')
    if ids is None:ids=[p['id'] for p in catalog(root)]
    if not isinstance(ids,list) or len(ids)>100:raise ValueError('参考论文范围无效')
    terms=set(re.findall(r'[a-z0-9]{2,}',query.lower()))
    for phrase in re.findall(r'[\u4e00-\u9fff]{2,}',query):terms.update(phrase[i:i+2] for i in range(len(phrase)-1))
    results=[];pending=[];section_matches=0
    for pid in ids:
        p=read(root,pid);paragraphs={x['id']:x for c in p['chunks'] for x in c}
        if p['done']<p['batches']:pending.append({'paper_id':pid,'done':p['done'],'batches':p['batches']})
        for analysis in p['analyses']:
            for e in analysis['examples']:
                if section is not None and section_key(e.get('section'),default=None)!=section:continue
                section_matches+=1
                if role and e['role']!=role:continue
                source=paragraphs[e['paragraph_id']];haystack=json.dumps(e,ensure_ascii=False).lower()+' '+source['text'].lower()
                score=sum(term in haystack for term in terms)
                results.append({'paper_id':pid,'paper':p['name'],'source_id':pid[:12]+':'+source['id'],'page':source['page'],'text':source['text'][:2800],'text_truncated':len(source['text'])>2800,**e,'score':score})
    results.sort(key=lambda x:(-x['score'],x['page']))
    # Prefer varied papers, then fill the remaining slots.
    chosen=[];seen=set()
    for e in results:
        if e['paper_id'] not in seen:chosen.append(e);seen.add(e['paper_id'])
        if len(chosen)>=limit:break
    for e in results:
        if len(chosen)>=limit:break
        if e not in chosen:chosen.append(e)
    for e in chosen:
        for key in ['purpose','logic','wording']:e[key]=e[key][:800]
        e['sentence_moves']=[s[:200] for s in e['sentence_moves'][:8]]
    return {'examples':chosen,'pending':pending,'source_section':section,'diagnostics':{'searched_papers':len(ids),'section_examples':section_matches,'role_matches':len(results),'empty_reason':('no_papers_in_scope' if not ids else 'no_indexed_section_examples' if not section_matches else 'no_matching_role') if not results else None,'next_step':'指定论文请调用 search_reference_papers，再用 read_reference_paper 读取原文；空范例不代表库中无论文。'},'relevance_status':'candidates_require_narrative_review','notice':'以下仅为章节、粗角色和关键词召回候选，score 不是叙事相关性。采用前依据当前段落的章节目标、叙事角色、前后衔接和修改需求逐条核对 text/purpose/logic/sentence_moves；说不清帮助哪一步论述则舍弃，允许没有合适参考。参考原文只用于表达与论证结构，不是当前论文的事实依据。PDF 文本块可能跨段或拆段，请对照原 PDF 核查。'}

def compact(result):
    for e in result['examples']:
        e['text_truncated']=e.get('text_truncated',False) or len(e['text'])>1400
        e['text']=e['text'][:1400]
        for key in ['purpose','logic','wording']:e[key]=e[key][:350]
        e['sentence_moves']=[s[:140] for s in e['sentence_moves'][:6]]
    return result

def context(folder,root=ROOT,settings_override=None,section=None):
    settings=selected(folder) if settings_override is None else settings_override
    if not settings['paper_ids']:return None
    papers=[summary(read(root,p)) for p in settings['paper_ids']]
    examples=compact(search(root,settings['paper_ids'],settings['role'],settings['query'],3,section=section))
    return {'papers':papers,'paragraph_role':settings['role'],'request':settings['query'],**examples}


def find_papers(root,query,selected_ids=None,limit=10):
    """Look up identities across the whole library, independent of style analysis."""
    if not isinstance(query,str) or not query.strip() or len(query)>300:raise ValueError('请输入1–300字符的论文名、作者或年份')
    if type(limit) is not int or not 1<=limit<=20:raise ValueError('论文查询数量应为1–20')
    terms=re.findall(r'[a-z0-9]+|[\u4e00-\u9fff]+',query.casefold())
    if not terms:raise ValueError('请输入有效的论文关键词')
    matches=[]
    for item in catalog(root):
        paper=read(root,item['id'])
        front=' '.join(b['text'] for c in paper['chunks'] for b in c if b['page']==1)
        haystack=(item['name']+' '+front).casefold()
        if all(term in haystack for term in terms):
            matches.append({**item,'in_project_scope':not selected_ids or item['id'] in selected_ids,
                            **({'indexed_sections':paper['source_index']['directory']} if 'source_index' in paper else {}),
                            'original_available':(paper_path(root,item['id'])/'original.pdf').is_file()})
    return {'papers':matches[:limit],'total':len(matches),'truncated':len(matches)>limit,
            'scope':'whole_reference_library','notice':'按论文身份查找，不受风格分析、段落作用或 Project 参考选择过滤；读取时使用返回的完整 paper id。'}


def read_reference(root,paper_id,section,offset=0,max_chars=6000):
    """Read source text without depending on the style-example shortlist."""
    from style_memory import SECTIONS,section_key
    if not isinstance(section,str) or len(section)>100:raise ValueError('参考章节类型无效')
    if type(offset) is not int or offset<0 or type(max_chars) is not int or not 1<=max_chars<=12000:raise ValueError('原文读取范围无效')
    try:paper=read(root,paper_id)
    except FileNotFoundError:raise ValueError('参考论文不存在，请先查询论文目录取得有效 ID') from None
    records=[];status='section_not_indexed'
    index=paper.get('source_index',{})
    key=section.strip().casefold()
    if key in index.get('ranges',{}):
        start,end=index['ranges'][key]
        left=min(start+offset,end)
        right=min(left+max_chars,end)
        pages=index['pages']
        snippet='\n'.join(pages)[left:right]
        sources=[]
        position=0
        for page,body in enumerate(pages,1):
            next_page=position+len(body)+1
            if left<right and left<next_page and right>position:
                sources.append({'page':page,'source_id':f'{paper_id[:12]}:{key}:p{page}','section':key})
            position=next_page
        return {'paper_id':paper_id,'paper':paper['name'],'section':key,'status':'ok' if start<end else 'section_empty',
                'analysis_status':paper['status'],'text':snippet,'offset':offset,
                'next_offset':right-start if right<end else None,'text_truncated':offset>0 or right<end,
                'sources':sources,'notice':'按 PDF 章节边界读取，页码为 PDF 页序。'}
    if section not in SECTIONS:raise ValueError('未找到此章节，请按论文目录返回的编号或章节类型读取')
    if section=='abstract':
        path=paper_path(root,paper_id)/'original.pdf'
        if path.is_symlink():raise ValueError('不支持论文链接文件')
        with pymupdf.open(path) as doc:
            pages=[doc[i].get_text() for i in range(min(3,len(doc)))]
        text='\n'.join(pages)
        start=re.search(r'(?im)^\s*(?:abstract|摘要)\s*$',text)
        if start:
            end=re.search(r'(?im)^\s*(?:1\s*[.．]?\s*)?(?:introduction|引言|绪论)\s*$',text[start.end():])
            if end:
                a=start.end();b=a+end.start();raw=text[a:b].strip()
                def page_at(pos):
                    consumed=0
                    for number,page in enumerate(pages,1):
                        consumed+=len(page)+1
                        if pos<consumed:return number
                    return len(pages)
                if raw:records=[{'text':raw,'page':page_at(a),'end_page':page_at(b-1),'source_id':paper_id[:12]+':abstract','section':'abstract'}]
                status='ok' if records else 'section_empty'
            else:status='section_boundary_unconfirmed'
        else:status='section_heading_not_found'
    else:
        paragraphs={b['id']:b for c in paper['chunks'] for b in c};seen=set()
        for analysis in paper['analyses']:
            for example in analysis['examples']:
                ident=example['paragraph_id']
                if section_key(example.get('section'))==section and ident not in seen:
                    seen.add(ident);block=paragraphs[ident]
                    records.append({**block,'source_id':paper_id[:12]+':'+ident,'section':section})
        if records:status='ok'
    full='\n\n'.join(r['text'] for r in records)
    snippet=full[offset:offset+max_chars]
    return {'paper_id':paper_id,'paper':paper['name'],'section':section,'status':status,
            'analysis_status':paper['status'],'text':snippet,'offset':offset,
            'next_offset':offset+len(snippet) if offset+len(snippet)<len(full) else None,
            'text_truncated':offset>0 or offset+len(snippet)<len(full),
            'sources':[{k:r[k] for k in ('source_id','section','page','end_page') if k in r} for r in records],
            'notice':'参考论文原文，不是当前稿事实。摘要按 PDF 明确标题边界提取；其他章节返回已标注的原文块，未保证整节完整。无法确认边界时不跨章节补齐。'}

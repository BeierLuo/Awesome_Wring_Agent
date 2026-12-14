"""Small, source-backed style memories and section-specific writing plans."""
import hashlib,json,re,uuid
from pathlib import Path
import style_library as library

SECTIONS={'abstract':'Abstract','introduction':'Introduction','related_work':'Related Work','preliminary':'Preliminary','motivation':'Motivation','method':'Method','experiments':'Experiments','results':'Results','ablation':'Ablation','discussion':'Discussion','limitations':'Limitations','conclusion':'Conclusion','appendix':'Appendix','references':'References'}
AUTHORS={'hongxin':'Hongxin Wei','xuefeng':'Xuefeng Du','radiolab':'Radio Lab 风格'}
GLOBAL='''# 写作策略记忆导航
先确认当前章节的写作任务、论文的 hook 和贡献；缺少依据时提出备选路线，不编造论文定位。
按需读取 authors/<作者>/<章节>.md；写作风格记忆只读当前章节，不跨章节补例；查证论文事实另用资料助理。
这些是有限论文样本中的写作规律，不是作者固有属性；共同作者、领域和投稿年份可能影响风格。
规则必须有适用条件与原文来源。策略和可迁移规律保存在记忆中；原文、数据和全文保持在论文库，不重复抄入记忆。
需要例句或具体论证方式时用 find_style_examples 回查原文。参考论文不提供当前论文的实验事实。
GPT 给出的候选方案不是已验证结论；用户选定后才保存为当前章节计划，正文仍需用户确认采用。
'''

SECTION_PATTERNS={
    'abstract':r'\babstract\b|摘要',
    'introduction':r'\bintro(?:duction)?\b|引言|绪论',
    'related_work':r'\brelated[ _-]+work\b|相关工作',
    'preliminary':r'\bpreliminar(?:y|ies)\b|\bbackground\b|\bproblem (?:setup|formulation)\b|预备|背景|问题设定',
    'motivation':r'\bmotivation\b|动机',
    'method':r'\bmethod(?:s|ology)?\b|\bapproach\b|\bframework\b|方法',
    'experiments':r'\bexperiment(?:s|al)?\b|\bevaluation\b|实验|评估',
    'results':r'\bresults?\b|结果',
    'ablation':r'\bablation\b|消融',
    'discussion':r'\bdiscussion\b|讨论',
    'limitations':r'\blimitations?\b|局限',
    'conclusion':r'\bconclusions?\b|结论|总结',
    'appendix':r'\bappendi(?:x|ces)\b|\bsupplement(?:ary)?\b|附录|补充材料',
    'references':r'\breferences\b|\bbibliography\b|参考文献',
}
def section_key(title,default=None):
    t=(title or '').strip().lower()
    if t in SECTIONS:return t
    matches=[(match.start(),key) for key,pattern in SECTION_PATTERNS.items() if (match:=re.search(pattern,t))]
    # Prefer the named parent heading, not a later mention of another section.
    return min(matches)[1] if matches else default
def author_of(p):
    name=p['name'].lower()
    if name.startswith('radio lab - '):return 'radiolab'
    return 'hongxin' if 'hongxin' in name else 'xuefeng' if 'xuefeng' in name else None

def root_path(root):return Path(root)/'memory'
def ensure(root):
    p=root_path(root);p.mkdir(parents=True,exist_ok=True)
    if not (p/'global.md').exists():(p/'global.md').write_text(GLOBAL)
def key_path(root,author,section):
    if not isinstance(author,str) or not isinstance(section,str) or author not in AUTHORS or section not in SECTIONS:raise ValueError('请选择已支持的作者风格和章节')
    p=root_path(root)/'authors'/author/(section+'.md')
    if any(x.is_symlink() for x in [p,p.parent,p.parent.parent,root_path(root)]):raise ValueError('不支持记忆文件链接')
    return p
def read(root,author,section):
    p=key_path(root,author,section);text=p.read_text() if p.exists() else ''
    if len(text)>7000:raise ValueError('章节风格记忆超过7000字符，请精简后使用')
    return {'author':author,'section':section,'text':text,'exists':p.exists(),'sha256':hashlib.sha256(text.encode()).hexdigest(),'path':str(p)}
def save(root,author,section,text,expected):
    if not isinstance(text,str) or len(text)>7000 or '\x00' in text:raise ValueError('每份章节记忆最多7000字符')
    current=read(root,author,section)
    if current['sha256']!=expected:raise ValueError('记忆已更新，请重新读取后再保存')
    p=key_path(root,author,section);p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists():
        backup=root_path(root)/'history'/uuid.uuid4().hex/(author+'-'+section+'.md');backup.parent.mkdir(parents=True,exist_ok=True);backup.write_text(current['text'])
    temp=p.with_suffix('.tmp');temp.write_text(text);temp.replace(p);return read(root,author,section)

def examples(root,author,section,paper_ids=None):
    result=[]
    papers=[library.summary(library.read(root,pid)) for pid in paper_ids] if paper_ids is not None else library.catalog(root)
    for meta in papers:
        if author and author_of(meta)!=author:continue
        p=library.read(root,meta['id']);original={x['id']:x for c in p['chunks'] for x in c}
        for batch in p['analyses']:
            for e in batch['examples']:
                if section_key(e.get('section'))!=section:continue
                src=original[e['paragraph_id']]
                result.append({'source_id':meta['id'][:12]+':'+src['id'],'paper_id':meta['id'],'paper':meta['name'],'page':src['page'],'section':e['section'],'role':e['role'],'purpose':e['purpose'][:500],'logic':e['logic'][:600],'wording':e['wording'][:500],'sentence_moves':e['sentence_moves'][:6],'text':src['text'][:1500]})
    # Round-robin across papers to avoid letting one paper dominate a profile.
    groups={}
    for e in result:groups.setdefault(e['paper_id'],[]).append(e)
    ordered=[]
    while any(groups.values()):
        for items in groups.values():
            if items:ordered.append(items.pop(0))
    return ordered[:18]

def json_result(generate,instructions,data,schema,name):
    result=generate({'store':False,'instructions':instructions,'input':[{'role':'user','content':[{'type':'input_text','text':json.dumps(data,ensure_ascii=False)}]}],'max_output_tokens':10000,'text':{'format':{'type':'json_schema','name':name,'strict':True,'schema':schema}}})
    if result.get('status','completed')!='completed':raise ValueError('GPT 回复未完成，请重试；已有记忆保留')
    raw=''.join(c.get('text','') for o in result.get('output',[]) for c in o.get('content',[]) if c.get('type')=='output_text')
    return json.loads(raw)
def obj(props):return {'type':'object','additionalProperties':False,'properties':props,'required':list(props)}
STR={'type':'string'}
STRINGS={'type':'array','items':STR}
RULE_SCHEMA=obj({'summary':STR,'rules':{'type':'array','items':obj({'rule':STR,'when':STR,'avoid':STR,'source_ids':STRINGS})},'uncertainties':STRINGS})

def build(root,author,section,generate,instructions):
    ensure(root);current=read(root,author,section);samples=examples(root,author,section)
    if not samples:
        text=f'# {AUTHORS[author]} / {SECTIONS[section]}\n\n当前缓存没有足够的对应章节范例，不能推断写作规则。可回查论文原文或补充样本。\n'
    else:
        result=json_result(generate,instructions,{'author_sample':AUTHORS[author],'section':SECTIONS[section],'examples':samples},RULE_SCHEMA,'section_style_rules')
        known={e['source_id']:e for e in samples}
        if not 1<=len(result['rules'])<=6 or len(result['summary'])>1000:raise ValueError('规则数量或摘要长度无效')
        lines=[f'# {AUTHORS[author]} / {SECTIONS[section]}','',result['summary'],'','以下为样本归纳，未证明是作者独有偏好；请按适用条件使用。','']
        for i,rule in enumerate(result['rules'],1):
            if not rule['source_ids'] or any(x not in known for x in rule['source_ids']):raise ValueError('规则缺少可核对的来源')
            lines.extend([f'## {i}. '+rule['rule'],'适用：'+rule['when'],'避免：'+rule['avoid'],'来源：'+'；'.join(known[x]['paper']+' 第 '+str(known[x]['page'])+' 页 ['+x+']' for x in dict.fromkeys(rule['source_ids'])),''])
        lines+=['## 不确定性',*result['uncertainties']];text='\n'.join(lines)
    return save(root,author,section,text,current['sha256'])

def collection_key_path(root,collection_id,section):
    if not isinstance(collection_id,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}',collection_id) or not isinstance(section,str) or section not in SECTIONS:
        raise ValueError('请选择有效的文献库和章节')
    library.require_collection(root,collection_id)
    p=root_path(root)/'collections'/collection_id/(section+'.md')
    if any(x.is_symlink() for x in [p,p.parent,p.parent.parent,root_path(root)]):raise ValueError('不支持记忆文件链接')
    return p
def collection_label(root,collection_id):
    groups=library.collections(root)['collections']
    return next((g['name'] for g in groups if g['id']==collection_id),collection_id)
def read_collection(root,collection_id,section):
    p=collection_key_path(root,collection_id,section);text=p.read_text() if p.exists() else ''
    if len(text)>7000:raise ValueError('章节风格记忆超过7000字符，请精简后使用')
    return {'collection':collection_id,'collectionName':collection_label(root,collection_id),'section':section,'text':text,'exists':p.exists(),'sha256':hashlib.sha256(text.encode()).hexdigest(),'path':str(p)}
def save_collection(root,collection_id,section,text,expected):
    if not isinstance(text,str) or len(text)>7000 or '\x00' in text:raise ValueError('每份章节记忆最多7000字符')
    current=read_collection(root,collection_id,section)
    if current['sha256']!=expected:raise ValueError('记忆已更新，请重新读取后再保存')
    p=collection_key_path(root,collection_id,section);p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists():
        backup=root_path(root)/'history'/uuid.uuid4().hex/('collection-'+collection_id+'-'+section+'.md');backup.parent.mkdir(parents=True,exist_ok=True);backup.write_text(current['text'])
    temp=p.with_suffix('.tmp');temp.write_text(text);temp.replace(p);return read_collection(root,collection_id,section)
def build_collection(root,collection_id,section,generate,instructions):
    ensure(root);current=read_collection(root,collection_id,section)
    label=collection_label(root,collection_id)
    pids=[p['id'] for p in library.collections(root)['items'] if p['collection']==collection_id]
    samples=examples(root,None,section,paper_ids=pids) if pids else []
    if not samples:
        text=f'# {label} / {SECTIONS[section]}\n\n当前文献库缓存没有足够的对应章节范例，不能推断写作规则。请先上传并分析该文献库中的参考论文。\n'
    else:
        result=json_result(generate,instructions,{'author_sample':label,'section':SECTIONS[section],'examples':samples},RULE_SCHEMA,'section_style_rules')
        known={e['source_id']:e for e in samples}
        if not 1<=len(result['rules'])<=6 or len(result['summary'])>1000:raise ValueError('规则数量或摘要长度无效')
        lines=[f'# {label} / {SECTIONS[section]}','',result['summary'],'','以下为基于该文献库论文样本的归纳，请结合当前论文事实按适用条件使用。','']
        for i,rule in enumerate(result['rules'],1):
            if not rule['source_ids'] or any(x not in known for x in rule['source_ids']):raise ValueError('规则缺少可核对的来源')
            lines.extend([f'## {i}. '+rule['rule'],'适用：'+rule['when'],'避免：'+rule['avoid'],'来源：'+'；'.join(known[x]['paper']+' 第 '+str(known[x]['page'])+' 页 ['+x+']' for x in dict.fromkeys(rule['source_ids'])),''])
        lines+=['## 不确定性',*result['uncertainties']];text='\n'.join(lines)
    return save_collection(root,collection_id,section,text,current['sha256'])


def settings(folder):
    p=Path(folder)/'writing-strategy.json'
    return json.loads(p.read_text()) if p.exists() else {'mode':'auto','goal':''}
def set_settings(folder,mode,goal):
    if mode not in {'auto','off',*AUTHORS} or not isinstance(goal,str) or len(goal)>2000:raise ValueError('写作策略设置无效')
    value={**settings(folder),'mode':mode,'goal':goal}
    value.setdefault('section_types',{})
    library.write(Path(folder)/'writing-strategy.json',value)
    return value


def section_selection(folder, section_id):
    return settings(folder).get('section_references',{}).get(section_id)


def save_section_selection(root, folder, state, section_id, collection, paper_ids, goal):
    if not any(section['id']==section_id for section in state['sections']):
        raise ValueError('请先选择当前章节')
    if not isinstance(goal,str) or len(goal)>2000:
        raise ValueError('写作目标无效')
    library.require_collection(root,collection)
    selection={'collection':collection,'paper_ids':library.paper_ids(root,paper_ids),'goal':goal}
    config=settings(folder)
    config.setdefault('section_references',{})[section_id]=selection
    library.write(Path(folder)/'writing-strategy.json',config)
    return selection


def set_section_type(folder,state,section_id,section):
    if not isinstance(section,str) or section not in SECTIONS:raise ValueError('请选择已支持的章节类型')
    if not isinstance(section_id,str) or not any(s['id']==section_id for s in state['sections']):raise ValueError('请先选择当前章节')
    config=settings(folder)
    config.setdefault('section_types',{})[section_id]=section
    library.write(Path(folder)/'writing-strategy.json',config)
    return config
def plan_path(folder,section):
    if section not in SECTIONS:raise ValueError('章节无效')
    p=Path(folder)/'memory/writing'/f'{section}.json'
    if any(x.is_symlink() for x in [p,p.parent,p.parent.parent]):raise ValueError('不支持计划文件链接')
    return p


def section_plan_path(folder, section_id):
    if not isinstance(section_id,str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',section_id):
        raise ValueError('章节 ID 无效')
    p=plan_path(folder,'abstract').parent/'sections'/f'{section_id}.json'
    if p.is_symlink() or p.parent.is_symlink():
        raise ValueError('不支持计划文件链接')
    return p


def selected_plan(folder, section, target):
    if target:
        path=section_plan_path(folder,target['id'])
        if path.exists():
            plan=json.loads(path.read_text())
            return plan if plan.get('section')==section else None
    path=plan_path(folder,section)
    plan=json.loads(path.read_text()) if path.exists() else None
    return plan if not plan or not target or plan.get('section_id')==target['id'] else None


def dashboard(root,folder,title,target=None):
    ensure(root);config=settings(folder)
    section=config.get('section_types',{}).get(target['id'],section_key(title)) if target else section_key(title)
    plan=selected_plan(folder,section,target) if section in SECTIONS else None
    if config['mode']=='off' and not (plan and 'reference_paper_ids' in plan):return None
    if section not in SECTIONS:
        return {'global':GLOBAL,'mode':config['mode'],'current_section':None,'goal':config['goal'],'available_memories':[], 'selected_plan':None,'pending_options':None,'notice':'当前章节类型未确认，请先选择章节类型；不会默认使用 Introduction 或跨章节参考。'}
    path=section_plan_path(folder,target['id']) if target else plan_path(folder,section)
    proposal_file=path.with_name(path.stem+'-proposal.json')
    if not proposal_file.exists():
        proposal_file=plan_path(folder,section).with_name(section+'-proposal.json')
    proposal=json.loads(proposal_file.read_text()) if proposal_file.exists() else None
    if proposal and (proposal.get('section')!=section or target and proposal.get('section_id')!=target['id']):proposal=None
    pending={'id':proposal['id'],'options':[{'title':o['title'],'hook':o['hook'][:250]} for o in proposal['options']],'status':'GPT 候选，未被用户选定'} if proposal else None
    global_text=(root_path(root)/'global.md').read_text()
    return {'global':global_text[:2200],'mode':config['mode'],'current_section':section,'goal':config['goal'],'available_memories':[{'author':a,'section':section,'available':read(root,a,section)['exists']} for a in AUTHORS], 'selected_plan':plan,'pending_options':pending,'notice':'每轮只给目录与当前章节计划；规则文件和例句按需读取。计划中的 hook 是写作假设，以最新原稿事实为准。'}

PLAN_SCHEMA=obj({'diagnosis':STR,'missing_information':STRINGS,'options':{'type':'array','items':obj({'title':STR,'author':{'type':'string','enum':[*AUTHORS,'mixed']},'hook':STR,'contribution_framing':STR,'paragraph_plan':STRINGS,'why_fit':STR,'risks':STRINGS,'paper_ids':STRINGS,'source_ids':STRINGS})}})

def recommend(root,folder,state,target,section,goal,mode,generate,instructions, *, paper_ids=None):
    if mode not in {'auto',*AUTHORS} or section not in SECTIONS or not isinstance(goal,str) or len(goal)>2000:raise ValueError('写作任务无效')
    strict=paper_ids is not None
    gaps=[]
    memories=[]
    catalog=[]
    if strict:
        library.paper_ids(root,paper_ids,minimum=1)
        for pid in paper_ids:
            paper=library.read(root,pid)
            if paper['done']<paper['batches']:
                raise ValueError(f"《{paper['name']}》的风格分析尚未完成")
            catalog.append({'id':pid,'name':paper['name']})
            if not any(section_key(e['section'])==section for batch in paper['analyses'] for e in batch['examples']):
                gaps.append(paper['name'])
        pool=examples(root,None,section,paper_ids)
        instructions+=(
            '\n只使用请求中的所选论文及当前章节范例作为参考资料。作者字段填写 mixed。'
            '没有对应章节范例时，仍根据当前稿给出 2–3 个可比较方案，'
            '同时说明资料缺口，并将 paper_ids 与 source_ids 留空。'
            '不得借用其他章节、未选论文或未提供的来源。'
        )
    else:
        authors=list(AUTHORS) if mode=='auto' else [mode]
        memories=[read(root,a,section) for a in authors]
        pool=[example for author in authors for example in examples(root,author,section)[:8]]
        known_papers={e['paper_id'] for e in pool}
        for paper in library.catalog(root):
            if paper['id'] not in known_papers or (mode!='auto' and author_of(paper)!=mode):
                continue
            data=library.read(root,paper['id'])
            first=data['analyses'][0] if data['analyses'] else None
            catalog.append({'id':paper['id'],'name':paper['name'],'author_sample':author_of(paper),
                            'argument_overview':first['overview'][:900] if first else '尚未分析'})
        if not pool:
            raise ValueError('该作者/章节暂无足够范例，请先补充对应论文分析，或选择其他章节')
    paper_abstract=next((s['text'][:5000] for s in state['sections'] if section_key(s['title'])=='abstract' and s.get('initialized')),None)
    current={'title':target.get('title') if target else '', 'text':target.get('text','')[:16000] if target else '', 'abstract':paper_abstract,'section_titles':[s['title'] for s in state['sections']]}
    if target and target.get('selected_passage'):
        from paragraph_selection import narrative_context
        current.update(text=target['selected_passage']['text'], narrative_context=narrative_context(target), scope='selected_passage')
    material={'task':goal,'section':section,'current_paper':current,'mode':mode,
              'rules':[{'author':m['author'],'text':m['text']} for m in memories],
              'candidate_papers':catalog,'examples':pool}
    if strict:
        material['papers_without_section_examples']=gaps
    result=json_result(generate,instructions,material,PLAN_SCHEMA,'writing_strategy')
    if not 2<=len(result['options'])<=3:raise ValueError('需要2–3个可比较方案')
    pids={p['id'] for p in catalog};sources={e['source_id']:e for e in pool}
    for option in result['options']:
        option_papers=set(option['paper_ids'])
        if not option_papers.issubset(pids) or not strict and (not option_papers or len(option_papers)>3):
            raise ValueError('推荐论文不在已读范围')
        source_ids=list(dict.fromkeys(option['source_ids']))
        if any(sid not in sources for sid in source_ids):
            raise ValueError('方案引用了未读取的范例')
        cited_papers={sources[sid]['paper_id'] for sid in source_ids}
        if (strict and (option_papers!=cited_papers or bool(pool)!=bool(source_ids))
                or not strict and (not source_ids or not cited_papers.issubset(option_papers))):
            raise ValueError('方案参考论文与原文依据不匹配')
        option['sources']=[{'source_id':sid,'paper':sources[sid]['paper'],'paper_id':sources[sid]['paper_id'],'page':sources[sid]['page']} for sid in source_ids]
    if len(json.dumps(result,ensure_ascii=False))>18000:raise ValueError('写作方案过长，请缩小任务')
    result.update(section=section,section_id=target.get('id') if target else None,base_version=(target.get('versions') or [{}])[-1].get('id') if target else None,goal=goal,mode=mode,id=uuid.uuid4().hex)
    if strict:
        result.update(reference_paper_ids=paper_ids,papers_without_section_examples=gaps)
    library.write(Path(folder)/'.agent/strategy-proposals'/f"{result['id']}.json",result)
    path=section_plan_path(folder,target['id']) if strict else plan_path(folder,section)
    library.write(path.with_name(path.stem+'-proposal.json'),result)
    return result

def adopt(folder,state,proposal_id,index):
    if not re.fullmatch('[a-f0-9]{32}',str(proposal_id)) or type(index) is not int:raise ValueError('方案标识无效')
    proposal=json.loads((Path(folder)/'.agent/strategy-proposals'/f'{proposal_id}.json').read_text())
    if not 0<=index<len(proposal['options']):raise ValueError('方案序号无效')
    target=next((s for s in state['sections'] if s['id']==proposal['section_id']),None)
    if not target or (target.get('versions') or [{}])[-1].get('id')!=proposal['base_version']:raise ValueError('当前章节已更新，请重新推荐方案')
    config=settings(folder)
    if ('reference_paper_ids' in proposal and
            config.get('section_types',{}).get(target['id'],section_key(target['title']))!=proposal['section']):
        raise ValueError('章节类型已变更，请重新生成方案')
    result={'status':'用户选定的写作计划，事实仍需核对','section_id':target['id'],'base_version':proposal['base_version'],
            'section':proposal['section'],'goal':proposal['goal'],'option':proposal['options'][index]}
    if 'reference_paper_ids' in proposal:
        result['reference_paper_ids']=proposal['reference_paper_ids']
    path=section_plan_path(folder,target['id'])
    prior=selected_plan(folder,proposal['section'],target)
    if path.exists():
        prior=json.loads(path.read_text())
    if prior:
        library.write(Path(folder)/'.agent/strategy-history'/f'{uuid.uuid4().hex}.json',prior)
    library.write(path,result)
    if 'reference_paper_ids' not in proposal:
        config['mode']=proposal['mode']
    config.setdefault('section_types',{})
    config['section_types'][target['id']]=proposal['section'];library.write(Path(folder)/'writing-strategy.json',config)
    return result

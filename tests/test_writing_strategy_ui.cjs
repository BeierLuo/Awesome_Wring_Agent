const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {test} = require('node:test');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const dom = new JSDOM(fs.readFileSync(path.join(root,'ui/index.html'),'utf8'),
    {url:'http://127.0.0.1/',runScripts:'outside-only'});
  const w = dom.window;
  const el = id => w.document.getElementById(id);
  t.after(() => w.close());
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; };
  w.eval(`
    var $=id=>document.getElementById(id), project={id:'paper',name:'Manuscript'},
      busy=false, loadingFile=false, target={id:'one',title:'Introduction'}, thread={};
    function selected(){return target}
    function active(){return thread}
    function localStatus(){}
    async function persist(){return true}
    $('library-open').onclick=()=>{$('library-dialog').showModal()};
  `);
  const selections = new Map();
  const types = {one:'introduction',two:'method'};
  const papers = [
    {id:'old',name:'Existing paper',collection:'default',author:'hongxin',done:1,batches:1},
    {id:'pending',name:'Unclassified paper',collection:'default',done:0,batches:2},
  ];
  const groups = [{id:'default',name:'Default library'}];
  const requests = [];
  const errors = {};
  const results = new Map();
  const option = {title:'Gap first',hook:'Start from the gap',contribution_framing:'Scope',
    paragraph_plan:['Outline the gap'],why_fit:'Fits the manuscript',risks:[],
    sources:[{paper:'Existing paper',page:3}]};
  let failBatch = false;
  w.uploadReferencePDF = async (file,collection) => {
    requests.push({url:'/upload',body:{name:file.name,collection}});
    const paper = {id:'upload',name:file.name,collection,done:0,batches:1};
    papers.push(paper);
    return paper;
  };
  w.libraryAPI = async (url,body) => {
    requests.push({url,body});
    if (url.startsWith('/strategy?')) {
      const id = new URLSearchParams(url.split('?')[1]).get('sectionId');
      return {
        sections:{introduction:'Introduction',motivation:'Motivation',method:'Method'},
        section:types[id], selection:selections.get(id)||{collection:'default',paper_ids:[],goal:''},
        dashboard:{selected_plan:results.get(id)},
      };
    }
    if (url==='/collections' && !body) return {collections:groups,items:structuredClone(papers)};
    if (url==='/collections') {
      assert.equal(body.action,'create');
      groups.push({id:'methods',name:body.name});
      return {id:'methods'};
    }
    if (url==='/section-type') {
      if (errors.section) throw new Error(errors.section);
      types[body.sectionId] = body.section;
      return {};
    }
    if (url==='/section-selection') {
      selections.set(body.sectionId,structuredClone(body));
      return body;
    }
    if (url==='/analyze') {
      const paper = papers.find(item=>item.id===body.paper_id);
      assert.ok(el('strategy-recommend').disabled);
      assert.match(el('strategy-status').textContent,new RegExp(paper.name+' · '+(paper.done+1)+'/'+paper.batches));
      if (failBatch && paper.done===1) throw new Error('Synthetic quota failure');
      paper.done++;
      return structuredClone(paper);
    }
    if (url==='/recommend') {
      assert.ok(el('strategy-recommend').disabled);
      assert.ok(body.paper_ids.every(id=>papers.find(p=>p.id===id).done===papers.find(p=>p.id===id).batches));
      return {id:'proposal',diagnosis:'Compare the two routes',missing_information:[],
        papers_without_section_examples:['Unclassified paper'],options:[option,option]};
    }
    if (url==='/adopt-strategy') {
      const saved = {option,goal:'Clarify the gap'};
      results.set(body.sectionId,saved);
      return saved;
    }
    throw new Error('Unexpected request '+url);
  };
  w.eval(fs.readFileSync(path.join(root,'ui/writing-strategy.js'),'utf8'));
  return {w,el,requests,selections,types,errors,papers,groups,fail(value) { failBatch=value; }};
}

async function selectPaper(el,id) {
  const checkbox = el('strategy-papers').querySelector('input[value="'+id+'"]');
  checkbox.checked = true;
  await checkbox.onchange();
}

test('chapter type saves on change, retries failures and rejects a stale section', async t => {
  const {w,el,requests,types,errors} = fixture(t);
  await el('library-open').onclick();
  assert.match(el('strategy-current').textContent,/Manuscript \/ Introduction/);
  assert.equal(el('strategy-section-save'),null);
  const type = el('strategy-section');
  type.value='motivation';
  await type.onchange();
  assert.equal(types.one,'motivation');
  assert.match(el('strategy-section-status').textContent,/已保存/);
  errors.section='Save failed';
  type.value='method';
  await type.onchange();
  assert.equal(type.value,'motivation');
  assert.equal(el('strategy-section-status').textContent,'Save failed');
  const count = requests.length;
  w.eval("target={id:'two',title:'Method'}");
  await type.onchange();
  assert.equal(requests.length,count);
  el('strategy-close').click();
  w.eval('target=null');
  await el('library-open').onclick();
  assert.equal(el('library-dialog').open,true);
});

test('creates and switches libraries, filters and uploads while retaining per-section choices', async t => {
  const {w,el,selections,requests} = fixture(t);
  await el('library-open').onclick();
  el('strategy-authors').querySelector('[data-author="hongxin"]').click();
  assert.equal(el('strategy-papers').querySelectorAll('input').length,1);
  await el('strategy-select-visible').onclick();
  assert.deepEqual([...selections.get('one').paper_ids],['old']);
  el('strategy-collection-new').click();
  el('strategy-collection-name').value='My methods';
  await el('strategy-collection-create').onclick();
  assert.equal(el('strategy-collection').value,'methods');
  const input = el('strategy-upload');
  Object.defineProperty(input,'files',{value:[{name:'Paper.pdf'}]});
  await input.onchange({target:input});
  assert.deepEqual([...selections.get('one').paper_ids],['old','upload']);
  assert.equal(requests.find(request=>request.url==='/upload').body.collection,'methods');
  assert.equal(el('strategy-papers').querySelector('input[value="upload"]').checked,true);
  el('strategy-close').click();
  w.eval("target={id:'two',title:'Method'}");
  await el('library-open').onclick();
  assert.equal(el('strategy-collection').value,'default');
  assert.equal(el('strategy-papers').querySelectorAll('input:checked').length,0);
  el('strategy-close').click();
  w.eval("target={id:'one',title:'Introduction'}");
  await el('library-open').onclick();
  assert.equal(el('strategy-collection').value,'methods');
  assert.equal(el('strategy-papers').querySelector('input[value="upload"]').checked,true);
  assert.match(el('strategy-selected-count').textContent,/2/);
});

test('automatically analyzes selected papers, resumes failed batches, and preserves selection on adoption', async t => {
  const {el,requests,selections,fail} = fixture(t);
  await el('library-open').onclick();
  await selectPaper(el,'old');
  await selectPaper(el,'pending');
  fail(true);
  await el('strategy-recommend').onclick();
  const first = requests.filter(r=>r.url==='/analyze');
  assert.deepEqual(first.map(r=>r.body.paper_id),['pending','pending']);
  assert.equal(requests.filter(r=>r.url==='/recommend').length,0);
  assert.match(el('strategy-status').textContent,/Unclassified paper[\s\S]*Synthetic quota failure[\s\S]*已完成批次已保留/);
  assert.match(el('strategy-papers').textContent,/1\/2/);
  fail(false);
  const generation = el('strategy-recommend').onclick();
  await el('strategy-recommend').onclick();
  await generation;
  assert.equal(requests.filter(r=>r.url==='/analyze').length,3);
  const plans = requests.filter(r=>r.url==='/recommend');
  assert.equal(plans.length,1);
  assert.deepEqual([...plans[0].body.paper_ids],['old','pending']);
  assert.match(el('strategy-options').textContent,/缺少当前章节范例：Unclassified paper/);
  assert.match(el('strategy-options').textContent,/Existing paper 第 3 页/);
  await el('strategy-options').querySelector('button').onclick();
  assert.equal(el('strategy-dialog').open,false);
  assert.match(el('prompt').value,/Gap first/);
  assert.deepEqual([...selections.get('one').paper_ids],['old','pending']);
  await el('library-open').onclick();
  assert.match(el('strategy-options').textContent,/已选方案：Gap first/);
  assert.equal(el('strategy-papers').querySelectorAll('input:checked').length,2);
});

const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const nodes = new Map();

function makeNode() {
  return {
    value: '',
    textContent: '',
    hidden: false,
    disabled: false,
    checked: false,
    open: false,
    className: '',
    children: [],
    options: [],
    listeners: {},
    attributes: {},
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(k, fn) { (this.listeners[k] ??= []).push(fn); },
    dispatchEvent(e) { for (const fn of this.listeners[e.type] || []) fn(e); },
    append(...x) { this.children.push(...x); },
    replaceChildren(...x) { this.children = x; this.options = x; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() { this.focused = true; },
    click() { if (this.onclick) this.onclick(); },
  };
}

const WorkspaceCore = require(path.join(root, 'ui/workspace-core.js'));
const sec = {
  id: 'sec-rw',
  title: 'Related Work',
  filename: '001-rw.tex',
  source_file: 'main.tex',
  format: 'latex',
  initialized: true,
  versions: [{ id: 'v1', text: 'Original related work.' }],
  text: 'Original related work.',
};

let currentSec = sec;
let modeSet = 'discuss';
const apiCalls = [];
const ctx = {
  WorkspaceCore,
  URLSearchParams,
  Option: function (text, value) { return { textContent: text, value }; },
  Event,
  navigator: { clipboard: { writeText: async () => {} } },
  document: {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, makeNode());
      return nodes.get(id);
    },
    createElement() { return makeNode(); },
  },
  $: id => ctx.document.getElementById(id),
  busy: false,
  loadingFile: false,
  project: { id: 'p1', name: 'Demo', latex: { main: 'main.tex' } },
  selected() { return currentSec; },
  setConversationMode(m) { modeSet = m; },
  renderSections() {},
  setBusy() {},
  localStatus() {},
  renderEntry(entry) {
    const el = makeNode();
    el.className = 'message ' + entry.role;
    return el;
  },
  async loadProject() {},
  async localAPI(url, opts) {
    apiCalls.push({ url, opts });
    if (url.startsWith('/api/bib/overview')) {
      return {
        is_latex: true,
        bib_files: ['refs.bib'],
        default_bib: 'refs.bib',
        total_entries: 1,
        keys: ['du2024haloscope'],
        recent: [{ key: 'du2024haloscope', title: 'HaloScope', author: 'Xuefeng Du', year: '2024', venue: 'NeurIPS', file: 'refs.bib' }],
        cited_papers: [{ id: 'abcd1234', name: 'halo.pdf', title: 'HaloScope', cite_key: 'du2024haloscope', pages: 12 }],
        selected_paper_ids: ['abcd1234'],
      };
    }
    if (url === '/api/bib/extract') {
      const body = JSON.parse(opts.body);
      if (body.query === 'Logit Normalization') {
        return {
          source: 'title_search',
          candidates: [{ source: 'crossref', id: '10.1234/logit', title: 'LogitNorm', author: 'Hongxin Wei', year: '2022', venue: 'ICML' }],
        };
      }
      return {
        bibtex: '@article{wei2022logit,\n  title={LogitNorm},\n  author={Hongxin Wei},\n  year={2022}\n}',
        key: 'wei2022logit',
        source: 'crossref',
        duplicate: null,
      };
    }
    if (url === '/api/bib/append') {
      return { bib_file: 'refs.bib', key: 'wei2022logit', title: 'LogitNorm' };
    }
    if (url === '/api/bib/section-papers') {
      return { section_id: 'sec-rw', paper_ids: ['abcd1234'] };
    }
    throw new Error('Unexpected URL ' + url);
  },
};

vm.createContext(ctx);
for (const m of fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8').matchAll(/id="([^"]+)"/g)) {
  ctx.document.getElementById(m[1]);
}
vm.runInContext(fs.readFileSync(path.join(root, 'ui/bib-assistant.js'), 'utf8'), ctx);

(async () => {
  // 1. Open dialog & load overview
  await nodes.get('bib-open').onclick();
  assert.equal(nodes.get('bib-dialog').open, true);
  assert.match(nodes.get('bib-summary').textContent, /refs\.bib/);
  assert.equal(nodes.get('bib-entry-list').children.length, 1);

  // 2. Title search shows candidates, picking one generates BibTeX & appends to refs.bib
  nodes.get('bib-query').value = 'Logit Normalization';
  await nodes.get('bib-extract').onclick();
  assert.equal(nodes.get('bib-candidates').hidden, false);
  assert.equal(nodes.get('bib-candidates').children.length, 1);
  await nodes.get('bib-candidates').children[0].children[1].onclick();
  assert.equal(nodes.get('bib-candidates').hidden, true);
  assert.equal(nodes.get('bib-preview-wrap').hidden, false);
  assert.match(nodes.get('bib-source-badge').textContent, /Crossref/);
  await nodes.get('bib-append').onclick();
  assert.ok(apiCalls.some(c => c.url === '/api/bib/append'));

  // 3. Hallucination citation guard on latex-edit reply
  const badReply = {
    id: 'm1',
    role: 'model',
    mode: 'revise',
    baseVersion: 'v1',
    text: '```latex-edit\n' + JSON.stringify({
      edits: [{ old: 'Original related work.', new: 'See \\cite{du2024haloscope,invented2026}.' }],
    }) + '\n```',
  };
  const card = ctx.renderEntry(badReply);
  assert.equal(card.children.length, 1);
  assert.equal(card.children[0].className, 'bib-hallucination-warn');
  assert.match(card.children[0].children[0].textContent, /invented2026/);

  const goodReply = {
    id: 'm2',
    role: 'model',
    mode: 'revise',
    baseVersion: 'v1',
    text: '```latex-edit\n' + JSON.stringify({
      edits: [{ old: 'Original related work.', new: 'See \\cite{du2024haloscope}.' }],
    }) + '\n```',
  };
  const goodCard = ctx.renderEntry(goodReply);
  assert.equal(goodCard.children.length, 0);

  // 4. Compare bar shows only for Related Work / Introduction and prefills comparison prompt
  assert.equal(nodes.get('bib-compare-bar').hidden, false);
  assert.match(nodes.get('bib-pick-compare').textContent, /1/);
  await nodes.get('bib-run-compare').onclick();
  assert.equal(modeSet, 'revise');
  assert.match(nodes.get('prompt').value, /HaloScope/);
  assert.match(nodes.get('prompt').value, /du2024haloscope/);

  currentSec = { ...sec, id: 'sec-method', title: 'Method' };
  ctx.renderSections();
  assert.equal(nodes.get('bib-compare-bar').hidden, true);

  currentSec = { ...sec, id: 'sec-intro', title: 'Introduction' };
  ctx.renderSections();
  assert.equal(nodes.get('bib-compare-bar').hidden, false);

  console.log('bib assistant UI tests passed: 4/4');
})();

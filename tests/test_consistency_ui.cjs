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
    open: false,
    className: '',
    children: [],
    listeners: {},
    attributes: {},
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(k, fn) { (this.listeners[k] ??= []).push(fn); },
    dispatchEvent(e) { for (const fn of this.listeners[e.type] || []) fn(e); },
    append(...x) { this.children.push(...x); },
    replaceChildren(...x) { this.children = x; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() { this.focused = true; },
  };
}

let modeSet = 'revise';
let statusMsg = '';
let renderSectionsCalls = 0;
let renderChatCalls = 0;

const ctx = {
  document: {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, makeNode());
      return nodes.get(id);
    },
    createElement() { return makeNode(); },
  },
  Event,
  $: id => ctx.document.getElementById(id),
  busy: false,
  loadingFile: false,
  project: { id: 'p1', name: 'Demo' },
  sections: [
    { id: 'sec-1', title: 'Abstract', input: '' },
    { id: 'sec-2', title: 'Experiments', input: '' },
  ],
  selectedSection: 0,
  active() { return ctx.sections[ctx.selectedSection]; },
  renderSections() { renderSectionsCalls++; },
  renderChat() { renderChatCalls++; },
  setConversationMode(m) { modeSet = m; },
  localStatus(t) { statusMsg = t; },
  async localAPI(url) {
    if (url === '/api/consistency/check') {
      return {
        summary: {
          total: 2, errors: 1, warnings: 1, info: 0,
          by_category: { citation: 1, notation: 0, terminology: 0, numbers: 1 },
          scanned_sections: 2, total_sections: 2, uninitialized_sections: [],
          is_latex: true, bib_files: ['refs.bib'], bib_entries: 5,
        },
        issues: [
          {
            id: 'citation-missing-foo',
            category: 'citation',
            severity: 'error',
            title: '未定义的引用键：foo',
            detail: 'refs.bib 中不存在 foo',
            locations: [{ section_id: 'sec-1', section_title: 'Abstract', line: 3, excerpt: '\\cite{foo}' }],
          },
          {
            id: 'numbers-mismatch-1',
            category: 'numbers',
            severity: 'warning',
            title: '跨章节数值疑似不一致：3.2% vs 3.1%',
            detail: '摘要与实验存在差异',
            locations: [{ section_id: 'sec-2', section_title: 'Experiments', line: 8, excerpt: '3.1%' }],
          },
        ],
      };
    }
    if (url === '/api/consistency/deep-review') {
      return {
        summary: '发现 1 处语义差异',
        issues: [{
          id: 'ai-consistency-1',
          category: 'numbers',
          severity: 'warning',
          source: 'assistant',
          title: '结论表述偏强',
          detail: '表 2 有一项指标低于基线',
          locations: [{ section_id: 'sec-2', section_title: 'Experiments', line: null, excerpt: 'Table 2' }],
        }],
      };
    }
    throw new Error('Unexpected URL ' + url);
  },
};

vm.createContext(ctx);
for (const m of fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8').matchAll(/id="([^"]+)"/g)) {
  ctx.document.getElementById(m[1]);
}
vm.runInContext(fs.readFileSync(path.join(root, 'ui/consistency.js'), 'utf8'), ctx);

function findButtons(node, cls, out = []) {
  if (node.className === cls) out.push(node);
  for (const ch of node.children || []) findButtons(ch, cls, out);
  return out;
}

(async () => {
  await nodes.get('consistency-open').onclick();
  assert.equal(nodes.get('consistency-dialog').open, true);
  assert.equal(nodes.get('consistency-list').children.length, 2);
  assert.match(nodes.get('consistency-summary').textContent, /扫描章节：2\/2/);

  // Filter by category
  nodes.get('consistency-category').value = 'citation';
  nodes.get('consistency-category').onchange();
  assert.equal(nodes.get('consistency-list').children.length, 1);

  // Reset filter and run deep review
  nodes.get('consistency-category').value = 'all';
  nodes.get('consistency-category').onchange();
  await nodes.get('consistency-deep').onclick();
  assert.equal(nodes.get('consistency-list').children.length, 3);

  // Jump to section on second issue (Experiments -> index 1)
  const jumpBtns = findButtons(nodes.get('consistency-list'), 'consistency-jump');
  jumpBtns[1].onclick();
  assert.equal(ctx.selectedSection, 1);
  assert.equal(nodes.get('consistency-dialog').open, false);
  assert.ok(renderSectionsCalls >= 1 && renderChatCalls >= 1);

  // Discuss action switches to discuss mode and prefills prompt without sending
  nodes.get('consistency-dialog').open = true;
  const discussBtns = findButtons(nodes.get('consistency-list'), 'consistency-discuss');
  discussBtns[0].onclick();
  assert.equal(modeSet, 'discuss');
  assert.equal(ctx.selectedSection, 0);
  assert.match(nodes.get('prompt').value, /未定义的引用键：foo/);
  assert.equal(nodes.get('prompt').focused, true);
  assert.match(statusMsg, /仅讨论/);

  // Revise action switches to revise mode and appends instruction
  nodes.get('prompt').value = '';
  const reviseBtns = findButtons(nodes.get('consistency-list'), 'consistency-revise');
  reviseBtns[1].onclick();
  assert.equal(modeSet, 'revise');
  assert.equal(ctx.selectedSection, 1);
  assert.match(nodes.get('prompt').value, /跨章节数值疑似不一致/);

  console.log('consistency UI tests passed: 1/1');
})();

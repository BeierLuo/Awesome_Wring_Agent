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
    checked: true,
    className: '',
    children: [],
    listeners: {},
    attributes: {},
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(k, fn) { (this.listeners[k] ??= []).push(fn); },
    dispatchEvent(e) { for (const fn of this.listeners[e.type] || []) fn(e); },
    append(...x) { this.children.push(...x); },
    focus() { this.focused = true; },
  };
}

let modeSet = 'discuss';
let statusMsg = '';
let submitted = 0;

const WorkspaceCore = require(path.join(root, 'ui/workspace-core.js'));

const sec = {
  id: 'sec-intro',
  title: 'Introduction',
  filename: '001-intro.tex',
  source_file: 'main.tex',
  format: 'latex',
  initialized: true,
  versions: [{ id: 'v1', text: '' }],
  text: 'In this paper, we propose a very long redundant introduction with $\\mathcal{L} = 1$ that improves accuracy by 3.2\\% over baselines \\cite{smith2024} as shown in Section~\\ref{sec:exp}.',
};
sec.versions[0].text = sec.text;

const ctx = {
  WorkspaceCore,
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
  selected() { return sec; },
  setConversationMode(m) { modeSet = m; },
  localStatus(t) { statusMsg = t; },
  setBusy() {},
  renderEntry(entry) {
    const el = makeNode();
    el.className = 'message ' + entry.role;
    return el;
  },
};

vm.createContext(ctx);
for (const m of fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8').matchAll(/id="([^"]+)"/g)) {
  ctx.document.getElementById(m[1]);
}
nodes.get('tighten-panel').hidden = true;
nodes.get('quick-tools-menu').hidden = true;
nodes.get('tighten-target-type').value = 'percent';
nodes.get('tighten-percent').value = '15';
nodes.get('tighten-lines').value = '6';
nodes.get('form').requestSubmit = () => { submitted++; };

vm.runInContext(fs.readFileSync(path.join(root, 'ui/tighten.js'), 'utf8'), ctx);

// 1. Core prompt builder & impact analyzer
const promptLines = ctx.TightenCore.buildTightenPrompt({ targetType: 'lines', lines: 8, hasSelection: true });
assert.match(promptLines, /当前选中段落/);
assert.match(promptLines, /挤出约 8 行/);
assert.match(promptLines, /\\cite/);

const cleanAfter = 'We propose an introduction with $\\mathcal{L} = 1$ improving accuracy by 3.2\\% \\cite{smith2024} (Section~\\ref{sec:exp}).';
const cleanImpact = ctx.TightenCore.analyzeTightenImpact(sec.text, cleanAfter);
assert.equal(cleanImpact.hasWarnings, false);
assert.ok(cleanImpact.savedChars > 0 && cleanImpact.savedPercent > 0 && cleanImpact.estimatedSavedLines > 0);

const brokenAfter = 'We propose a shorter introduction improving accuracy over baselines.';
const brokenImpact = ctx.TightenCore.analyzeTightenImpact(sec.text, brokenAfter);
assert.equal(brokenImpact.hasWarnings, true);
assert.deepEqual([...brokenImpact.missingCitations], ['smith2024']);
assert.deepEqual([...brokenImpact.missingLabels], ['sec:exp']);
assert.equal(brokenImpact.lostMathBlocks, 1);
assert.ok(brokenImpact.missingNumbers.includes('3.2%'));
const humanizer = ctx.TightenCore.analyzeHumanizerChanges;
const protectedText = String.raw`In 5 trials, $x=1$ and \cite{a} \cite{a}, see \label{sec:a}.`;
const changed = humanizer(protectedText, protectedText.replace('5 trials','6 trials').replace('$x=1$','$x=2$').replace('\\cite{a} ', '').replace('\\label','\\ref'));
assert.deepEqual([...changed.citations], ['\\cite{a}']);
assert.deepEqual([...changed.references], ['\\label{sec:a}', '\\ref{sec:a}']);
assert.deepEqual([...changed.formulas], ['$x=1$', '$x=2$']);
assert.deepEqual([...changed.numbers], ['5', '6']);

// 2. Quick tools menu opens, closes when Tighten to Fit is clicked, and fills prompt without submitting
nodes.get('quick-tools-open').onclick();
assert.equal(nodes.get('quick-tools-menu').hidden, false);
nodes.get('tighten-open').onclick();
assert.equal(nodes.get('quick-tools-menu').hidden, true);
assert.equal(nodes.get('tighten-panel').hidden, false);
assert.match(nodes.get('tighten-scope').textContent, /Introduction/);

nodes.get('tighten-fill').onclick();
assert.equal(modeSet, 'revise');
assert.equal(submitted, 0);
assert.equal(nodes.get('tighten-panel').hidden, true);
assert.match(nodes.get('prompt').value, /压缩约 15%/);
assert.equal(nodes.get('prompt').focused, true);
assert.match(statusMsg, /已填入压页瘦身指令/);

// 3. UI direct run submits form
nodes.get('tighten-open').onclick();
nodes.get('tighten-target-type').value = 'lines';
nodes.get('tighten-target-type').onchange();
assert.equal(nodes.get('tighten-lines').hidden, false);
assert.equal(nodes.get('tighten-percent').hidden, true);
nodes.get('tighten-run').onclick();
assert.equal(submitted, 1);
assert.match(nodes.get('prompt').value, /挤出约 6 行/);

// 4. renderEntry attaches stats & guardrail banner for tighten replies
const okReply = {
  id: 'm1',
  role: 'model',
  mode: 'revise',
  baseVersion: 'v1',
  request: '请对当前选中章节执行精准压页瘦身',
  text: '```latex-edit\n' + JSON.stringify({ edits: [{ old: sec.text, new: cleanAfter }] }) + '\n```',
};
const okCard = ctx.renderEntry(okReply);
assert.equal(okCard.children.length, 1);
assert.equal(okCard.children[0].className, 'tighten-report');
assert.match(okCard.children[0].children[0].textContent, /瘦身统计/);
assert.match(okCard.children[0].children[1].textContent, /红线守护通过/);

const badReply = {
  id: 'm2',
  role: 'model',
  mode: 'revise',
  baseVersion: 'v1',
  request: '请对当前选中章节执行精准压页瘦身',
  text: '```latex-edit\n' + JSON.stringify({ edits: [{ old: sec.text, new: brokenAfter }] }) + '\n```',
};
const badCard = ctx.renderEntry(badReply);
assert.equal(badCard.children[0].className, 'tighten-report has-warning');
assert.match(badCard.children[0].children[1].textContent, /红线守护告警/);
assert.match(badCard.children[0].children[1].textContent, /smith2024/);

console.log('tighten UI tests passed: 4/4');

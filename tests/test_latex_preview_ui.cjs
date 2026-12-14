const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function makeNode(tag = 'div') {
  return {
    tag,
    textContent: '',
    className: '',
    title: '',
    hidden: false,
    children: [],
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      contains(c) { return this.set.has(c); },
    },
    append(...items) {
      for (const it of items) {
        if (typeof it === 'string') this.children.push({ tag: '#text', textContent: it });
        else this.children.push(it);
      }
    },
    replaceChildren(...items) { this.children = []; this.append(...items); },
    insertBefore(node, ref) {
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, node);
      else this.children.push(node);
    },
    setAttribute() {},
  };
}

function collectText(node) {
  if (!node) return '';
  if (node.tag === '#text') return node.textContent;
  return (node.textContent || '') + (node.children || []).map(collectText).join('');
}

function findByClass(node, cls, out = []) {
  if (!node) return out;
  if (String(node.className || '').split(/\s+/).includes(cls)) out.push(node);
  for (const ch of node.children || []) findByClass(ch, cls, out);
  return out;
}

const ctx = {
  document: {
    createElement(tag) { return makeNode(tag); },
    createTextNode(text) { return { tag: '#text', textContent: text }; },
  },
  window: {},
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), ctx);

// 1. Reading view turns \subsection and \cite into clean heading and citation pill
const readBox = makeNode();
ctx.LatexPreview.renderReading(
  readBox,
  '\\subsection{Incomplete Multi-view Learning} Recently, RIML \\cite{Chen_2025} addresses \\textbf{biased} missing views.'
);
const h2s = findByClass(readBox, 'lp-h2');
const cites = findByClass(readBox, 'lp-cite');
assert.equal(h2s.length, 1);
assert.match(collectText(h2s[0]), /Incomplete Multi-view Learning/);
assert.equal(cites.length, 1);
assert.equal(cites[0].textContent, '[Chen_2025]');
assert.ok(!collectText(readBox).includes('\\subsection'));
assert.ok(!collectText(readBox).includes('\\cite'));

// 2. Word-level diff highlights deleted and inserted words cleanly
const diffBox = makeNode();
ctx.LatexPreview.renderDiff(
  diffBox,
  'PIMIMC associates views. Despite their effectiveness, methods fail.',
  'PIMIMC associates views. Recently, RIML \\cite{Chen_2025} helps. Despite their effectiveness, methods improve.'
);
const insNodes = findByClass(diffBox, 'lp-ins');
const delNodes = findByClass(diffBox, 'lp-del');
assert.ok(insNodes.length >= 1);
assert.ok(delNodes.length >= 1);
assert.match(insNodes.map(collectText).join(' '), /RIML/);
assert.match(insNodes.map(collectText).join(' '), /\[Chen_2025\]/);
assert.match(delNodes.map(collectText).join(' '), /fail/);

// 3. Long chapter with single localized insertion still produces precise word-level diff (no whole-paragraph red strikeout)
const longPrefix = 'This is a long unchanged prefix sentence. '.repeat(80);
const longSuffix = ' This is a long unchanged suffix sentence.'.repeat(80);
const longOps = ctx.LatexPreview.computeDiff(
  longPrefix + 'Original ending.' + longSuffix,
  longPrefix + 'Recently, RIML \\cite{Chen_2025} helps. Original ending.' + longSuffix
);
assert.equal(longOps.filter(o => o.type === 'del' && o.text.trim()).length, 0);
assert.equal(longOps.filter(o => o.type === 'ins' && o.text.trim()).length, 1);

// 4. applyPartialEdits applies selected/edited hunks safely without touching unselected passages
const baseSection = 'First paragraph old. Second paragraph old. Third paragraph old.';
const partialResult = ctx.LatexPreview.applyPartialEdits(baseSection, [
  { old: 'First paragraph old.', new: 'First paragraph user-edited.' },
  { old: 'Third paragraph old.', new: 'Third paragraph revised.' },
]);
assert.equal(partialResult, 'First paragraph user-edited. Second paragraph old. Third paragraph revised.');
assert.throws(() => ctx.LatexPreview.applyPartialEdits(partialResult, [
  { old: 'First paragraph old.', new: 'Again' },
]), /原文不存在或已采用/);

// 5. Interactive chat edit card supports inline editing + per-hunk accept + apply selected
(async () => {
  const section = { id: 'sec1', text: 'Alpha old.\nBeta old.', versions: [{ id: 'v1' }], pending: null };
  let persisted = 0;
  const copied = [];
  const iCtx = {
    $: () => null,
    navigator: { clipboard: { writeText: async text => { copied.push(text); } } },
    document: {
      createElement(tag) {
        const n = makeNode(tag);
        n.classList.toggle = (c, f) => { if (f) n.classList.add(c); else n.classList.set.delete(c); };
        n.before = node => { iCtx._inserted = node; };
        return n;
      },
      createTextNode(text) { return { tag: '#text', textContent: text }; },
    },
    window: {},
    selected: () => section,
    WorkspaceCore: {
      commit(s, text) { s.text = text; s.versions.push({ id: 'v' + (s.versions.length + 1) }); },
    },
    persist: async () => { persisted++; return true; },
    renderSections: () => {},
    renderDraft: () => {},
    renderEntry(entry) {
      const pre = iCtx.document.createElement('pre');
      const code = iCtx.document.createElement('code');
      code.textContent = JSON.stringify({ edits: entry.edits });
      pre.querySelector = sel => sel === 'code' ? code : null;
      const adoptBtn = iCtx.document.createElement('button');
      adoptBtn.className = 'adopt-button';
      iCtx._adoptBtn = adoptBtn;
      const replyCopyBtn = iCtx.document.createElement('button');
      replyCopyBtn.className = 'copy-reply-button';
      iCtx._replyCopyBtn = replyCopyBtn;
      const prefBtn = iCtx.document.createElement('button');
      prefBtn.className = 'pref-used-button';
      prefBtn.textContent = '本轮偏好 · 1 条';
      iCtx._prefBtn = prefBtn;
      const box = iCtx.document.createElement('article');
      box.querySelector = sel => sel === '.pref-used-button' ? prefBtn : null;
      box.querySelectorAll = sel => {
        if (sel === 'pre') return [pre];
        if (sel.includes('adopt-button')) return [adoptBtn, replyCopyBtn];
        return [];
      };
      box.append(pre, adoptBtn, replyCopyBtn, prefBtn);
      return box;
    },
  };
  vm.createContext(iCtx);
  vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx);
  iCtx.renderEntry({
    edits: [
      { old: 'Alpha old.', new: 'Alpha AI.' },
      { old: 'Beta old.', new: 'Beta AI.' },
    ],
  });
  const card = iCtx._inserted;
  assert.ok(card, 'Interactive edit card inserted before pre');
  assert.equal(iCtx._adoptBtn.hidden, true, 'Redundant adopt buttons hidden when interactive diff card is shown');
  assert.equal(iCtx._replyCopyBtn.hidden, true, 'Whole-reply copy button hidden when per-paragraph copy is available');
  const headActions = findByClass(card, 'lp-edit-head-actions')[0];
  assert.equal(headActions.children.at(-1), iCtx._prefBtn, 'Turn preference button sits to the right of View raw JSON');
  const copyBtns = findByClass(card, 'lp-chunk-copy-btn');
  const editBtns = findByClass(card, 'lp-chunk-edit-btn');
  const doneBtns = findByClass(card, 'lp-chunk-done-btn');
  const acceptBtns = findByClass(card, 'lp-chunk-accept-btn');
  const undoBtns = findByClass(card, 'lp-chunk-undo-btn');
  const editors = findByClass(card, 'lp-chunk-editor');
  assert.equal(copyBtns.length, 2);
  assert.equal(editBtns.length, 2);
  assert.equal(undoBtns.length, 2);

  // Edit hunk #1 inline, copy only hunk #1, then accept only hunk #1
  editBtns[0].onclick();
  editors[0].value = 'Alpha custom.';
  doneBtns[0].onclick();
  copyBtns[0].onclick();
  assert.deepEqual(copied, ['Alpha custom.']);
  await acceptBtns[0].onclick();
  assert.equal(section.text, 'Alpha custom.\nBeta old.');
  assert.equal(persisted, 1);
  assert.equal(acceptBtns[0].hidden, true);
  assert.equal(undoBtns[0].hidden, false);

  // Undo hunk #1 restores only hunk #1 back to original and allows re-applying
  await undoBtns[0].onclick();
  assert.equal(section.text, 'Alpha old.\nBeta old.');
  assert.equal(persisted, 2);
  assert.equal(undoBtns[0].hidden, true);
  assert.equal(acceptBtns[0].hidden, false);

  // Re-accept hunk #1 then apply remaining selected hunk (#2) via batch button
  await acceptBtns[0].onclick();
  assert.equal(section.text, 'Alpha custom.\nBeta old.');
  const applySelectedBtn = findByClass(card, 'lp-apply-selected')[0];
  await applySelectedBtn.onclick();
  assert.equal(section.text, 'Alpha custom.\nBeta AI.');
  assert.equal(persisted, 4);

  // 6. Multi-paragraph single edit auto-splits into per-paragraph hunks and skips unchanged paragraphs
  const splitSame = ctx.LatexPreview.splitEditByParagraphs(
    'Para 1 old.\n\nPara 2 unchanged.\n\nPara 3 old.',
    'Para 1 new.\n\nPara 2 unchanged.\n\nPara 3 new.'
  );
  assert.equal(splitSame.length, 2);
  assert.equal(splitSame[0].old, 'Para 1 old.');
  assert.equal(splitSame[0].new, 'Para 1 new.');
  assert.equal(splitSame[1].old, 'Para 3 old.');
  assert.equal(splitSame[1].new, 'Para 3 new.');

  const splitMerged = ctx.LatexPreview.splitEditByParagraphs(
    'Intro keep.\n\nOld A.\n\nOld B.\n\nOutro keep.',
    'Intro keep.\n\nMerged AB.\n\nOutro keep.'
  );
  assert.equal(splitMerged.length, 1);
  assert.equal(splitMerged[0].old, 'Old A.\n\nOld B.');
  assert.equal(splitMerged[0].new, 'Merged AB.');

  // 7. Matching reply blockquote is upgraded in-place to an interactive diff chunk and summary bar mounts at top of .body
  {
    let replacedWithNode = null;
    let prependedCard = null;
    const bq = iCtx.document.createElement('blockquote');
    bq.textContent = 'Alpha AI.';
    bq.replaceWith = node => { replacedWithNode = node; };
    const pre = iCtx.document.createElement('pre');
    const code = iCtx.document.createElement('code');
    code.textContent = JSON.stringify({ edits: [{ old: 'Alpha old.', new: 'Alpha AI.' }] });
    pre.querySelector = sel => sel === 'code' ? code : null;
    const bodyEl = iCtx.document.createElement('div');
    bodyEl.className = 'body';
    bodyEl.prepend = node => { prependedCard = node; };
    const box = iCtx.document.createElement('article');
    box.querySelector = sel => sel === '.body' ? bodyEl : null;
    box.querySelectorAll = sel => sel === 'blockquote' ? [bq] : sel === 'pre' ? [pre] : [];
    box.append(bodyEl, bq, pre);
    const iCtx2 = {
      ...iCtx,
      renderEntry() { return box; },
    };
    vm.createContext(iCtx2);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx2);
    iCtx2.renderEntry({});
    assert.ok(replacedWithNode, 'Matching blockquote replaced in-place with interactive diff chunk');
    assert.ok(replacedWithNode.className.includes('lp-edit-chunk-inline'));
    assert.ok(prependedCard, 'Summary control bar mounts at the top of .body when edits are inlined');
    assert.equal(findByClass(prependedCard, 'lp-edit-list')[0].hidden, true, 'Top summary bar hides duplicate diff list when all edits are inlined');
  }

  // 8. Logical splitting keeps \begin{itemize}...\end{itemize} with internal blank lines intact as one block
  const splitItemize = ctx.LatexPreview.splitEditByParagraphs(
    'Intro old.\n\n\\begin{itemize}\n\\item First old.\n\n\\item Second old.\n\n\\item Third old.\n\\end{itemize}',
    'Intro new.\n\n\\begin{itemize}\n\\item First new.\n\n\\item Second new.\n\n\\item Third new.\n\\end{itemize}'
  );
  assert.equal(splitItemize.length, 2, 'Itemize block with blank lines stays intact as one logical edit');
  assert.equal(splitItemize[0].old, 'Intro old.');
  assert.ok(splitItemize[1].old.startsWith('\\begin{itemize}') && splitItemize[1].old.endsWith('\\end{itemize}'));

  // 9. Local chunk error banner surfaces mismatch feedback right inside the hunk card
  {
    const staleSection = { id: 'sec2', text: 'Completely different draft.', versions: [{ id: 'v1' }], pending: null };
    const iCtx3 = {
      ...iCtx,
      selected: () => staleSection,
      renderEntry() {
        const pre = iCtx.document.createElement('pre');
        const code = iCtx.document.createElement('code');
        code.textContent = JSON.stringify({ edits: [{ old: 'Missing old.', new: 'New text.' }] });
        pre.querySelector = sel => sel === 'code' ? code : null;
        const box = iCtx.document.createElement('article');
        box.querySelector = () => null;
        box.querySelectorAll = sel => sel === 'pre' ? [pre] : [];
        box.append(pre);
        return box;
      },
    };
    vm.createContext(iCtx3);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx3);
    iCtx3.renderEntry({});
    const acceptBtn = findByClass(iCtx._inserted, 'lp-chunk-accept-btn')[0];
    const msgEl = findByClass(iCtx._inserted, 'lp-chunk-msg')[0];
    await acceptBtn.onclick();
    assert.equal(msgEl.hidden, false);
    assert.match(msgEl.textContent, /原文不存在或已采用/);
  }

  // 10. Full-section ```latex rewrite block auto-splits against current draft, skipping unchanged figure blocks
  {
    const fullSection = {
      id: 'sec-intro',
      text: '\\section{Introduction}\n\nFirst para old.\n\n\\begin{figure}[!t]\n\\caption{Keep me}\n\\end{figure}\n\nSecond para old.',
      versions: [{ id: 'v1' }],
      pending: null,
    };
    const fullRewrite = '\\section{Introduction}\n\nFirst para revised.\n\n\\begin{figure}[!t]\n\\caption{Keep me}\n\\end{figure}\n\nSecond para revised.';
    let fullPersisted = 0;
    const iCtx4 = {
      ...iCtx,
      selected: () => fullSection,
      persist: async () => { fullPersisted++; return true; },
      renderEntry() {
        const pre = iCtx.document.createElement('pre');
        const code = iCtx.document.createElement('code');
        code.className = 'language-latex';
        code.textContent = fullRewrite;
        pre.querySelector = sel => sel === 'code' ? code : null;
        const box = iCtx.document.createElement('article');
        box.querySelector = () => null;
        box.querySelectorAll = sel => sel === 'pre' ? [pre] : [];
        box.append(pre);
        return box;
      },
    };
    vm.createContext(iCtx4);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx4);
    iCtx4.renderEntry({});
    const chunks = findByClass(iCtx._inserted, 'lp-edit-chunk');
    assert.equal(chunks.length, 2, 'Unchanged figure block skipped; only 2 revised logical blocks shown');
    const acceptBtns4 = findByClass(iCtx._inserted, 'lp-chunk-accept-btn');
    await acceptBtns4[0].onclick();
    assert.ok(fullSection.text.includes('First para revised.'));
    assert.ok(fullSection.text.includes('Second para old.'));
    assert.equal(fullPersisted, 1);
  }

  // 11. Discuss-only replies and short formula snippets must NOT become writable diff cards
  {
    const longSection = {
      id: 'sec-method',
      text: 'This section introduces our framework in detail. '.repeat(20),
      versions: [{ id: 'v1', text: 'This section introduces our framework in detail. '.repeat(20) }],
      pending: null,
    };
    let insertedAny = null;
    const iCtx5 = {
      ...iCtx,
      document: {
        createElement(tag) {
          const n = makeNode(tag);
          n.classList.toggle = (c, f) => { if (f) n.classList.add(c); else n.classList.set.delete(c); };
          n.before = node => { insertedAny = node; };
          return n;
        },
        createTextNode(text) { return { tag: '#text', textContent: text }; },
      },
      selected: () => longSection,
      renderEntry(entry) {
        const pre = iCtx5.document.createElement('pre');
        const code = iCtx5.document.createElement('code');
        code.className = 'language-latex';
        code.textContent = entry.code;
        pre.querySelector = sel => sel === 'code' ? code : null;
        const box = iCtx5.document.createElement('article');
        box.querySelector = () => null;
        box.querySelectorAll = sel => sel === 'pre' ? [pre] : [];
        box.append(pre);
        return box;
      },
    };
    vm.createContext(iCtx5);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx5);
    // Short formula snippet in revise mode
    iCtx5.renderEntry({ role: 'model', mode: 'revise', canAdopt: true, code: '\\begin{equation} x = y + z \\end{equation}' });
    assert.equal(insertedAny, null, 'Short LaTeX formula snippet must not become a writable full-section diff card');
    // Full rewrite inside discuss mode
    iCtx5.renderEntry({ role: 'model', mode: 'discuss', canAdopt: true, code: longSection.text + ' Extra.' });
    assert.equal(insertedAny, null, 'Discuss-only reply must not become a writable diff card');
  }

  // 12. Full-section Markdown rewrite is also upgraded into interactive per-paragraph diff cards & rolls back on persist failure
  {
    const mdSection = {
      id: 'sec-md',
      text: 'First markdown paragraph about uncertainty modeling.\n\nSecond markdown paragraph about fusion.',
      versions: [{ id: 'v1', text: 'First markdown paragraph about uncertainty modeling.\n\nSecond markdown paragraph about fusion.' }],
      pending: null,
    };
    let insertedMd = null;
    let persistResult = false;
    const iCtx6 = {
      ...iCtx,
      document: {
        createElement(tag) {
          const n = makeNode(tag);
          n.classList.toggle = (c, f) => { if (f) n.classList.add(c); else n.classList.set.delete(c); };
          n.before = node => { insertedMd = node; };
          return n;
        },
        createTextNode(text) { return { tag: '#text', textContent: text }; },
      },
      selected: () => mdSection,
      persist: async () => persistResult,
      renderEntry() {
        const pre = iCtx6.document.createElement('pre');
        const code = iCtx6.document.createElement('code');
        code.className = 'language-markdown';
        code.textContent = 'First markdown paragraph about uncertainty modeling revised.\n\nSecond markdown paragraph about fusion.';
        pre.querySelector = sel => sel === 'code' ? code : null;
        const box = iCtx6.document.createElement('article');
        box.querySelector = () => null;
        box.querySelectorAll = sel => sel === 'pre' ? [pre] : [];
        box.append(pre);
        return box;
      },
    };
    vm.createContext(iCtx6);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx6);
    iCtx6.renderEntry({ role: 'model', mode: 'revise', canAdopt: true, baseVersion: 'v1' });
    assert.ok(insertedMd, 'Markdown rewrite upgraded into interactive diff card');
    const acceptMd = findByClass(insertedMd, 'lp-chunk-accept-btn')[0];
    await acceptMd.onclick();
    assert.ok(mdSection.text.includes('modeling.\n\nSecond'), 'Failed persist rolls back in-memory section text');
    assert.equal(mdSection.versions.length, 1, 'Failed persist rolls back version entry');
    persistResult = true;
    await acceptMd.onclick();
    assert.ok(mdSection.text.includes('modeling revised.'));
    assert.equal(mdSection.versions.length, 2);
  }

  // 13. Hidden .markdown-source <pre> is ignored so full-section diff card never renders twice
  {
    const sec = {
      id: 'sec-dup',
      text: '\\section{Introduction}\n\nAlpha multi-view background old.\n\nBeta incomplete views old.',
      versions: [{ id: 'v1', text: '\\section{Introduction}\n\nAlpha multi-view background old.\n\nBeta incomplete views old.' }],
      pending: null,
    };
    const insertedCards = [];
    const iCtx7 = {
      ...iCtx,
      document: {
        createElement(tag) {
          const n = makeNode(tag);
          n.classList.toggle = (c, f) => { if (f) n.classList.add(c); else n.classList.set.delete(c); };
          n.before = node => { insertedCards.push(node); };
          return n;
        },
        createTextNode(text) { return { tag: '#text', textContent: text }; },
      },
      selected: () => sec,
      renderEntry() {
        const pre = iCtx7.document.createElement('pre');
        const code = iCtx7.document.createElement('code');
        code.className = 'language-latex';
        code.textContent = '\\section{Introduction}\n\nAlpha multi-view background revised.\n\nBeta incomplete views revised.';
        pre.querySelector = sel => sel === 'code' ? code : null;
        const hiddenRaw = iCtx7.document.createElement('pre');
        hiddenRaw.className = 'markdown-source';
        hiddenRaw.textContent = '```latex\n' + code.textContent + '\n```';
        hiddenRaw.querySelector = () => null;
        const box = iCtx7.document.createElement('article');
        box.querySelector = () => null;
        box.querySelectorAll = sel => sel === 'pre' ? [pre, hiddenRaw] : [];
        box.append(pre, hiddenRaw);
        return box;
      },
    };
    vm.createContext(iCtx7);
    vm.runInContext(fs.readFileSync(path.join(root, 'ui/latex-preview.js'), 'utf8'), iCtx7);
    iCtx7.renderEntry({ role: 'model', mode: 'revise', canAdopt: true, baseVersion: 'v1' });
    assert.equal(insertedCards.length, 1, 'Hidden .markdown-source <pre> must not generate a duplicate diff card');
  }

  // 14. Full-section rewrite with unequal paragraph count still splits changed spans into per-paragraph hunks
  {
    const oldDoc = [
      'Multi-view learning integrates complementary sensor perspectives in autonomous driving.',
      'Incomplete views occur frequently when sensors fail under adverse weather.',
      '\\begin{figure}[!t]\n\\caption{Keep unchanged}\n\\end{figure}',
      'Existing imputation methods fill missing views blindly without modeling reliability.',
      'We propose UNION with evidential deep learning for trustworthy prototype completion.',
    ].join('\n\n');
    const newDoc = [
      'Multi-view learning combines complementary sensor perspectives in real-world autonomous driving.',
      'Incomplete views arise frequently when sensors fail in adverse weather conditions.',
      '\\begin{figure}[!t]\n\\caption{Keep unchanged}\n\\end{figure}',
      'Existing imputation methods blindly fill missing views without assessing view reliability.',
      'Moreover, indiscriminate imputation can propagate severe estimation errors across modalities.',
      'We propose UNION using evidential deep learning for reliable prototype completion.',
    ].join('\n\n');
    const hunks = ctx.LatexPreview.splitEditByParagraphs(oldDoc, newDoc);
    assert.ok(hunks.length >= 4, 'Changed paragraphs before and after unchanged figure stay split per paragraph (got ' + hunks.length + ')');
    assert.ok(hunks.every(h => !h.old.includes('\\begin{figure}')), 'Unchanged figure remains skipped');
  }

  // 15. Inserted/deleted multi-paragraph ops split into separate <p> blocks on blank lines
  {
    const multiInsBox = makeNode();
    ctx.LatexPreview.renderDiff(
      multiInsBox,
      'To address the issues, we propose UNION.',
      'Newly inserted motivation paragraph.\n\nTo address the challenges, we propose UNION.'
    );
    const diffBody = findByClass(multiInsBox, 'lp-diff-box')[0];
    const paras = diffBody.children.filter(ch => ch.tag === 'p');
    assert.equal(paras.length, 2, 'Inserted paragraph and following revised paragraph render as 2 separate <p> elements');
  }

  console.log('latex preview UI tests passed: 15/15');
})().catch(err => { console.error(err); process.exitCode = 1; });

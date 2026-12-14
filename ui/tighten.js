'use strict';
(function (root) {
  function extractSet(text, re, splitComma = false) {
    const out = new Set();
    for (const m of String(text || '').matchAll(re)) {
      const raw = m[1] || m[0] || '';
      if (splitComma) {
        for (const part of raw.split(',')) {
          const v = part.trim();
          if (v) out.add(v);
        }
      } else {
        const v = raw.trim();
        if (v) out.add(v);
      }
    }
    return out;
  }

  const mathRe = /(?<!\\)(?:\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\\\n])+?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\begin\{((?:equation|align|alignat|gather|multline|flalign|eqnarray|displaymath|math)\*?)\}[\s\S]*?\\end\{\1\})/g;
  const citeRe = /\\(?:[a-zA-Z]*cite[a-zA-Z]*\*?)\s*(?:\[[^\]]*\]\s*)*\{[^}]+\}/g;
  const labelRe = /\\(?:label|(?:eq|c|C|auto|page|name|v|V)?ref\*?)\s*\{[^}]+\}/g;

  function changedProtectedText(before, after, pattern) {
    const counts = new Map();
    for (const match of before.matchAll(pattern)) counts.set(match[0], (counts.get(match[0]) || 0) + 1);
    for (const match of after.matchAll(pattern)) counts.set(match[0], (counts.get(match[0]) || 0) - 1);
    return [...counts].filter(([, count]) => count !== 0).map(([item]) => item);
  }

  function analyzeHumanizerChanges(before, after) {
    const numberRe = /[+\-−]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+\-]?\d+)?(?:[ \t]*\\?%)?/g;
    const prose = text => text.replace(mathRe, '').replace(citeRe, '').replace(labelRe, '');
    return {
      citations: changedProtectedText(before, after, citeRe),
      references: changedProtectedText(before, after, labelRe),
      formulas: changedProtectedText(before, after, mathRe),
      numbers: changedProtectedText(prose(before), prose(after), numberRe),
    };
  }

  function extractKeyNumbers(text) {
    const s = String(text || '');
    const out = new Set();
    // Percentage numbers or decimal metric values (skip plain years like 2024)
    for (const m of s.matchAll(/(?<![A-Za-z0-9.])([+-]?\d+(?:\.\d+)?\s*\\?%|\d+\.\d+)/g)) {
      out.add(m[1].replace(/\s+/g, '').replace('\\%', '%'));
    }
    return out;
  }

  function diffMissing(beforeSet, afterSet) {
    const missing = [];
    for (const item of beforeSet) {
      if (!afterSet.has(item)) missing.push(item);
    }
    return missing;
  }

  function wordCount(text) {
    const s = String(text || '').trim();
    if (!s) return 0;
    const en = s.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length || 0;
    const cjk = s.match(/[\u4e00-\u9fff]/g)?.length || 0;
    return en + cjk;
  }

  function analyzeTightenImpact(beforeText, afterText) {
    const before = String(beforeText || '');
    const after = String(afterText || '');
    const beforeChars = before.length;
    const afterChars = after.length;
    const savedChars = beforeChars - afterChars;
    const savedPercent = beforeChars > 0 ? Math.round((savedChars / beforeChars) * 1000) / 10 : 0;
    const beforeWords = wordCount(before);
    const afterWords = wordCount(after);
    const savedWords = beforeWords - afterWords;
    // Two-column conference layout averages ~48 characters per line.
    const estimatedSavedLines = Math.round((savedChars / 48) * 10) / 10;

    const citeRe = /\\(?:[a-zA-Z]*cite[a-zA-Z*]*)\s*(?:\[[^\]]*\]\s*)*\{([^}]+)\}/g;
    const labelRe = /\\(?:label|(?:eq|c|C|auto|page|name|v|V)?ref\*?)\s*\{([^}]+)\}/g;

    const missingCitations = diffMissing(extractSet(before, citeRe, true), extractSet(after, citeRe, true));
    const missingLabels = diffMissing(extractSet(before, labelRe, true), extractSet(after, labelRe, true));
    const beforeMath = [...before.matchAll(mathRe)].length;
    const afterMath = [...after.matchAll(mathRe)].length;
    const lostMathBlocks = Math.max(0, beforeMath - afterMath);
    const missingNumbers = diffMissing(extractKeyNumbers(before), extractKeyNumbers(after));

    const hasWarnings = Boolean(missingCitations.length || missingLabels.length || lostMathBlocks > 0 || missingNumbers.length);
    return {
      beforeChars,
      afterChars,
      savedChars,
      savedPercent,
      beforeWords,
      afterWords,
      savedWords,
      estimatedSavedLines,
      missingCitations,
      missingLabels,
      lostMathBlocks,
      missingNumbers,
      hasWarnings,
    };
  }

  function buildTightenPrompt(opts = {}) {
    const targetType = opts.targetType === 'lines' ? 'lines' : 'percent';
    const percent = Number(opts.percent) || 15;
    const lines = Math.max(1, Math.min(50, Number(opts.lines) || 5));
    const scopeText = opts.hasSelection ? '当前选中段落' : '当前选中章节';
    const goalText = targetType === 'lines'
      ? '请对' + scopeText + '执行精准压页瘦身，目标是在双栏学术排版下挤出约 ' + lines + ' 行篇幅。'
      : '请对' + scopeText + '执行精准压页瘦身，目标压缩约 ' + percent + '% 的字数与篇幅。';

    const guardrails = [];
    if (opts.lockCitations !== false) guardrails.push('严禁删改任何 \\cite 引用键和 \\label / \\ref 交叉引用');
    if (opts.lockFormulas !== false) guardrails.push('严禁删改数学公式、数学符号与定理假设');
    if (opts.lockNumbers !== false) guardrails.push('严禁删改实验数值、百分比与核心论点');
    if (opts.targetWidows !== false) guardrails.push('优先删减冗余过渡句、长定语和只多出两三个词的孤行');

    return [
      goalText,
      guardrails.length ? '红线要求：' + guardrails.join('；') + '。' : '',
      '请直接给出可审阅采用的标准修改稿，并简述主要压缩点。',
    ].filter(Boolean).join('\n');
  }

  root.TightenCore = { analyzeTightenImpact, analyzeHumanizerChanges, buildTightenPrompt };
  if (typeof module !== 'undefined') module.exports = root.TightenCore;

  if (typeof document === 'undefined' || typeof $ !== 'function') return;

  function updateTightenScope() {
    const el = $('tighten-scope');
    if (!el) return;
    const s = typeof selected === 'function' ? selected() : null;
    if (!s) {
      el.textContent = '请先在左侧选择要压缩的章节。';
      return;
    }
    el.textContent = s.paragraphTarget && !s.paragraphTarget.stale
      ? '作用范围：当前选中的 PDF 段落'
      : '作用范围：当前章节（' + s.title + '）';
  }

  function syncTightenInputs() {
    const mode = $('tighten-target-type')?.value || 'percent';
    if ($('tighten-percent')) $('tighten-percent').hidden = mode !== 'percent';
    if ($('tighten-lines')) $('tighten-lines').hidden = mode !== 'lines';
  }

  function readTightenOptions() {
    const s = typeof selected === 'function' ? selected() : null;
    return {
      targetType: $('tighten-target-type')?.value || 'percent',
      percent: Number($('tighten-percent')?.value || 15),
      lines: Number($('tighten-lines')?.value || 5),
      lockCitations: $('tighten-lock-cites')?.checked !== false,
      lockFormulas: $('tighten-lock-math')?.checked !== false,
      lockNumbers: $('tighten-lock-nums')?.checked !== false,
      targetWidows: $('tighten-widows')?.checked !== false,
      hasSelection: Boolean(s?.paragraphTarget && !s.paragraphTarget.stale),
    };
  }

  function triggerTighten(autoSubmit) {
    if (busy || loadingFile) return;
    if (!project) {
      localStatus('请先新建或打开一个 Project。');
      return;
    }
    const s = selected();
    if (!s) {
      localStatus('请先选择一个具体章节再进行压页瘦身。');
      return;
    }
    if (!s.initialized) {
      localStatus('当前章节尚未提取原稿，请先提取后再压页瘦身。');
      return;
    }
    const text = buildTightenPrompt(readTightenOptions());
    if (typeof setConversationMode === 'function') setConversationMode('revise');
    const prompt = $('prompt');
    prompt.value = autoSubmit ? text : [prompt.value.trim(), text].filter(Boolean).join('\n\n');
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    $('tighten-panel').hidden = true;
    $('tighten-open').setAttribute('aria-expanded', 'false');
    if (autoSubmit && typeof $('form')?.requestSubmit === 'function') {
      $('form').requestSubmit();
    } else {
      prompt.focus();
      localStatus('已填入压页瘦身指令，检查后发送。');
    }
  }

  function closeQuickTools() {
    if ($('quick-tools-menu')) $('quick-tools-menu').hidden = true;
    if ($('quick-tools-open')) $('quick-tools-open').setAttribute('aria-expanded', 'false');
  }

  if ($('quick-tools-open')) {
    $('quick-tools-open').onclick = () => {
      if (busy || loadingFile) return;
      const menu = $('quick-tools-menu');
      const open = menu.hidden;
      menu.hidden = !open;
      $('quick-tools-open').setAttribute('aria-expanded', String(open));
    };
  }
  if ($('quick-tools-menu')) {
    $('quick-tools-menu').onclick = e => {
      const btn = e.target?.closest?.('[data-quick-prompt]');
      if (!btn || busy || loadingFile) return;
      closeQuickTools();
      if (typeof setConversationMode === 'function') setConversationMode('revise');
      const prompt = $('prompt');
      const text = btn.getAttribute('data-quick-prompt') || '';
      prompt.value = [prompt.value.trim(), text].filter(Boolean).join('\n\n');
      prompt.dispatchEvent(new Event('input', { bubbles: true }));
      prompt.focus();
      localStatus('已填入快捷指令，检查后发送。');
    };
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('click', e => {
      const wrap = $('quick-tools-wrap');
      const menu = $('quick-tools-menu');
      if (menu && !menu.hidden && wrap && !wrap.contains?.(e.target)) closeQuickTools();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeQuickTools();
    });
  }

  if ($('tighten-open')) {
    $('tighten-open').onclick = () => {
      if (busy || loadingFile) return;
      closeQuickTools();
      const panel = $('tighten-panel');
      const next = !panel.hidden;
      panel.hidden = next;
      $('tighten-open').setAttribute('aria-expanded', String(!next));
      if (!next) {
        updateTightenScope();
        syncTightenInputs();
      }
    };
  }
  if ($('humanizer-open')) {
    $('humanizer-open').onclick = () => {
      closeQuickTools();
      mountHumanizerSkill();
    };
  }
  if ($('tighten-target-type')) $('tighten-target-type').onchange = syncTightenInputs;
  if ($('tighten-fill')) $('tighten-fill').onclick = () => triggerTighten(false);
  if ($('tighten-run')) $('tighten-run').onclick = () => triggerTighten(true);

  function buildReportBanner(entry) {
    if (!entry || entry.role !== 'model' || entry.mode === 'discuss') return null;
    const reqLower = String(entry.request || '').toLowerCase();
    const isTighten = ['精准压页瘦身', '压页瘦身', 'Tighten to Fit'].some(k => reqLower.includes(k.toLowerCase()));
    if (!isTighten) return null;
    const s = typeof selected === 'function' ? selected() : null;
    if (!s || !s.initialized || s.format !== 'latex') return null;
    let rev;
    try {
      rev = WorkspaceCore.latexRevision(s, entry);
    } catch {
      return null;
    }
    const before = entry.selection ? entry.selection.text : s.text;
    const after = entry.selection
      ? rev.text.slice(
          Array.from(s.text).slice(0, entry.selection.start).join('').length,
          rev.text.length - (s.text.length - Array.from(s.text).slice(0, entry.selection.end).join('').length)
        )
      : rev.text;
    const stats = analyzeTightenImpact(before, after);
    const box = document.createElement('div');
    box.className = 'tighten-report' + (stats.hasWarnings ? ' has-warning' : '');
    const head = document.createElement('div');
    head.className = 'tighten-stats';
    head.textContent = '瘦身统计：' + stats.beforeChars + ' → ' + stats.afterChars + ' 字符（节省 ' + stats.savedPercent + '%，约 ' + stats.estimatedSavedLines + ' 行）';
    box.append(head);

    if (!stats.hasWarnings) {
      const ok = document.createElement('div');
      ok.className = 'tighten-ok';
      ok.textContent = '红线守护通过：引用、标签、公式与关键数值均未丢失。';
      box.append(ok);
    } else {
      const notes = [];
      if (stats.missingCitations.length) notes.push('缺失引用：' + stats.missingCitations.join(', '));
      if (stats.missingLabels.length) notes.push('缺失标签：' + stats.missingLabels.join(', '));
      if (stats.lostMathBlocks > 0) notes.push('公式块减少：' + stats.lostMathBlocks);
      if (stats.missingNumbers.length) notes.push('缺失数值：' + stats.missingNumbers.slice(0, 6).join(', '));
      const warn = document.createElement('div');
      warn.className = 'tighten-warn';
      warn.textContent = '红线守护告警：' + notes.join(' · ');
      box.append(warn);
    }
    return box;
  }

  if (typeof renderEntry === 'function') {
    const prevRenderEntry = renderEntry;
    renderEntry = function (entry) {
      const el = prevRenderEntry(entry);
      const banner = buildReportBanner(entry);
      if (banner && el) el.append(banner);
      return el;
    };
  }

  if (typeof setBusy === 'function') {
    const prevSetBusy = setBusy;
    setBusy = function (value) {
      prevSetBusy(value);
      if ($('quick-tools-open')) $('quick-tools-open').disabled = value;
      if ($('tighten-open')) $('tighten-open').disabled = value;
      if ($('tighten-fill')) $('tighten-fill').disabled = value;
      if ($('tighten-run')) $('tighten-run').disabled = value;
    };
  }
})(globalThis);

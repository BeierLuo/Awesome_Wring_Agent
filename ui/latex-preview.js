'use strict';
(function (root) {
  function stripComments(tex) {
    return String(tex || '').split('\n').map(line => {
      let i = 0;
      while (i < line.length) {
        if (line[i] === '\\') { i += 2; continue; }
        if (line[i] === '%') return line.slice(0, i);
        i++;
      }
      return line;
    }).join('\n');
  }

  function hasLatexCommands(text) {
    return /\\(?:section|subsection|subsubsection|paragraph|cite[a-zA-Z*]*|ref|eqref|cref|textbf|emph|textit|texttt|label|begin)\s*[\{\[]/.test(String(text || ''));
  }

  function tokenizeWords(text) {
    return String(text || '').match(/\s+|\\[a-zA-Z]+\*?(?:\[[^\]]*\])?\{[^}]*\}|\$[^$\n]+\$|[A-Za-z0-9_'-]+|[\u4e00-\u9fff]|[^\sA-Za-z0-9_\u4e00-\u9fff]+/g) || [];
  }

  function wordDiffSmall(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push({ type: 'eq', text: a[i++] }); j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ type: 'del', text: a[i++] });
      else ops.push({ type: 'ins', text: b[j++] });
    }
    while (i < n) ops.push({ type: 'del', text: a[i++] });
    while (j < m) ops.push({ type: 'ins', text: b[j++] });
    return ops;
  }

  function computeDiff(beforeText, afterText) {
    const a = tokenizeWords(beforeText);
    const b = tokenizeWords(afterText);
    // Trim common prefix and suffix first so localized edits in long chapters stay tiny and fast.
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (
      suffix < a.length - prefix &&
      suffix < b.length - prefix &&
      a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) suffix++;

    const headOps = prefix ? [{ type: 'eq', text: a.slice(0, prefix).join('') }] : [];
    const tailOps = suffix ? [{ type: 'eq', text: a.slice(a.length - suffix).join('') }] : [];
    const midA = a.slice(prefix, a.length - suffix);
    const midB = b.slice(prefix, b.length - suffix);

    if (!midA.length && !midB.length) return mergeOps([...headOps, ...tailOps]);
    if (!midA.length) return mergeOps([...headOps, { type: 'ins', text: midB.join('') }, ...tailOps]);
    if (!midB.length) return mergeOps([...headOps, { type: 'del', text: midA.join('') }, ...tailOps]);

    let midOps;
    if (midA.length * midB.length <= 600000) {
      midOps = wordDiffSmall(midA, midB);
    } else {
      // Line-align first, then refine adjacent del+ins pairs at word level.
      const rawLineOps = computeLineDiff(midA.join(''), midB.join(''));
      midOps = [];
      for (let k = 0; k < rawLineOps.length; k++) {
        const cur = rawLineOps[k];
        const nxt = rawLineOps[k + 1];
        if (cur.type === 'del' && nxt && nxt.type === 'ins') {
          const sa = tokenizeWords(cur.text), sb = tokenizeWords(nxt.text);
          if (sa.length * sb.length <= 600000) {
            midOps.push(...wordDiffSmall(sa, sb));
            k++;
            continue;
          }
        }
        midOps.push(cur);
      }
    }
    return mergeOps([...headOps, ...midOps, ...tailOps]);
  }

  function computeLineDiff(beforeText, afterText) {
    const a = String(beforeText || '').split(/(\n)/);
    const b = String(afterText || '').split(/(\n)/);
    const ops = [];
    let i = 0, j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { ops.push({ type: 'eq', text: a[i++] }); j++; }
      else {
        const nextB = b.indexOf(a[i], j + 1);
        const nextA = a.indexOf(b[j], i + 1);
        if (nextB !== -1 && (nextA === -1 || nextB - j <= nextA - i)) {
          while (j < nextB) ops.push({ type: 'ins', text: b[j++] });
        } else if (nextA !== -1) {
          while (i < nextA) ops.push({ type: 'del', text: a[i++] });
        } else {
          ops.push({ type: 'del', text: a[i++] });
          ops.push({ type: 'ins', text: b[j++] });
        }
      }
    }
    while (i < a.length) ops.push({ type: 'del', text: a[i++] });
    while (j < b.length) ops.push({ type: 'ins', text: b[j++] });
    return mergeOps(ops);
  }

  function mergeOps(ops) {
    const merged = [];
    for (const op of ops) {
      const prev = merged[merged.length - 1];
      if (prev && prev.type === op.type) prev.text += op.text;
      else merged.push({ ...op });
    }
    return merged;
  }

  function appendInlineLatex(parent, text) {
    const tokenRe = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\(?:[a-zA-Z]*cite[a-zA-Z*]*)\s*(?:\[[^\]]*\]\s*)*\{([^}]+)\}|\\(?:eq|c|C|auto|page|name)?ref\*?\s*\{([^}]+)\}|\\label\s*\{[^}]+\}|\\textbf\s*\{([^}]+)\}|\\(?:emph|textit)\s*\{([^}]+)\}|\\texttt\s*\{([^}]+)\}|\\(?:%|&|_|#|\$)|~)/g;
    let last = 0;
    const str = String(text || '');
    for (const m of str.matchAll(tokenRe)) {
      if (m.index > last) parent.append(document.createTextNode(str.slice(last, m.index)));
      const full = m[0];
      if (full.startsWith('$') || full.startsWith('\\(') || full.startsWith('\\[')) {
        const display = full.startsWith('$$') || full.startsWith('\\[');
        const inner = full.startsWith('$$') || full.startsWith('\\(') || full.startsWith('\\[')
          ? full.slice(2, -2) : full.slice(1, -1);
        const span = document.createElement(display ? 'div' : 'span');
        if (typeof window !== 'undefined' && window.katex?.render) {
          try { window.katex.render(inner, span, { displayMode: display, throwOnError: false, trust: false, strict: 'ignore' }); }
          catch { span.textContent = full; }
        } else {
          span.textContent = full;
        }
        parent.append(span);
      } else if (m[2] !== undefined) {
        const pill = document.createElement('span');
        pill.className = 'lp-cite';
        pill.textContent = '[' + m[2].split(',').map(s => s.trim()).filter(Boolean).join(', ') + ']';
        pill.title = full;
        parent.append(pill);
      } else if (m[3] !== undefined) {
        const ref = document.createElement('span');
        ref.className = 'lp-ref';
        ref.textContent = '[' + m[3].trim() + ']';
        ref.title = full;
        parent.append(ref);
      } else if (full.startsWith('\\label')) {
        // Omit raw \label from reading view.
      } else if (m[4] !== undefined) {
        const strong = document.createElement('strong');
        appendInlineLatex(strong, m[4]);
        parent.append(strong);
      } else if (m[5] !== undefined) {
        const em = document.createElement('em');
        appendInlineLatex(em, m[5]);
        parent.append(em);
      } else if (m[6] !== undefined) {
        const code = document.createElement('code');
        code.className = 'lp-code';
        code.textContent = m[6];
        parent.append(code);
      } else if (full === '~') {
        parent.append(document.createTextNode(' '));
      } else if (full.startsWith('\\') && full.length === 2) {
        parent.append(document.createTextNode(full[1]));
      }
      last = m.index + full.length;
    }
    if (last < str.length) parent.append(document.createTextNode(str.slice(last)));
  }

  function renderReading(container, texSource) {
    container.replaceChildren();
    container.classList.add('lp-reading');
    const clean = stripComments(texSource).replace(/\r\n/g, '\n');
    const headingRe = /\\(section|subsection|subsubsection|paragraph)\*?\s*\{([^}]+)\}/g;
    // Split headings onto their own blocks so inline \subsection{...} text becomes a real heading + paragraph.
    const expanded = clean.replace(headingRe, '\n\n@@HEAD:$1:$2@@\n\n');
    const blocks = expanded.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
    if (!blocks.length) {
      const p = document.createElement('p');
      p.textContent = clean.trim();
      container.append(p);
      return;
    }
    for (const block of blocks) {
      const hm = /^@@HEAD:(section|subsection|subsubsection|paragraph):([\s\S]+)@@$/.exec(block);
      if (hm) {
        const h = document.createElement('div');
        h.className = hm[1] === 'section' ? 'lp-h1' : hm[1] === 'subsection' ? 'lp-h2' : 'lp-h3';
        appendInlineLatex(h, hm[2].trim());
        container.append(h);
      } else {
        const p = document.createElement('p');
        appendInlineLatex(p, block.replace(/\n/g, ' '));
        container.append(p);
      }
    }
  }

  function renderDiff(container, beforeTex, afterTex) {
    container.replaceChildren();
    const ops = computeDiff(beforeTex, afterTex);
    const insCount = ops.filter(o => o.type === 'ins' && o.text.trim()).length;
    const delCount = ops.filter(o => o.type === 'del' && o.text.trim()).length;

    const bar = document.createElement('div');
    bar.className = 'lp-diff-bar';
    bar.textContent = (insCount || delCount)
      ? '修订对比：新增 ' + insCount + ' 处 · 删除 ' + delCount + ' 处'
      : '修订对比：未检测到文字变化';
    container.append(bar);

    const body = document.createElement('div');
    body.className = 'lp-reading lp-diff-box';
    let curPara = document.createElement('p');
    body.append(curPara);
    function flushNewPara() {
      if (curPara.childNodes?.length || curPara.children?.length) {
        curPara = document.createElement('p');
        body.append(curPara);
      }
    }
    for (const op of ops) {
      if (!op.text) continue;
      if (op.type === 'eq') {
        const clean = stripComments(op.text).replace(/\\(section|subsection|subsubsection|paragraph)\*?\s*\{([^}]+)\}/g, '\n\n@@H:$1:$2@@\n\n');
        const parts = clean.split(/\n{2,}/);
        parts.forEach((part, idx) => {
          if (idx > 0) flushNewPara();
          const trimmed = part.trim();
          if (!trimmed) return;
          const hm = /^@@H:(section|subsection|subsubsection|paragraph):([\s\S]+)@@$/.exec(trimmed);
          if (hm) {
            flushNewPara();
            const h = document.createElement('div');
            h.className = hm[1] === 'section' ? 'lp-h1' : hm[1] === 'subsection' ? 'lp-h2' : 'lp-h3';
            appendInlineLatex(h, hm[2].trim());
            body.insertBefore(h, curPara);
          } else {
            appendInlineLatex(curPara, idx === 0 && part.startsWith(' ') ? ' ' + trimmed : trimmed);
            if (part.endsWith(' ')) curPara.append(document.createTextNode(' '));
          }
        });
      } else {
        const tag = op.type === 'del' ? 'del' : 'ins';
        const cls = op.type === 'del' ? 'lp-del' : 'lp-ins';
        const parts = stripComments(op.text).split(/\r?\n[ \t]*\r?\n+/);
        parts.forEach((part, idx) => {
          if (idx > 0) flushNewPara();
          if (!part) return;
          const node = document.createElement(tag);
          node.className = cls;
          appendInlineLatex(node, part);
          curPara.append(node);
        });
      }
    }
    container.append(body);
  }

  // Split LaTeX text into logical blocks at top-level blank lines only:
  // never split inside \begin{...}...\end{...} environments (e.g. itemize, enumerate, align, table)
  // and keep a standalone heading line attached to its following paragraph.
  function splitParagraphSegments(text) {
    const raw = String(text || '');
    const tokens = raw.split(/(\r?\n[ \t]*\r?\n+)/);
    const segs = [];
    let envDepth = 0;
    let buf = '';
    const envRe = /\\(begin|end)\s*\{[^}]+\}/g;
    const standaloneHeadingRe = /^\s*\\(?:section|subsection|subsubsection|paragraph)\*?\{[^}]*\}\s*$/;

    function updateEnvDepth(chunk) {
      const clean = stripComments(chunk);
      let m;
      envRe.lastIndex = 0;
      while ((m = envRe.exec(clean)) !== null) {
        if (m[1] === 'begin') envDepth++;
        else envDepth = Math.max(0, envDepth - 1);
      }
    }

    for (let i = 0; i < tokens.length; i += 2) {
      const part = tokens[i];
      const sep = tokens[i + 1] || '';
      buf += part;
      updateEnvDepth(part);
      const isHeadingOnly = standaloneHeadingRe.test(buf);
      if (sep && envDepth === 0 && !isHeadingOnly) {
        segs.push({ text: buf, sep });
        buf = '';
      } else {
        buf += sep;
      }
    }
    if (buf || !segs.length) segs.push({ text: buf, sep: '' });
    return segs;
  }

  function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    let count = 0, pos = 0;
    while ((pos = haystack.indexOf(needle, pos)) !== -1) {
      count++;
      pos += needle.length;
    }
    return count;
  }

  function wordSetOf(text) {
    return new Set(String(text || '').toLowerCase().split(/[^a-z0-9\u4e00-\u9fff]+/).filter(w => w.length >= 2));
  }

  function paragraphSimilarity(a, b) {
    if (a === b) return 1;
    const sa = wordSetOf(a), sb = wordSetOf(b);
    if (!sa.size || !sb.size) return 0;
    let common = 0;
    for (const w of sa) if (sb.has(w)) common++;
    return common / (sa.size + sb.size - common);
  }

  // Align an unequal-length changed slice by matching high-similarity paragraphs so multi-paragraph rewrites stay split.
  function alignChangedSlice(oldSlice, newSlice, leadingSepBeforeSlice) {
    const out = [];
    const n = oldSlice.length, m = newSlice.length;
    if (!n) return null;
    if (!m) {
      const oldJoined = oldSlice.map((s, k) => s.text + (k < n - 1 ? s.sep : '')).join('');
      if (!oldJoined.trim()) return null;
      const trailingSep = oldSlice[n - 1].sep || '';
      if (trailingSep) return [{ old: oldJoined + trailingSep, new: '' }];
      if (leadingSepBeforeSlice) return [{ old: leadingSepBeforeSlice + oldJoined, new: '' }];
      return [{ old: oldJoined, new: '' }];
    }
    if (n === m) {
      for (let k = 0; k < n; k++) {
        if (oldSlice[k].text === newSlice[k].text) continue;
        if (!oldSlice[k].text.trim()) return null;
        out.push({ old: oldSlice[k].text, new: newSlice[k].text });
      }
      return out;
    }
    // Use DP with similarity scores to pair corresponding paragraphs across inserted/merged paragraphs.
    const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const sim = paragraphSimilarity(oldSlice[i].text, newSlice[j].text);
        const matchScore = (sim >= 0.12 ? sim : -0.05) + dp[i + 1][j + 1];
        dp[i][j] = Math.max(matchScore, dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const pairs = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      const sim = paragraphSimilarity(oldSlice[i].text, newSlice[j].text);
      const matchScore = (sim >= 0.12 ? sim : -0.05) + dp[i + 1][j + 1];
      if (sim >= 0.12 && dp[i][j] === matchScore) {
        pairs.push([i, j]);
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    if (!pairs.length) {
      const oldJoined = oldSlice.map((s, k) => s.text + (k < n - 1 ? s.sep : '')).join('');
      const newJoined = newSlice.map((s, k) => s.text + (k < m - 1 ? s.sep : '')).join('');
      if (!oldJoined.trim()) return null;
      return [{ old: oldJoined, new: newJoined }];
    }
    // Group unmatched paragraphs with their preceding (or first) matched pair so every hunk has a non-empty old target.
    const buckets = [];
    let oi = 0, nj = 0;
    for (const [pi, pj] of pairs) {
      if (pi > oi || pj > nj) {
        const os = oldSlice.slice(oi, pi), ns = newSlice.slice(nj, pj);
        if (os.length) {
          buckets.push({ os, ns, leadSep: oi > 0 ? oldSlice[oi - 1].sep : leadingSepBeforeSlice });
        } else if (ns.length) {
          // Pure insertion before pair (pi, pj): attach to this pair so old is non-empty.
          buckets.push({ os: [oldSlice[pi]], ns: [...ns, newSlice[pj]], leadSep: '' });
          oi = pi + 1; nj = pj + 1;
          continue;
        }
      }
      buckets.push({ os: [oldSlice[pi]], ns: [newSlice[pj]], leadSep: '' });
      oi = pi + 1; nj = pj + 1;
    }
    if (oi < n || nj < m) {
      const os = oldSlice.slice(oi), ns = newSlice.slice(nj);
      if (os.length) {
        buckets.push({ os, ns, leadSep: oi > 0 ? oldSlice[oi - 1].sep : leadingSepBeforeSlice });
      } else if (ns.length && buckets.length) {
        buckets[buckets.length - 1].ns.push(...ns);
      }
    }
    for (const b of buckets) {
      const oldJoined = b.os.map((s, k) => s.text + (k < b.os.length - 1 ? s.sep : '')).join('');
      const newJoined = b.ns.map((s, k) => s.text + (k < b.ns.length - 1 ? s.sep : '')).join('');
      if (oldJoined === newJoined) continue;
      if (!oldJoined.trim()) return null;
      if (!newJoined.trim()) {
        const trailingSep = b.os[b.os.length - 1].sep || '';
        if (trailingSep) out.push({ old: oldJoined + trailingSep, new: '' });
        else if (b.leadSep) out.push({ old: b.leadSep + oldJoined, new: '' });
        else out.push({ old: oldJoined, new: '' });
      } else {
        out.push({ old: oldJoined, new: newJoined });
      }
    }
    return out;
  }

  // Split a multi-paragraph edit into independent paragraph-level hunks, skipping unchanged paragraphs.
  function splitEditByParagraphs(oldText, newText) {
    const fallback = [{ old: oldText, new: newText }];
    if (typeof oldText !== 'string' || typeof newText !== 'string') return fallback;
    const oldSegs = splitParagraphSegments(oldText);
    const newSegs = splitParagraphSegments(newText);
    if (oldSegs.length <= 1 && newSegs.length <= 1) return fallback;

    const candidates = [];
    if (oldSegs.length === newSegs.length) {
      for (let i = 0; i < oldSegs.length; i++) {
        if (oldSegs[i].text === newSegs[i].text) continue;
        if (!oldSegs[i].text.trim()) return fallback;
        candidates.push({ old: oldSegs[i].text, new: newSegs[i].text });
      }
    } else {
      // Align unchanged paragraphs with LCS, then further split each changed span by paragraph similarity.
      const n = oldSegs.length, m = newSegs.length;
      if (n * m > 10000) return fallback;
      const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          dp[i][j] = oldSegs[i].text === newSegs[j].text
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      let i = 0, j = 0;
      const anchors = [];
      while (i < n && j < m) {
        if (oldSegs[i].text === newSegs[j].text) {
          anchors.push([i, j]);
          i++; j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          i++;
        } else {
          j++;
        }
      }
      anchors.push([n, m]);
      let oi = 0, nj = 0;
      for (const [ai, aj] of anchors) {
        if (ai > oi || aj > nj) {
          const oldSlice = oldSegs.slice(oi, ai);
          const newSlice = newSegs.slice(nj, aj);
          if (!oldSlice.length) return fallback;
          const leadSep = oi > 0 ? (oldSegs[oi - 1].sep || '') : '';
          const aligned = alignChangedSlice(oldSlice, newSlice, leadSep);
          if (!aligned) return fallback;
          candidates.push(...aligned);
        }
        oi = ai + 1;
        nj = aj + 1;
      }
    }

    if (!candidates.length) return fallback;
    // Ensure every split sub-paragraph uniquely matches inside oldText so per-paragraph apply never mis-replaces.
    for (const c of candidates) {
      if (!c.old || countOccurrences(oldText, c.old) !== 1) return fallback;
    }
    return candidates;
  }

  function applyPartialEdits(sourceText, edits) {
    if (typeof sourceText !== 'string') throw new Error('请先选择要写入的章节。');
    if (!Array.isArray(edits) || !edits.length) throw new Error('请先勾选至少一处未采用的修改。');
    const ranges = edits.map(edit => {
      if (!edit || typeof edit.old !== 'string' || !edit.old.length || typeof edit.new !== 'string') {
        throw new Error('局部修改格式无效，缺少原文或修改内容。');
      }
      const start = sourceText.indexOf(edit.old);
      if (start < 0 || sourceText.indexOf(edit.old, start + 1) !== -1) {
        throw new Error('原文不存在或已采用，请核对当前稿。');
      }
      return { start, end: start + edit.old.length, text: edit.new };
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i].start < ranges[i - 1].end) {
        throw new Error('所选修改范围存在重叠，请逐条处理。');
      }
    }
    let next = sourceText;
    for (const r of ranges.slice().reverse()) {
      next = next.slice(0, r.start) + r.text + next.slice(r.end);
    }
    return next;
  }

  root.LatexPreview = { hasLatexCommands, computeDiff, renderReading, renderDiff, applyPartialEdits, splitEditByParagraphs };
  if (typeof module !== 'undefined') module.exports = root.LatexPreview;

  if (typeof document === 'undefined' || typeof $ !== 'function') return;

  function normalizeMatchText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function matchesInlineQuote(bqText, candidateNew) {
    const a = normalizeMatchText(bqText);
    const b = normalizeMatchText(candidateNew);
    if (!a || !b) return false;
    return a === b;
  }

  const pureMathBlockRe = /^\s*(?:\\begin\{(?:equation|align|gather|multline|eqnarray)\*?\}[\s\S]*\\end\{(?:equation|align|gather|multline|eqnarray)\*?\}|\$\$[\s\S]*\$\$|\\\[[\s\S]*\\\])\s*$/;

  function looksLikeFullSectionRewrite(rawText, baseText, codeClass) {
    if (!rawText || !baseText || rawText === baseText.trim()) return false;
    if (pureMathBlockRe.test(rawText)) return false;
    const isTaggedRewrite = /\blanguage-(?:latex|tex|markdown|md)\b/i.test(codeClass || '');
    if (!isTaggedRewrite && !(rawText.length >= 160 && hasLatexCommands(rawText))) return false;
    // Guard against short formula/snippet examples being mistaken for a full-section rewrite.
    if (baseText.length >= 240 && rawText.length < Math.min(180, Math.floor(baseText.length * 0.35))) return false;
    const baseWords = new Set(normalizeMatchText(baseText).toLowerCase().split(/\s+/).filter(w => w.length >= 4));
    if (baseWords.size >= 8) {
      const rawWords = normalizeMatchText(rawText).toLowerCase().split(/\s+/).filter(w => w.length >= 4);
      let shared = 0;
      for (const w of rawWords) if (baseWords.has(w)) shared++;
      if (shared < Math.min(4, Math.ceil(baseWords.size * 0.15))) return false;
    }
    return true;
  }

  // 1. Enhance chat message blockquotes and revision blocks (latex-edit JSON, full LaTeX/Markdown rewrites)
  function enhanceChatEntry(el, entry) {
    if (!el || typeof el.querySelectorAll !== 'function') return;
    const blockquotes = [...el.querySelectorAll('blockquote')];
    const claimedQuotes = new Set();
    let editCardCount = 0;
    const isAdoptableReply = !entry || (entry.role !== 'user' && entry.mode !== 'discuss' && entry.canAdopt !== false);
    const currentSection = typeof selected === 'function' ? selected() : null;
    const ownerSectionId = currentSection?.id || null;
    const currentDraftText = currentSection?.text || '';
    const baseVersionText = (() => {
      if (!currentSection) return '';
      if (entry?.baseVersion) {
        const matched = Array.isArray(currentSection.versions)
          ? currentSection.versions.find(v => v && v.id === entry.baseVersion && typeof v.text === 'string')
          : null;
        return matched ? matched.text : '';
      }
      return currentDraftText;
    })();

    if (isAdoptableReply) for (const pre of el.querySelectorAll('pre')) {
      if (pre.classList?.contains('markdown-source') || String(pre.className || '').split(/\s+/).includes('markdown-source')) continue;
      if (typeof pre.closest === 'function' && pre.closest('.reading-trace, .lp-edit-card')) continue;
      const code = pre.querySelector('code');
      const raw = (code ? code.textContent : pre.textContent || '').trim();
      let expandedEdits = [];
      let isFullRewrite = false;
      let isMarkdownRewrite = false;

      if (raw.startsWith('{') && raw.includes('"edits"')) {
        let parsed;
        try { parsed = JSON.parse(raw); } catch { continue; }
        if (!parsed || !Array.isArray(parsed.edits) || !parsed.edits.length) continue;
        for (const item of parsed.edits) {
          if (!item || typeof item.old !== 'string' || !item.old.length || typeof item.new !== 'string') continue;
          for (const sub of splitEditByParagraphs(item.old, item.new)) {
            expandedEdits.push(sub);
          }
        }
      } else {
        const cls = String(code?.className || '');
        if (!looksLikeFullSectionRewrite(raw, baseVersionText, cls)) continue;
        isFullRewrite = true;
        isMarkdownRewrite = /\blanguage-(?:markdown|md)\b/i.test(cls) && !hasLatexCommands(raw);
        expandedEdits = splitEditByParagraphs(baseVersionText, raw).filter(sub => sub.old !== sub.new);
      }

      const validEdits = expandedEdits.map((item, idx) => {
        const alreadyApplied = Boolean(
          currentDraftText &&
          item.old !== item.new &&
          item.new.length > 0 &&
          !currentDraftText.includes(item.old) &&
          currentDraftText.includes(item.new)
        );
        return {
          index: idx + 1,
          old: item.old,
          aiNew: item.new,
          currentNew: item.new,
          appliedText: alreadyApplied ? item.new : null,
          selected: !alreadyApplied,
          applied: alreadyApplied,
          edited: false,
          inlined: false,
        };
      });
      if (!validEdits.length) continue;

      const card = document.createElement('div');
      card.className = 'lp-edit-card';
      const head = document.createElement('div');
      head.className = 'lp-edit-head';
      const headLeft = document.createElement('div');
      headLeft.className = 'lp-edit-head-left';
      const label = document.createElement('span');
      label.textContent = (isFullRewrite ? '整章修改对比预览（' : '修改对比预览（') + validEdits.length + ' 处）';
      const cardStatus = document.createElement('span');
      cardStatus.className = 'lp-edit-status';
      headLeft.append(label, cardStatus);

      const headActions = document.createElement('div');
      headActions.className = 'lp-edit-head-actions';
      const applySelectedBtn = document.createElement('button');
      applySelectedBtn.type = 'button';
      applySelectedBtn.className = 'lp-apply-selected';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      const rawToggleLabel = isFullRewrite ? (isMarkdownRewrite ? '查看源码' : '查看 LaTeX 源码') : '查看原始 JSON';
      toggle.textContent = rawToggleLabel;
      headActions.append(applySelectedBtn, toggle);
      head.append(headLeft, headActions);

      const diffWrap = document.createElement('div');
      diffWrap.className = 'lp-edit-list';

      let applying = false;
      const chunkRefs = [];

      function syncHeader() {
        const activeCount = validEdits.filter(e => e.selected && !e.applied).length;
        const remainingCount = validEdits.filter(e => !e.applied).length;
        applySelectedBtn.textContent = '采用已选（' + activeCount + '/' + validEdits.length + '）';
        applySelectedBtn.disabled = applying || activeCount === 0;
        applySelectedBtn.hidden = remainingCount === 0;
      }

      function setFeedback(msgEl, text, isError) {
        cardStatus.textContent = text;
        if (cardStatus.classList && typeof cardStatus.classList.toggle === 'function') {
          cardStatus.classList.toggle('is-error', Boolean(isError));
        }
        if (msgEl) {
          msgEl.textContent = text;
          msgEl.hidden = !text;
          if (msgEl.classList && typeof msgEl.classList.toggle === 'function') {
            msgEl.classList.toggle('is-error', Boolean(isError));
          }
        }
      }

      async function commitEdits(targets, reason, successMsg, msgEl = null) {
        if (applying) return false;
        if (typeof busy !== 'undefined' && busy) {
          setFeedback(msgEl, '当前正在处理其他任务，请稍候。', true);
          return false;
        }
        const s = typeof selected === 'function' ? selected() : null;
        const core = typeof WorkspaceCore !== 'undefined' ? WorkspaceCore : root.WorkspaceCore;
        if (!s || !core || !ownerSectionId || s.id !== ownerSectionId) {
          setFeedback(msgEl, '请先选择要写入的章节。', true);
          return false;
        }
        if (typeof sectionSourceReady === 'function' && !sectionSourceReady(s, msgEl || cardStatus)) {
          if (msgEl && msgEl.textContent) setFeedback(msgEl, msgEl.textContent, true);
          return false;
        }
        applying = true;
        setFeedback(msgEl, '正在写入修改…', false);
        syncHeader();
        const prevText = s.text;
        const prevVersionsLen = Array.isArray(s.versions) ? s.versions.length : 0;
        const prevPending = s.pending;
        let committed = false;
        const rollback = () => {
          if (!committed) return;
          s.text = prevText;
          if (Array.isArray(s.versions)) s.versions.length = prevVersionsLen;
          s.pending = prevPending;
          committed = false;
        };
        try {
          const nextText = applyPartialEdits(
            s.text || '',
            targets.map(t => ({ old: t.old, new: t.currentNew }))
          );
          core.commit(s, nextText, reason);
          committed = true;
          s.pending = null;
          if (typeof persist === 'function') {
            const ok = await persist();
            if (!ok) {
              rollback();
              setFeedback(msgEl, '', false);
              return false;
            }
          }
          for (const t of targets) {
            t.applied = true;
            t.appliedText = t.currentNew;
            t.selected = false;
          }
          if (typeof renderSections === 'function') renderSections();
          if (typeof renderDraft === 'function') renderDraft();
          setFeedback(msgEl, successMsg, false);
          return true;
        } catch (err) {
          rollback();
          setFeedback(msgEl, err?.message || String(err), true);
          return false;
        } finally {
          applying = false;
          for (const ref of chunkRefs) ref.sync();
          syncHeader();
        }
      }

      async function revertEdit(target, msgEl = null) {
        if (applying || !target.applied || typeof target.appliedText !== 'string') return false;
        if (typeof busy !== 'undefined' && busy) {
          setFeedback(msgEl, '当前正在处理其他任务，请稍候。', true);
          return false;
        }
        const s = typeof selected === 'function' ? selected() : null;
        const core = typeof WorkspaceCore !== 'undefined' ? WorkspaceCore : root.WorkspaceCore;
        if (!s || !core || !ownerSectionId || s.id !== ownerSectionId) {
          setFeedback(msgEl, '请先选择要写入的章节。', true);
          return false;
        }
        if (typeof sectionSourceReady === 'function' && !sectionSourceReady(s, msgEl || cardStatus)) {
          if (msgEl && msgEl.textContent) setFeedback(msgEl, msgEl.textContent, true);
          return false;
        }
        applying = true;
        setFeedback(msgEl, '正在写入修改…', false);
        syncHeader();
        const prevText = s.text;
        const prevVersionsLen = Array.isArray(s.versions) ? s.versions.length : 0;
        const prevPending = s.pending;
        let committed = false;
        const rollback = () => {
          if (!committed) return;
          s.text = prevText;
          if (Array.isArray(s.versions)) s.versions.length = prevVersionsLen;
          s.pending = prevPending;
          committed = false;
        };
        try {
          if (!target.appliedText) {
            throw new Error('已采用文本已变化，无法直接撤回，请在“版本”中恢复。');
          }
          let nextText;
          try {
            nextText = applyPartialEdits(s.text || '', [{ old: target.appliedText, new: target.old }]);
          } catch {
            throw new Error('已采用文本已变化，无法直接撤回，请在“版本”中恢复。');
          }
          core.commit(s, nextText, '撤回单处修改 #' + target.index);
          committed = true;
          s.pending = null;
          if (typeof persist === 'function') {
            const ok = await persist();
            if (!ok) {
              rollback();
              setFeedback(msgEl, '', false);
              return false;
            }
          }
          target.applied = false;
          target.appliedText = null;
          target.selected = true;
          if (typeof renderSections === 'function') renderSections();
          if (typeof renderDraft === 'function') renderDraft();
          setFeedback(msgEl, '已撤回修改 #' + target.index, false);
          return true;
        } catch (err) {
          rollback();
          setFeedback(msgEl, err?.message || String(err), true);
          return false;
        } finally {
          applying = false;
          for (const ref of chunkRefs) ref.sync();
          syncHeader();
        }
      }

      for (const item of validEdits) {
        const chunk = document.createElement('div');
        chunk.className = 'lp-edit-chunk';

        const bar = document.createElement('div');
        bar.className = 'lp-chunk-bar';
        const left = document.createElement('label');
        left.className = 'lp-chunk-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        const idxLabel = document.createElement('span');
        idxLabel.textContent = '修改 #' + item.index;
        const editedBadge = document.createElement('span');
        editedBadge.className = 'lp-chunk-badge lp-badge-edited';
        editedBadge.textContent = '已编辑';
        editedBadge.hidden = true;
        const appliedBadge = document.createElement('span');
        appliedBadge.className = 'lp-chunk-badge lp-badge-applied';
        appliedBadge.textContent = '已采用';
        appliedBadge.hidden = true;
        left.append(cb, idxLabel, editedBadge, appliedBadge);

        const actions = document.createElement('div');
        actions.className = 'lp-chunk-actions';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'lp-chunk-copy-btn';
        copyBtn.textContent = '复制';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'lp-chunk-edit-btn';
        editBtn.textContent = '在线修改';
        const acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.className = 'lp-chunk-accept-btn';
        acceptBtn.textContent = '接受此修改';
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'lp-chunk-undo-btn';
        undoBtn.textContent = '撤回修改';
        undoBtn.hidden = true;
        actions.append(copyBtn, editBtn, acceptBtn, undoBtn);
        bar.append(left, actions);

        const chunkMsg = document.createElement('div');
        chunkMsg.className = 'lp-chunk-msg';
        chunkMsg.hidden = true;

        const diffBody = document.createElement('div');
        diffBody.className = 'lp-chunk-diff';
        renderDiff(diffBody, item.old, item.currentNew);

        const editorWrap = document.createElement('div');
        editorWrap.className = 'lp-chunk-editor-wrap';
        editorWrap.hidden = true;
        const textarea = document.createElement('textarea');
        textarea.className = 'lp-chunk-editor';
        textarea.rows = 4;
        textarea.placeholder = '编辑修改后的文本…';
        let liveTimer = null;
        function autoSizeEditor() {
          if (!textarea.style) return;
          textarea.style.height = 'auto';
          const h = textarea.scrollHeight || 0;
          if (h > 0) textarea.style.height = Math.max(120, h + 6) + 'px';
        }
        textarea.oninput = () => {
          autoSizeEditor();
          if (typeof setTimeout === 'function') {
            if (liveTimer) clearTimeout(liveTimer);
            liveTimer = setTimeout(() => {
              renderDiff(diffBody, item.old, textarea.value);
            }, 120);
          }
        };
        const editorActions = document.createElement('div');
        editorActions.className = 'lp-chunk-editor-actions';
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'lp-chunk-done-btn';
        doneBtn.textContent = '完成编辑';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'lp-chunk-reset-btn';
        resetBtn.textContent = '恢复 AI 建议';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = '取消';
        editorActions.append(doneBtn, resetBtn, cancelBtn);
        editorWrap.append(textarea, editorActions);

        function syncChunk() {
          cb.checked = item.selected;
          cb.disabled = item.applied || applying;
          editedBadge.hidden = !item.edited;
          appliedBadge.hidden = !item.applied;
          editBtn.hidden = item.applied;
          editBtn.disabled = applying;
          acceptBtn.hidden = item.applied;
          acceptBtn.disabled = item.applied || applying;
          acceptBtn.textContent = item.applied ? '已采用' : '接受此修改';
          undoBtn.hidden = !item.applied;
          undoBtn.disabled = applying;
          if (chunk.classList && typeof chunk.classList.toggle === 'function') {
            chunk.classList.toggle('is-applied', item.applied);
            chunk.classList.toggle('is-skipped', !item.selected && !item.applied);
          }
          if (item.applied) editorWrap.hidden = true;
        }

        cb.onchange = () => {
          item.selected = Boolean(cb.checked);
          syncChunk();
          syncHeader();
        };

        let copyResetTimer = null;
        copyBtn.onclick = () => {
          const textToCopy = !editorWrap.hidden ? textarea.value : item.currentNew;
          const onCopied = () => {
            copyBtn.textContent = '已复制';
            if (typeof setTimeout === 'function') {
              if (copyResetTimer) clearTimeout(copyResetTimer);
              copyResetTimer = setTimeout(() => { copyBtn.textContent = '复制'; }, 1500);
            }
          };
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(textToCopy).then(onCopied).catch(() => {
              if (typeof localStatus === 'function') localStatus('请选中文字手动复制。');
            });
          } else {
            onCopied();
          }
        };

        editBtn.onclick = () => {
          if (item.applied || applying) return;
          textarea.value = item.currentNew;
          editorWrap.hidden = false;
          autoSizeEditor();
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(autoSizeEditor);
          if (typeof textarea.focus === 'function') textarea.focus();
        };

        doneBtn.onclick = () => {
          item.currentNew = textarea.value;
          item.edited = item.currentNew !== item.aiNew;
          editorWrap.hidden = true;
          renderDiff(diffBody, item.old, item.currentNew);
          syncChunk();
          syncHeader();
        };

        resetBtn.onclick = () => {
          textarea.value = item.aiNew;
          item.currentNew = item.aiNew;
          item.edited = false;
          renderDiff(diffBody, item.old, item.currentNew);
          syncChunk();
          syncHeader();
        };

        cancelBtn.onclick = () => {
          if (liveTimer) clearTimeout(liveTimer);
          editorWrap.hidden = true;
          renderDiff(diffBody, item.old, item.currentNew);
        };

        acceptBtn.onclick = async () => {
          if (!editorWrap.hidden) {
            item.currentNew = textarea.value;
            item.edited = item.currentNew !== item.aiNew;
            editorWrap.hidden = true;
            renderDiff(diffBody, item.old, item.currentNew);
          }
          await commitEdits(
            [item],
            '采用单处修改 #' + item.index,
            '已采用修改 #' + item.index,
            chunkMsg
          );
        };

        undoBtn.onclick = async () => {
          await revertEdit(item, chunkMsg);
        };

        chunk.append(bar, chunkMsg, diffBody, editorWrap);
        chunkRefs.push({ sync: syncChunk });
        syncChunk();

        // Mount directly in place of a uniquely matching blockquote in the reply body if present.
        const matchingQuotes = blockquotes.filter(bq => !claimedQuotes.has(bq) && matchesInlineQuote(bq.textContent || '', item.aiNew));
        if (matchingQuotes.length === 1) {
          const matchedBq = matchingQuotes[0];
          claimedQuotes.add(matchedBq);
          item.inlined = true;
          chunk.className = 'lp-edit-chunk lp-edit-chunk-inline';
          if (typeof matchedBq.replaceWith === 'function') matchedBq.replaceWith(chunk);
          else matchedBq.replaceChildren(chunk);
        } else {
          diffWrap.append(chunk);
        }
      }

      applySelectedBtn.onclick = async () => {
        const targets = validEdits.filter(e => e.selected && !e.applied);
        if (!targets.length) {
          cardStatus.textContent = '请先勾选至少一处未采用的修改。';
          return;
        }
        await commitEdits(
          targets,
          '采用已选局部修改（' + targets.length + ' 处）',
          '已采用 ' + targets.length + ' 处修改'
        );
      };

      syncHeader();

      const anyInlined = validEdits.some(e => e.inlined);
      const hasBottomChunks = validEdits.some(e => !e.inlined);
      if (!hasBottomChunks) diffWrap.hidden = true;
      pre.hidden = true;
      toggle.onclick = () => {
        const showRaw = pre.hidden;
        pre.hidden = !showRaw;
        diffWrap.hidden = showRaw || !hasBottomChunks;
        toggle.textContent = showRaw ? '返回修订对比' : rawToggleLabel;
      };
      card.append(head, diffWrap);
      const bodyEl = el.querySelector?.('.body');
      if (anyInlined && bodyEl && typeof bodyEl.prepend === 'function') {
        bodyEl.prepend(card);
        if (typeof card.after === 'function') card.after(pre);
      } else {
        pre.before(card);
      }
      if (editCardCount === 0) {
        const prefBtn = el.querySelector?.('.pref-used-button');
        if (prefBtn) headActions.append(prefBtn);
      }
      editCardCount++;
    }

    // Beautify remaining standalone LaTeX blockquotes with a toggle back to raw source
    for (const bq of blockquotes) {
      if (claimedQuotes.has(bq)) continue;
      const rawText = bq.textContent || '';
      if (!hasLatexCommands(rawText)) continue;
      const rawClone = document.createElement('div');
      rawClone.className = 'lp-raw-quote';
      rawClone.textContent = rawText;
      rawClone.hidden = true;
      const pretty = document.createElement('div');
      renderReading(pretty, rawText);
      const tools = document.createElement('div');
      tools.className = 'lp-quote-tools';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lp-mini-toggle';
      btn.textContent = '查看 LaTeX 源码';
      btn.onclick = () => {
        const showRaw = rawClone.hidden;
        rawClone.hidden = !showRaw;
        pretty.hidden = showRaw;
        btn.textContent = showRaw ? '返回阅读排版' : '查看 LaTeX 源码';
      };
      tools.append(btn);
      bq.replaceChildren(tools, pretty, rawClone);
    }

    if (editCardCount > 0) {
      for (const btn of el.querySelectorAll('button.adopt-button, button.copy-reply-button')) {
        btn.hidden = true;
      }
    }
  }

  if (typeof renderEntry === 'function') {
    const prevRenderEntry = renderEntry;
    renderEntry = function (entry) {
      const el = prevRenderEntry(entry);
      enhanceChatEntry(el, entry);
      return el;
    };
  }

  // 2. Enhance #draft-preview (renderSource) with reading view + source toggle for LaTeX sections
  if (typeof renderSource === 'function') {
    const prevRenderSource = renderSource;
    renderSource = function (element, text) {
      if (!project?.latex || !element || element.id === 'proposal-before') {
        return prevRenderSource(element, text);
      }
      element.replaceChildren();
      const wrap = document.createElement('div');
      wrap.className = 'lp-draft-wrap';
      const tools = document.createElement('div');
      tools.className = 'lp-draft-tools';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lp-mini-toggle';
      btn.textContent = '查看 LaTeX 源码';
      tools.append(btn);
      const reading = document.createElement('div');
      renderReading(reading, text);
      const raw = document.createElement('pre');
      raw.className = 'tex-source-preview';
      raw.textContent = text;
      raw.hidden = true;
      btn.onclick = () => {
        const showRaw = raw.hidden;
        raw.hidden = !showRaw;
        reading.hidden = showRaw;
        btn.textContent = showRaw ? '返回阅读排版' : '查看 LaTeX 源码';
      };
      wrap.append(tools, reading, raw);
      element.append(wrap);
    };
  }

  // 3. Upgrade #proposal-dialog with 3-mode view: diff (default) | reading | LaTeX source editor
  const proposalDialog = $('proposal-dialog');
  if (proposalDialog && $('proposal-after') && typeof openProposal === 'function') {
    const tabs = document.createElement('div');
    tabs.id = 'proposal-view-tabs';
    tabs.className = 'lp-proposal-tabs';
    const bDiff = document.createElement('button'); bDiff.type = 'button'; bDiff.id = 'proposal-tab-diff'; bDiff.textContent = '修订对比';
    const bSource = document.createElement('button'); bSource.type = 'button'; bSource.id = 'proposal-tab-source'; bSource.textContent = 'LaTeX 源码编辑';
    tabs.append(bDiff, bSource);

    const visualPane = document.createElement('div');
    visualPane.id = 'proposal-visual-pane';
    const compareBox = proposalDialog.querySelector('.compare');
    if (compareBox) {
      compareBox.before(tabs, visualPane);
    }

    function setProposalTab(mode) {
      bDiff.setAttribute('aria-pressed', String(mode === 'diff'));
      bSource.setAttribute('aria-pressed', String(mode === 'source'));
      if (!compareBox) return;
      if (mode === 'source') {
        visualPane.hidden = true;
        compareBox.hidden = false;
        return;
      }
      compareBox.hidden = true;
      visualPane.hidden = false;
      const before = selected()?.text || '';
      const after = $('proposal-after').value || '';
      renderDiff(visualPane, before, after);
    }

    bDiff.onclick = () => setProposalTab('diff');
    bSource.onclick = () => setProposalTab('source');

    const prevOpenProposal = openProposal;
    openProposal = function () {
      prevOpenProposal();
      if (project?.latex) {
        tabs.hidden = false;
        setProposalTab('diff');
      } else {
        tabs.hidden = true;
        visualPane.hidden = true;
        if (compareBox) compareBox.hidden = false;
      }
    };
  }
})(globalThis);

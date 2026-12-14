'use strict';
(function (root) {
  function extractCiteKeys(text) {
    const out = [];
    const seen = new Set();
    const re = /\\(?:[a-zA-Z]*cite[a-zA-Z*]*)\s*(?:\[[^\]]*\]\s*)*\{([^}]+)\}/g;
    for (const m of String(text || '').matchAll(re)) {
      for (const part of m[1].split(',')) {
        const k = part.trim();
        if (k && !seen.has(k)) {
          seen.add(k);
          out.push(k);
        }
      }
    }
    return out;
  }

  function findMissingCitations(text, knownKeys) {
    if (!knownKeys || !knownKeys.size) return [];
    return extractCiteKeys(text).filter(k => !knownKeys.has(k));
  }

  root.BibCore = { extractCiteKeys, findMissingCitations };
  if (typeof module !== 'undefined') module.exports = root.BibCore;

  if (typeof document === 'undefined' || typeof $ !== 'function') return;

  let bibOverview = null;
  let bibKnownKeys = new Set();
  let bibKnownProjectId = null;
  let bibPendingPdfData = null;
  let bibPendingPdfName = '';
  let bibPendingAbstract = '';
  let bibPendingPdfUrl = '';
  let bibBusy = false;

  function bibAPI(path, body) {
    return localAPI('/api/bib' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Draft-Agent': '1' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }

  function bibStatus(text) {
    const el = $('bib-status');
    if (el) el.textContent = text;
  }

  function bibWorking(value) {
    bibBusy = value;
    for (const id of ['bib-close', 'bib-extract', 'bib-append', 'bib-search-btn', 'bib-pdf-pick']) {
      const el = $(id);
      if (el) el.disabled = value;
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('读取本地 PDF 失败'));
      reader.readAsDataURL(file);
    });
  }

  function isCompareSection(sec) {
    if (!sec || !sec.title) return false;
    const t = String(sec.title).toLowerCase();
    return t.includes('related work') || t.includes('introduction') || t.includes('相关工作') || t.includes('引言');
  }

  function updateCompareBar() {
    const bar = $('bib-compare-bar');
    if (!bar) return;
    const sec = typeof selected === 'function' ? selected() : null;
    const show = Boolean(project && isCompareSection(sec));
    bar.hidden = !show;
    if (!show) return;
    const count = (bibOverview?.selected_paper_ids || []).length;
    if ($('bib-pick-compare')) {
      $('bib-pick-compare').textContent = count > 0 ? '选择对比文献（' + count + '）' : '选择对比文献';
    }
  }

  async function refreshBibOverview(silent = false) {
    if (!project) return null;
    const secId = typeof selected === 'function' ? (selected()?.id || '') : '';
    const qs = new URLSearchParams({ workspaceId: project.id, sectionId: secId });
    try {
      const data = await bibAPI('/overview?' + qs);
      bibOverview = data;
      bibKnownProjectId = project.id;
      bibKnownKeys = new Set(data.keys || []);
      renderBibOverview();
      updateCompareBar();
      return data;
    } catch (e) {
      if (!silent) bibStatus(e.message);
      return null;
    }
  }

  function renderBibEntries(items) {
    const list = $('bib-entry-list');
    if (!list) return;
    list.replaceChildren();
    if (!items || !items.length) {
      const p = document.createElement('p');
      p.className = 'bib-item-sub';
      p.textContent = '未找到匹配的文献条目。';
      list.append(p);
      return;
    }
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'bib-item';
      const info = document.createElement('div');
      info.className = 'bib-item-info';
      const key = document.createElement('div');
      key.className = 'bib-item-key';
      key.textContent = item.key + (item.year ? ' (' + item.year + ')' : '');
      const title = document.createElement('div');
      title.className = 'bib-item-title';
      title.textContent = item.title || item.key;
      const sub = document.createElement('div');
      sub.className = 'bib-item-sub';
      sub.textContent = [item.author, item.venue, item.file].filter(Boolean).join(' · ');
      info.append(key, title, sub);

      const btns = document.createElement('div');
      btns.className = 'bib-item-btns';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = '复制 \\cite';
      copyBtn.onclick = () => {
        const cite = '\\cite{' + item.key + '}';
        navigator.clipboard?.writeText(cite).then(() => bibStatus('已复制 ' + cite)).catch(() => bibStatus(cite));
      };
      const insertBtn = document.createElement('button');
      insertBtn.type = 'button';
      insertBtn.textContent = '插入输入框';
      insertBtn.onclick = () => {
        const prompt = $('prompt');
        const cite = '\\cite{' + item.key + '}';
        prompt.value = prompt.value ? prompt.value + ' ' + cite : cite;
        prompt.dispatchEvent(new Event('input', { bubbles: true }));
        $('bib-dialog').close();
        prompt.focus();
      };
      btns.append(copyBtn, insertBtn);
      row.append(info, btns);
      list.append(row);
    }
  }

  function renderCitedPapers() {
    const list = $('bib-cited-list');
    if (!list || !bibOverview) return;
    list.replaceChildren();
    const papers = bibOverview.cited_papers || [];
    const checkedIds = new Set(bibOverview.selected_paper_ids || []);
    const sec = typeof selected === 'function' ? selected() : null;
    if ($('bib-cited-scope')) {
      $('bib-cited-scope').textContent = sec
        ? '当前章节：' + sec.title + '（勾选后写作 Agent 可读原文并引用对应 citekey）'
        : '提示：先在左侧选择一个章节（如 Related Work），再勾选本项目待综述 PDF。';
    }
    if (!papers.length) {
      const p = document.createElement('p');
      p.className = 'bib-item-sub';
      p.textContent = '当前 Project 尚无待综述 PDF；在上方上传论文 PDF 并写入 .bib 时可自动保存至此（与全局写作论文库隔离）。';
      list.append(p);
      return;
    }
    for (const paper of papers) {
      const row = document.createElement('div');
      row.className = 'bib-cited-item';
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checkedIds.has(paper.id);
      cb.disabled = !sec;
      cb.onchange = async () => {
        if (!sec) return;
        if (cb.checked) checkedIds.add(paper.id);
        else checkedIds.delete(paper.id);
        try {
          await bibAPI('/section-papers', { workspaceId: project.id, sectionId: sec.id, paper_ids: [...checkedIds] });
          bibOverview.selected_paper_ids = [...checkedIds];
          updateCompareBar();
          bibStatus('已更新当前章节的待综述论文选择。');
        } catch (e) {
          bibStatus(e.message);
        }
      };
      const info = document.createElement('div');
      info.className = 'bib-item-info';
      const head = document.createElement('div');
      head.className = 'bib-cited-head';
      const keyEl = document.createElement('span');
      keyEl.className = 'bib-item-key';
      keyEl.textContent = paper.cite_key || paper.name;
      const badge = document.createElement('span');
      badge.className = 'bib-badge';
      badge.textContent = paper.content_type === 'abstract' ? '联网摘要' : '全文 PDF';
      head.append(keyEl, badge);
      const titleEl = document.createElement('div');
      titleEl.className = 'bib-item-title';
      titleEl.textContent = paper.title || paper.name;
      const subEl = document.createElement('div');
      subEl.className = 'bib-item-sub';
      subEl.textContent = paper.pages ? paper.pages + ' 页 · ' + paper.name : paper.name;
      info.append(head, titleEl, subEl);
      label.append(cb, info);

      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '移除';
      del.onclick = async () => {
        try {
          await bibAPI('/delete-paper', { workspaceId: project.id, paper_id: paper.id });
          await refreshBibOverview();
          bibStatus('已移除本项目待综述 PDF。');
        } catch (e) {
          bibStatus(e.message);
        }
      };
      row.append(label, del);
      list.append(row);
    }
  }

  function renderBibOverview() {
    if (!bibOverview) return;
    const summary = $('bib-summary');
    if (summary) {
      summary.textContent = bibOverview.is_latex
        ? '项目文献文件：' + (bibOverview.bib_files.length ? bibOverview.bib_files.join(', ') : 'refs.bib（新建）') + ' · 共 ' + bibOverview.total_entries + ' 条引用'
        : '当前不是 LaTeX 项目，暂不支持写入 .bib 文件。';
    }
    const targetSel = $('bib-target-file');
    if (targetSel) {
      const files = bibOverview.bib_files.length ? bibOverview.bib_files : ['refs.bib'];
      targetSel.replaceChildren(...files.map(f => new Option(f, f)));
      targetSel.value = bibOverview.default_bib || files[0];
    }
    renderBibEntries(bibOverview.recent || []);
    renderCitedPapers();
  }

  function renderBibCandidates(candidates) {
    const box = $('bib-candidates');
    if (!box) return;
    box.replaceChildren();
    if (!candidates || !candidates.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    for (const c of candidates) {
      const row = document.createElement('div');
      row.className = 'bib-item';
      const info = document.createElement('div');
      info.className = 'bib-item-info';
      const head = document.createElement('div');
      head.className = 'bib-meta-bar';
      const badge = document.createElement('span');
      badge.className = 'bib-badge';
      badge.textContent = c.source === 'crossref' ? 'Crossref' : 'arXiv';
      const sub = document.createElement('span');
      sub.className = 'bib-item-sub';
      sub.textContent = [c.year, c.venue, c.id].filter(Boolean).join(' · ');
      head.append(badge, sub);
      const title = document.createElement('div');
      title.className = 'bib-item-title';
      title.textContent = c.title;
      const author = document.createElement('div');
      author.className = 'bib-item-sub';
      author.textContent = c.author || '';
      info.append(head, title, author);

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'bib-candidate-pick primary';
      pick.textContent = '选用并生成';
      pick.onclick = () => doBibExtract(c.id);
      row.append(info, pick);
      box.append(row);
    }
  }

  async function doBibExtract(overrideQuery = null) {
    if (!project || bibBusy) return;
    const query = (typeof overrideQuery === 'string' ? overrideQuery : ($('bib-query')?.value || '')).trim();
    if (!query && !bibPendingPdfData) {
      bibStatus('请输入论文标题、DOI、arXiv 链接/编号，或选择本地论文 PDF。');
      return;
    }
    bibWorking(true);
    bibStatus('正在联网检索 Crossref / arXiv 权威元数据…');
    try {
      const res = await bibAPI('/extract', {
        workspaceId: project.id,
        query,
        pdfData: typeof overrideQuery === 'string' ? null : bibPendingPdfData,
        pdfName: typeof overrideQuery === 'string' ? '' : bibPendingPdfName,
      });
      if (res.candidates?.length) {
        $('bib-preview-wrap').hidden = true;
        renderBibCandidates(res.candidates);
        bibStatus('找到 ' + res.candidates.length + ' 条候选论文，请点选确认版本以生成 BibTeX。');
        return;
      }
      renderBibCandidates([]);
      $('bib-preview-wrap').hidden = false;
      $('bib-bibtex').value = res.bibtex || '';
      bibPendingAbstract = res.abstract || '';
      bibPendingPdfUrl = res.pdf_url || '';
      const srcMap = { crossref: 'Crossref 权威元数据', arxiv: 'arXiv 官方元数据', assistant: '资料助理抽取' };
      $('bib-source-badge').textContent = srcMap[res.source] || res.source || '';
      const dupEl = $('bib-dup-badge');
      if (res.duplicate) {
        dupEl.hidden = false;
        dupEl.textContent = '疑似重复：' + res.duplicate.key + '（' + res.duplicate.file + '）';
      } else {
        dupEl.hidden = true;
      }
      if ($('bib-save-pdf')) {
        $('bib-save-pdf').disabled = false;
        $('bib-save-pdf').checked = true;
      }
      bibStatus('已提取 BibTeX，请核对 key 与字段后写入。');
    } catch (e) {
      bibStatus(e.message);
    } finally {
      bibWorking(false);
    }
  }

  async function doBibAppend() {
    if (!project || bibBusy) return;
    const bibtex = ($('bib-bibtex')?.value || '').trim();
    const bibFile = $('bib-target-file')?.value || 'refs.bib';
    if (!bibtex) {
      bibStatus('请先提取或输入 BibTeX 内容。');
      return;
    }
    bibWorking(true);
    bibStatus('正在写入 ' + bibFile + '…');
    try {
      const saveCited = Boolean($('bib-save-pdf')?.checked);
      const res = await bibAPI('/append', {
        workspaceId: project.id,
        bib_file: bibFile,
        bibtex,
        pdfData: saveCited ? bibPendingPdfData : null,
        pdfName: saveCited ? bibPendingPdfName : '',
        save_cited: saveCited,
        abstract: saveCited ? bibPendingAbstract : '',
        pdf_url: saveCited ? bibPendingPdfUrl : '',
      });
      bibPendingPdfData = null;
      bibPendingPdfName = '';
      bibPendingAbstract = '';
      bibPendingPdfUrl = '';
      if ($('bib-pdf')) $('bib-pdf').value = '';
      if ($('bib-pdf-label')) $('bib-pdf-label').textContent = '';
      $('bib-preview-wrap').hidden = true;
      $('bib-query').value = '';
      await refreshBibOverview();
      bibStatus('已成功写入 ' + res.bib_file + '：' + res.key);
    } catch (e) {
      bibStatus(e.message);
    } finally {
      bibWorking(false);
    }
  }

  async function doBibSearch() {
    if (!project) return;
    const q = ($('bib-search')?.value || '').trim();
    try {
      const res = await bibAPI('/search', { workspaceId: project.id, query: q, limit: 30 });
      renderBibEntries(res.matches || []);
    } catch (e) {
      bibStatus(e.message);
    }
  }

  if ($('bib-open')) {
    $('bib-open').onclick = async () => {
      if (busy || loadingFile) return;
      if (!project) {
        localStatus('请先新建或打开一个 Project。');
        return;
      }
      $('bib-dialog').showModal();
      bibStatus('正在读取项目文献库…');
      await refreshBibOverview();
      bibStatus('');
    };
  }
  if ($('bib-pick-compare')) {
    $('bib-pick-compare').onclick = async () => {
      if (busy || loadingFile || !project) return;
      await $('bib-open').onclick();
      $('bib-cited-list')?.scrollIntoView?.({ block: 'nearest' });
    };
  }
  if ($('bib-run-compare')) {
    $('bib-run-compare').onclick = async () => {
      if (busy || loadingFile || !project) return;
      const sec = typeof selected === 'function' ? selected() : null;
      if (!sec) return;
      if (!bibOverview || bibKnownProjectId !== project.id) await refreshBibOverview(true);
      const selectedIds = new Set(bibOverview?.selected_paper_ids || []);
      const picked = (bibOverview?.cited_papers || []).filter(p => selectedIds.has(p.id));
      if (!picked.length) {
        localStatus('请先勾选至少一篇要对比的待综述文献。');
        await $('bib-pick-compare').onclick();
        return;
      }
      if (typeof setConversationMode === 'function') setConversationMode('revise');
      const listText = picked.map(p => (p.title || p.name) + (p.cite_key ? ' (\\cite{' + p.cite_key + '})' : '')).join('；');
      const instruction = '请阅读我为当前章节勾选的待综述文献（' + listText + '），结合原文内容归纳它们的方法路线与局限，并与本文方法进行有据对比，准确使用对应的真实 \\cite 引用。';
      const prompt = $('prompt');
      prompt.value = [prompt.value.trim(), instruction].filter(Boolean).join('\n\n');
      prompt.dispatchEvent(new Event('input', { bubbles: true }));
      prompt.focus();
      localStatus('已填入基于已选文献的对比撰写指令，检查后发送。');
    };
  }
  if ($('bib-close')) $('bib-close').onclick = () => { if (!bibBusy) $('bib-dialog').close(); };
  if ($('bib-dialog')) $('bib-dialog').addEventListener('cancel', e => { if (bibBusy) e.preventDefault(); });
  if ($('bib-extract')) $('bib-extract').onclick = () => doBibExtract();
  if ($('bib-query')) $('bib-query').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doBibExtract(); } };
  if ($('bib-append')) $('bib-append').onclick = doBibAppend;
  if ($('bib-search-btn')) $('bib-search-btn').onclick = doBibSearch;
  if ($('bib-search')) $('bib-search').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doBibSearch(); } };
  if ($('bib-pdf-pick')) $('bib-pdf-pick').onclick = () => $('bib-pdf')?.click();
  if ($('bib-pdf')) {
    $('bib-pdf').onchange = async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        bibPendingPdfData = await fileToBase64(file);
        bibPendingPdfName = file.name;
        if ($('bib-pdf-label')) $('bib-pdf-label').textContent = file.name;
        bibStatus('已选择 PDF：' + file.name + '，点击“提取 BibTeX”即可解析。');
      } catch (err) {
        bibStatus(err.message);
      }
    };
  }

  function buildCitationGuardBanner(entry) {
    if (!entry || entry.role !== 'model' || entry.mode === 'discuss') return null;
    const s = typeof selected === 'function' ? selected() : null;
    if (!s || !s.initialized || s.format !== 'latex' || !project?.latex) return null;
    if (bibKnownProjectId !== project.id) {
      refreshBibOverview(true);
      return null;
    }
    if (!bibKnownKeys.size) return null;
    let rev;
    try {
      rev = WorkspaceCore.latexRevision(s, entry);
    } catch {
      return null;
    }
    const missing = findMissingCitations(rev.text, bibKnownKeys);
    if (!missing.length) return null;
    const warn = document.createElement('div');
    warn.className = 'bib-hallucination-warn';
    const text = document.createElement('span');
    text.textContent = '引用防幻觉提示：以下引用键未在项目 .bib 中定义：' + missing.join(', ');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '打开引用助手补充';
    btn.onclick = () => $('bib-open')?.click();
    warn.append(text, btn);
    return warn;
  }

  if (typeof renderEntry === 'function') {
    const prevRender = renderEntry;
    renderEntry = function (entry) {
      const el = prevRender(entry);
      const banner = buildCitationGuardBanner(entry);
      if (banner && el) el.append(banner);
      return el;
    };
  }
  if (typeof renderSections === 'function') {
    const prevRenderSections = renderSections;
    renderSections = function () {
      const res = prevRenderSections();
      updateCompareBar();
      const sec = typeof selected === 'function' ? selected() : null;
      if (project && isCompareSection(sec)) refreshBibOverview(true);
      return res;
    };
  }
  if (typeof setBusy === 'function') {
    const prevSetBusy = setBusy;
    setBusy = function (value) {
      prevSetBusy(value);
      if ($('bib-pick-compare')) $('bib-pick-compare').disabled = value;
      if ($('bib-run-compare')) $('bib-run-compare').disabled = value;
    };
  }
  if (typeof loadProject === 'function') {
    const prevLoad = loadProject;
    loadProject = async function (id) {
      const res = await prevLoad(id);
      updateCompareBar();
      if (project?.latex) refreshBibOverview(true);
      return res;
    };
  }
  updateCompareBar();
})(globalThis);

'use strict';
let consistencyReport = null;
let consistencyAssistant = null;
let consistencyBusy = false;

function consistencyAPI(path, body) {
  return localAPI('/api/consistency' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Draft-Agent': '1' },
    body: JSON.stringify(body),
  });
}

function consistencyStatus(text) {
  const el = $('consistency-status');
  if (el) el.textContent = text;
}

function consistencyWorking(value) {
  consistencyBusy = value;
  for (const id of ['consistency-close', 'consistency-refresh', 'consistency-deep', 'consistency-category', 'consistency-severity']) {
    const el = $(id);
    if (el) el.disabled = value;
  }
}

function consistencyCategoryLabel(cat) {
  return ({
    citation: '引用与标签',
    notation: '数学符号',
    terminology: '术语与缩写',
    numbers: '跨章节数值',
  })[cat] || cat;
}

function consistencySeverityLabel(sev) {
  return ({ error: '错误', warning: '警告', info: '提示' })[sev] || sev;
}

function consistencyAllIssues() {
  const local = consistencyReport?.issues || [];
  const ai = consistencyAssistant?.issues || [];
  return [...local, ...ai];
}

function selectConsistencySection(sectionId) {
  if (!sectionId || !Array.isArray(sections)) return null;
  const idx = sections.findIndex(s => s.id === sectionId);
  if (idx < 0) return null;
  if (active()) active().input = $('prompt').value;
  selectedSection = idx;
  renderSections();
  renderChat({ latest: true });
  return sections[idx];
}

function sendConsistencyToChat(issue, mode) {
  if (busy || loadingFile) return;
  const loc = (issue.locations || []).find(l => l.section_id) || issue.locations?.[0] || null;
  if (loc?.section_id) selectConsistencySection(loc.section_id);
  if (typeof setConversationMode === 'function') setConversationMode(mode);
  const prompt = $('prompt');
  const head = mode === 'discuss'
    ? '请结合当前稿核查以下一致性问题，先讨论原因和建议方案，不要直接修改正文：'
    : '请修复以下一致性问题，保持当前论文事实与其余内容不变：';
  const parts = [
    head,
    '问题：' + issue.title,
    '说明：' + issue.detail,
    loc?.excerpt ? '原文片段：' + loc.excerpt : '',
  ].filter(Boolean).join('\n');
  prompt.value = [prompt.value.trim(), parts].filter(Boolean).join('\n\n');
  prompt.dispatchEvent(new Event('input', { bubbles: true }));
  $('consistency-dialog').close();
  prompt.focus();
  localStatus(mode === 'discuss' ? '已切回「仅讨论」模式并预填问题，检查后发送。' : '已切回「修改」模式并预填指令，检查后发送。');
}

function renderConsistencySummary() {
  const el = $('consistency-summary');
  if (!el) return;
  if (!consistencyReport) {
    el.hidden = true;
    return;
  }
  const s = consistencyReport.summary;
  const all = consistencyAllIssues();
  const errs = all.filter(x => x.severity === 'error').length;
  const warns = all.filter(x => x.severity === 'warning').length;
  const infos = all.filter(x => x.severity === 'info').length;
  const pieces = [
    '扫描章节：' + s.scanned_sections + '/' + s.total_sections,
    '问题数：' + all.length + '（' + '错误 ' + errs + ' · ' + '警告 ' + warns + ' · ' + '提示 ' + infos + '）',
  ];
  if (s.is_latex && s.bib_files?.length) {
    pieces.push('文献库：' + s.bib_files.join(', ') + '（' + s.bib_entries + ' ' + '条目' + '）');
  }
  if (s.uninitialized_sections?.length) {
    pieces.push('未提取章节：' + s.uninitialized_sections.join(', ') + ' · 暂未纳入扫描：' + s.uninitialized_sections.length);
  }
  if (all.length === 0) {
    pieces.push(' · 未发现明显问题');
  }
  el.textContent = pieces.join(' · ');
  el.hidden = false;
}

function renderConsistencyList() {
  const list = $('consistency-list');
  if (!list) return;
  list.replaceChildren();
  const cat = $('consistency-category')?.value || 'all';
  const sev = $('consistency-severity')?.value || 'all';
  const items = consistencyAllIssues().filter(item =>
    (cat === 'all' || item.category === cat) && (sev === 'all' || item.severity === sev)
  );
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'consistency-empty';
    empty.textContent = '未发现当前筛选条件下的一致性问题。';
    list.append(empty);
    return;
  }
  for (const issue of items) {
    const card = document.createElement('article');
    card.className = 'consistency-card sev-' + issue.severity;
    const head = document.createElement('div');
    head.className = 'consistency-card-head';
    const sevBadge = document.createElement('span');
    sevBadge.className = 'consistency-badge sev';
    sevBadge.textContent = consistencySeverityLabel(issue.severity);
    const catBadge = document.createElement('span');
    catBadge.className = 'consistency-badge';
    catBadge.textContent = consistencyCategoryLabel(issue.category);
    const srcBadge = document.createElement('span');
    srcBadge.className = 'consistency-badge';
    srcBadge.textContent = issue.source === 'assistant' ? 'AI 复核' : '本地规则';
    const title = document.createElement('h4');
    title.textContent = issue.title;
    head.append(sevBadge, catBadge, srcBadge, title);

    const detail = document.createElement('p');
    detail.className = 'consistency-detail';
    detail.textContent = issue.detail;

    card.append(head, detail);
    if (issue.locations?.length) {
      const locs = document.createElement('div');
      locs.className = 'consistency-locs';
      for (const loc of issue.locations) {
        const line = document.createElement('div');
        line.className = 'consistency-loc';
        const where = (loc.section_title || '全稿') + (loc.line ? ' · ' + '第 ' + loc.line + ' 行' : '');
        line.textContent = '[' + where + '] ' + (loc.excerpt || '');
        locs.append(line);
      }
      card.append(locs);
    }

    const actions = document.createElement('div');
    actions.className = 'consistency-actions';
    const primaryLoc = (issue.locations || []).find(l => l.section_id);
    if (primaryLoc) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'consistency-jump';
      jump.textContent = '定位章节';
      jump.onclick = () => {
        const sec = selectConsistencySection(primaryLoc.section_id);
        $('consistency-dialog').close();
        if (sec) localStatus('已切换到对应章节：' + sec.title);
      };
      actions.append(jump);
    }
    const discuss = document.createElement('button');
    discuss.type = 'button';
    discuss.className = 'consistency-discuss';
    discuss.textContent = '发去讨论';
    discuss.onclick = () => sendConsistencyToChat(issue, 'discuss');

    const revise = document.createElement('button');
    revise.type = 'button';
    revise.className = 'consistency-revise';
    revise.textContent = '去修改';
    revise.onclick = () => sendConsistencyToChat(issue, 'revise');

    actions.append(discuss, revise);
    card.append(actions);
    list.append(card);
  }
}

async function runLocalConsistencyCheck() {
  if (!project) return;
  consistencyWorking(true);
  consistencyStatus('正在本地扫描全稿一致性…');
  try {
    consistencyReport = await consistencyAPI('/check', { workspaceId: project.id });
    consistencyAssistant = null;
    renderConsistencySummary();
    renderConsistencyList();
    consistencyStatus('');
  } catch (e) {
    consistencyStatus(e.message);
  } finally {
    consistencyWorking(false);
  }
}

async function runDeepConsistencyReview() {
  if (!project || consistencyBusy) return;
  consistencyWorking(true);
  consistencyStatus('正在调用资料助理深度复核跨章节一致性…');
  try {
    consistencyAssistant = await consistencyAPI('/deep-review', { workspaceId: project.id });
    renderConsistencySummary();
    renderConsistencyList();
    consistencyStatus('深度复核完成：' + (consistencyAssistant.summary || ''));
  } catch (e) {
    consistencyStatus(e.message);
  } finally {
    consistencyWorking(false);
  }
}

if ($('consistency-open')) {
  $('consistency-open').onclick = async () => {
    if (busy || loadingFile) return;
    if (!project) {
      localStatus('请先新建或打开一个 Project。');
      return;
    }
    $('consistency-category').value = 'all';
    $('consistency-severity').value = 'all';
    $('consistency-dialog').showModal();
    await runLocalConsistencyCheck();
  };
}
if ($('consistency-close')) $('consistency-close').onclick = () => { if (!consistencyBusy) $('consistency-dialog').close(); };
if ($('consistency-dialog')) $('consistency-dialog').addEventListener('cancel', e => { if (consistencyBusy) e.preventDefault(); });
if ($('consistency-refresh')) $('consistency-refresh').onclick = runLocalConsistencyCheck;
if ($('consistency-deep')) $('consistency-deep').onclick = runDeepConsistencyReview;
if ($('consistency-category')) $('consistency-category').onchange = renderConsistencyList;
if ($('consistency-severity')) $('consistency-severity').onchange = renderConsistencyList;

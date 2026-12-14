'use strict';

const strategyDialog = $('strategy-dialog');
const originalLibraryOpen = $('library-open').onclick;
const defaultReferenceCollection = 'default';
let strategyTarget = null;
let strategyProject = null;
let strategyProposal = null;
let strategyMemory = null;
let strategyBusy = false;
let strategyReady = false;
let strategyCatalog = {collections: [], items: []};
let strategySelected = new Set();
let strategyAuthor = '';
let savedStrategySection = '';
let strategyDestination = '';

function strategyStatus(message) {
  $('strategy-status').textContent = message;
}

function visibleStrategyPapers() {
  const collection = $('strategy-collection').value;
  return strategyCatalog.items.filter(paper =>
    paper.collection === collection && (!strategyAuthor || paper.author === strategyAuthor));
}

function updateStrategyControls() {
  for (const control of strategyDialog.querySelectorAll('button, select, input, textarea')) {
    control.disabled = strategyBusy;
  }
  const ready = !strategyBusy && strategyReady;
  for (const id of ['strategy-section','strategy-collection','strategy-upload-open','strategy-collection-new',
    'strategy-collection-create','strategy-goal']) $(id).disabled = !ready;
  const collection = $('strategy-collection').value;
  const validSection = !!$('strategy-section').value;
  const available = visibleStrategyPapers();
  $('strategy-recommend').disabled = !ready || !validSection || !strategySelected.size;
  $('strategy-collection-rename').disabled = !ready || collection === defaultReferenceCollection;
  $('strategy-collection-delete').disabled = !ready || collection === defaultReferenceCollection;
  $('strategy-collection-move').disabled = !ready || !$('strategy-collection-destination').value ||
    !available.some(paper => strategySelected.has(paper.id));
  const visibleChecked = available.filter(p => strategySelected.has(p.id));
  $('strategy-select-visible').disabled = !ready || !available.length;
  if ($('strategy-clear-visible')) $('strategy-clear-visible').disabled = !ready || !strategySelected.size;
  if ($('strategy-delete-selected')) $('strategy-delete-selected').disabled = !ready || !visibleChecked.length;
  $('strategy-memory-read').disabled = !ready || !validSection;
  $('strategy-memory-build').disabled = !ready || !validSection;
}

async function strategyTask(task) {
  if (strategyBusy) return;
  strategyBusy = true;
  updateStrategyControls();
  try {
    await task();
  } catch (error) {
    strategyStatus(error.message);
  } finally {
    strategyBusy = false;
    updateStrategyControls();
  }
}

function showStrategyPapers() {
  const region = $('strategy-papers');
  region.replaceChildren();
  const collection = $('strategy-collection').value;
  const presentAuthors = new Set(strategyCatalog.items.filter(p => p.collection === collection && p.author).map(p => p.author));
  if (strategyAuthor && !presentAuthors.has(strategyAuthor)) strategyAuthor = '';
  for (const button of $('strategy-authors').querySelectorAll('[data-author]')) {
    const a = button.dataset.author;
    button.hidden = !!a && !presentAuthors.has(a);
    button.setAttribute('aria-pressed', String(a === strategyAuthor));
  }
  const visible = visibleStrategyPapers();
  $('strategy-selected-count').textContent = strategySelected.size
    ? '已勾选 '+strategySelected.size+' 篇'
    : '请选择参考论文';
  const visibleIds = new Set(visible.map(paper => paper.id));
  const hidden = strategyCatalog.items.filter(paper => strategySelected.has(paper.id) && !visibleIds.has(paper.id));
  if (hidden.length) {
    const selected = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '其他文献库或筛选结果中的选择';
    selected.append(summary);
    for (const paper of hidden) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = paper.name+' ×';
      button.setAttribute('aria-label','取消勾选 '+paper.name);
      button.onclick = () => updateStrategySelection(() => strategySelected.delete(paper.id));
      selected.append(button);
    }
    region.append(selected);
  }
  if (!visible.length) {
    const message = document.createElement('p');
    message.textContent = strategyAuthor ? '当前库没有匹配的论文。' : '当前库暂无论文，可添加参考 PDF。';
    region.append(message);
  }
  for (const paper of visible) {
    const row = document.createElement('label');
    row.className = 'strategy-paper';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = strategySelected.has(paper.id);
    checkbox.value = paper.id;
    checkbox.disabled = strategyBusy;
    const name = document.createElement('span');
    name.textContent = paper.name;
    const status = document.createElement('small');
    status.textContent = paper.done >= paper.batches ? '已分析'
      : paper.done ? '分析中 '+paper.done+'/'+paper.batches : '待分析';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'strategy-paper-delete';
    delBtn.textContent = '删除';
    delBtn.disabled = strategyBusy;
    delBtn.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      if (strategyBusy) return;
      if (!confirm('删除参考论文“' + paper.name + '”？将同时移除本地 PDF 和风格分析缓存。')) return;
      return strategyTask(async () => {
        await libraryAPI('/delete', { paper_id: paper.id });
        strategySelected.delete(paper.id);
        await loadStrategyCatalog($('strategy-collection').value);
        if (project?.id && selected()?.id) await saveStrategySelection();
        strategyStatus('已删除参考论文。');
      });
    };
    checkbox.onchange = () => updateStrategySelection(() => {
      if (checkbox.checked) strategySelected.add(paper.id);
      else strategySelected.delete(paper.id);
    });
    row.append(checkbox, name, status, delBtn);
    region.append(row);
  }
  updateStrategyControls();
}

function fillStrategyDestinations() {
  const groups = strategyCatalog.collections.filter(group => group.id !== $('strategy-collection').value);
  const picker = $('strategy-collection-destination');
  picker.replaceChildren(new Option('选择目标文献库', ''), ...groups.map(group => new Option(group.name, group.id)));
  picker.value = groups.some(group => group.id === strategyDestination) ? strategyDestination : '';
}

function syncStrategyMemoryTargets(preferredCollection) {
  const picker = $('strategy-author');
  if (!picker) return;
  const groups = strategyCatalog.collections || [];
  const legacyAuthors = [
    ['hongxin', 'Hongxin Wei'],
    ['xuefeng', 'Xuefeng Du'],
    ['radiolab', 'Radio Lab 风格'],
  ];
  const prev = picker.value;
  picker.replaceChildren(
    ...groups.map(g => new Option('文献库：' + g.name, 'collection:' + g.id)),
    ...legacyAuthors.map(([k, label]) => new Option(label, k))
  );
  if (preferredCollection && groups.some(g => g.id === preferredCollection)) {
    picker.value = 'collection:' + preferredCollection;
  } else if ([...picker.options].some(o => o.value === prev)) {
    picker.value = prev;
  } else if (groups.length) {
    picker.value = 'collection:' + groups[0].id;
  }
}

async function loadStrategyCatalog(collection) {
  strategyCatalog = await libraryAPI('/collections');
  const groups = strategyCatalog.collections;
  const picker = $('strategy-collection');
  picker.replaceChildren(...groups.map(group => new Option(group.name, group.id)));
  picker.value = groups.some(group => group.id === collection) ? collection : defaultReferenceCollection;
  syncStrategyMemoryTargets(picker.value);
  fillStrategyDestinations();
  showStrategyPapers();
}

function strategyRequest() {
  if (project?.id !== strategyProject || selected()?.id !== strategyTarget?.id)
    throw new Error('当前章节已切换，请重新打开写作方案。');
  return {workspaceId: strategyProject, sectionId: strategyTarget.id};
}

function saveStrategySelection() {
  return libraryAPI('/section-selection', {
    ...strategyRequest(),
    collection: $('strategy-collection').value,
    paper_ids: [...strategySelected],
    goal: $('strategy-goal').value,
  });
}

function updateStrategySelection(change) {
  return strategyTask(async () => {
    const previous = new Set(strategySelected);
    change();
    try {
      await saveStrategySelection();
      clearStrategyProposal();
    } catch (error) {
      strategySelected = previous;
      throw error;
    } finally {
      showStrategyPapers();
    }
  });
}

function clearStrategyProposal() {
  if (!strategyProposal) return;
  strategyProposal = null;
  $('strategy-options').replaceChildren();
  strategyStatus('');
}

$('library-open').textContent = '章节写作方案';
$('library-open').onclick = async () => {
  if (busy || loadingFile) return;
  strategyTarget = selected();
  if (!project || !strategyTarget) return originalLibraryOpen();
  strategyProject = project.id;
  strategyMemory = null;
  strategyReady = false;
  strategyProposal = null;
  strategyAuthor = '';
  strategyDestination = '';
  for (const id of ['strategy-advanced','strategy-collection-manage']) $(id).open = false;
  $('strategy-memory-editor').hidden = true;
  $('strategy-current').textContent = [project.name, strategyTarget.title].filter(Boolean).join(' / ');
  $('strategy-section-status').textContent = '';
  $('strategy-collection-name').value = '';
  $('strategy-papers').replaceChildren();
  $('strategy-options').replaceChildren();
  strategyStatus('');
  strategyDialog.showModal();
  await strategyTask(async () => {
    const result = await libraryAPI('/strategy?'+new URLSearchParams(strategyRequest()));
    const section = $('strategy-section');
    section.replaceChildren(new Option('请选择当前章节类型',''),
      ...Object.entries(result.sections).map(([id, label]) => new Option(label, id)));
    section.value = savedStrategySection = result.section || '';
    $('strategy-goal').value = result.selection.goal;
    strategySelected = new Set(result.selection.paper_ids);
    await loadStrategyCatalog(result.selection.collection);
    strategyReady = true;
    const plan = result.dashboard?.selected_plan;
    if (plan) $('strategy-options').append(strategyPlanCard(plan.option));
  });
};

$('strategy-section').onchange = async () => {
  const picker = $('strategy-section');
  if (!picker.value) {
    picker.value = savedStrategySection;
    return;
  }
  if (strategyDirty() && !confirm('放弃未保存的章节规则修改？')) {
    picker.value = savedStrategySection;
    return;
  }
  await strategyTask(async () => {
    try {
      await libraryAPI('/section-type',{...strategyRequest(), section:picker.value});
      savedStrategySection = picker.value;
      $('strategy-section-status').textContent = '章节类型已保存。';
      strategyProposal = null;
      $('strategy-options').replaceChildren();
      strategyMemory = null;
      $('strategy-memory-editor').hidden = true;
      strategyStatus('');
    } catch (error) {
      picker.value = savedStrategySection;
      $('strategy-section-status').textContent = error.message;
    }
  });
};

$('strategy-authors').onclick = event => {
  const button = event.target.closest('button[data-author]');
  if (!button || strategyBusy) return;
  strategyAuthor = button.dataset.author;
  showStrategyPapers();
};
$('strategy-select-visible').onclick = () => updateStrategySelection(() => {
  for (const paper of visibleStrategyPapers()) strategySelected.add(paper.id);
});
if ($('strategy-clear-visible')) {
  $('strategy-clear-visible').onclick = () => updateStrategySelection(() => {
    strategySelected.clear();
  });
}
if ($('strategy-delete-selected')) {
  $('strategy-delete-selected').onclick = () => {
    if (strategyBusy) return;
    const targets = visibleStrategyPapers().filter(p => strategySelected.has(p.id));
    if (!targets.length) return;
    if (!confirm('删除当前列表中已勾选的 ' + targets.length + ' 篇参考论文？仅移除 Caret 内部副本与风格分析缓存，不会删除你电脑原文件。')) return;
    return strategyTask(async () => {
      for (const paper of targets) {
        await libraryAPI('/delete', { paper_id: paper.id });
        strategySelected.delete(paper.id);
      }
      await loadStrategyCatalog($('strategy-collection').value);
      if (project?.id && selected()?.id) await saveStrategySelection();
      strategyStatus('已删除 ' + targets.length + ' 篇参考论文。');
    });
  };
}
$('strategy-collection').onchange = () => strategyTask(async () => {
  strategyAuthor = '';
  syncStrategyMemoryTargets($('strategy-collection').value);
  fillStrategyDestinations();
  showStrategyPapers();
  await saveStrategySelection();
});
$('strategy-collection-destination').onchange = event => {
  strategyDestination = event.target.value;
  updateStrategyControls();
};
$('strategy-collection-new').onclick = () => {
  $('strategy-collection-manage').open = true;
  $('strategy-collection-name').value = '';
  $('strategy-collection-name').focus();
};

function changeStrategyCollection(action, data = {}) {
  return strategyTask(async () => {
    const current = $('strategy-collection').value;
    const result = await libraryAPI('/collections',{action,collection:current,...data});
    $('strategy-collection-name').value = '';
    if (action==='create' || action==='delete') strategyAuthor = '';
    await loadStrategyCatalog(action === 'move' ? current : result.id);
    await saveStrategySelection();
    strategyStatus('文献库已更新。');
  });
}
$('strategy-collection-create').onclick = () => changeStrategyCollection('create',{
  name:$('strategy-collection-name').value,
});
$('strategy-collection-rename').onclick = () => changeStrategyCollection('rename',{
  name:$('strategy-collection-name').value,
});
$('strategy-collection-delete').onclick = () => {
  if (confirm('删除此文献库？论文及分析将保留在默认文献库。')) return changeStrategyCollection('delete');
};
$('strategy-collection-move').onclick = () => changeStrategyCollection('move',{
  collection:$('strategy-collection-destination').value,
  paper_ids:visibleStrategyPapers().filter(paper => strategySelected.has(paper.id)).map(paper => paper.id),
});

$('strategy-upload-open').onclick = () => $('strategy-upload').click();
$('strategy-upload').onchange = event => {
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length) return;
  return strategyTask(async () => {
    const collection = $('strategy-collection').value;
    const errors = [];
    let added = 0;
    let grouped = [];
    for (const file of files) {
      strategyStatus('正在导入 '+file.name+'…');
      try {
        const paper = await uploadReferencePDF(file, collection);
        strategySelected.add(paper.id);
        if (paper.auto_grouped?.length) grouped.push(...paper.auto_grouped);
        added++;
      } catch (error) {
        errors.push(file.name+' · '+error.message);
      }
    }
    if (added) {
      strategyAuthor = '';
      const targetCol = grouped.length ? grouped[grouped.length - 1].id : collection;
      await loadStrategyCatalog(targetCol);
      await saveStrategySelection();
      clearStrategyProposal();
    }
    if (errors.length) {
      strategyStatus(errors.join('\n'));
    } else if (grouped.length) {
      const g = grouped[grouped.length - 1];
      strategyStatus('检测到作者 ' + g.author + ' 已有 ' + g.count + ' 篇论文，已自动归纳为文献库“' + g.name + '”（可在“管理文献库”中自定义名称）。');
    } else {
      strategyStatus('已导入并勾选新论文。');
    }
  });
};

let strategyFailures = [];

function updateStrategyProgress(visible, label = '', done = 0, total = 0) {
  const box = $('strategy-progress');
  if (!box) return;
  box.hidden = !visible;
  if (!visible) return;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  if ($('strategy-progress-label')) $('strategy-progress-label').textContent = label;
  if ($('strategy-progress-pct')) $('strategy-progress-pct').textContent = done + '/' + total + ' (' + pct + '%)';
  if ($('strategy-progress-fill')) $('strategy-progress-fill').style.width = pct + '%';
}

function renderStrategyFailures() {
  const box = $('strategy-failures');
  if (!box) return;
  if (!strategyFailures.length) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  const head = document.createElement('div');
  head.className = 'strategy-failures-head';
  const title = document.createElement('strong');
  title.textContent = '分析失败（' + strategyFailures.length + ' 篇，已完成批次已保留）';
  const retryAll = document.createElement('button');
  retryAll.type = 'button';
  retryAll.className = 'strategy-retry-btn';
  retryAll.textContent = '全部重试';
  retryAll.disabled = strategyBusy;
  retryAll.onclick = () => strategyTask(async () => {
    const ids = strategyFailures.map(f => f.id);
    await analyzeStrategyPapers(ids);
    strategyStatus('所选论文已全部分析完成。');
  });
  head.append(title, retryAll);

  const list = document.createElement('div');
  list.className = 'strategy-failures-list';
  for (const fail of strategyFailures) {
    const row = document.createElement('div');
    row.className = 'strategy-failure-row';
    const info = document.createElement('div');
    info.className = 'strategy-failure-info';
    const name = document.createElement('span');
    name.className = 'strategy-failure-name';
    name.textContent = fail.name + ' (' + fail.done + '/' + fail.batches + ')';
    const reason = document.createElement('small');
    reason.textContent = fail.message;
    info.append(name, reason);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'strategy-retry-btn';
    retry.textContent = '重试';
    retry.disabled = strategyBusy;
    retry.onclick = () => strategyTask(async () => {
      await analyzeStrategyPapers([fail.id]);
      if (!strategyFailures.length) strategyStatus('所选论文已全部分析完成。');
    });
    row.append(info, retry);
    list.append(row);
  }
  box.replaceChildren(head, list);
}

async function analyzeStrategyPapers(ids) {
  const targetPapers = [];
  for (const id of ids) {
    const paper = strategyCatalog.items.find(item => item.id === id);
    if (!paper) throw new Error('部分所选论文已不可用，请重新选择。');
    targetPapers.push(paper);
  }
  const totalBatches = targetPapers.reduce((sum, p) => sum + Math.max(0, p.batches || 0), 0);
  const calcDone = () => targetPapers.reduce((sum, p) => sum + Math.min(p.done || 0, p.batches || 0), 0);
  const needsWork = targetPapers.some(p => p.done < p.batches);
  const runFailures = [];
  const targetIdSet = new Set(ids);

  if (needsWork) {
    updateStrategyProgress(true, '分析进度：', calcDone(), totalBatches);
  }
  try {
    for (const paper of targetPapers) {
      if (paper.done >= paper.batches) {
        strategyFailures = strategyFailures.filter(f => f.id !== paper.id);
        continue;
      }
      let failed = false;
      while (paper.done < paper.batches) {
        const stepLabel = '正在分析 ' + paper.name + ' · ' + (paper.done + 1) + '/' + paper.batches;
        strategyStatus(stepLabel);
        updateStrategyProgress(true, stepLabel, calcDone(), totalBatches);
        try {
          const update = await libraryAPI('/analyze', { paper_id: paper.id });
          if (update.done <= paper.done) throw new Error('分析进度未更新，请重试。');
          Object.assign(paper, update);
          showStrategyPapers();
          updateStrategyProgress(true, stepLabel, calcDone(), totalBatches);
        } catch (error) {
          failed = true;
          runFailures.push({
            id: paper.id,
            name: paper.name,
            done: paper.done,
            batches: paper.batches,
            message: error.message,
          });
          break;
        }
      }
      if (!failed) {
        strategyFailures = strategyFailures.filter(f => f.id !== paper.id);
      }
    }
    const kept = strategyFailures.filter(f => !targetIdSet.has(f.id));
    strategyFailures = [...kept, ...runFailures];
    renderStrategyFailures();
    if (runFailures.length) {
      const first = runFailures[0];
      throw new Error('分析失败 · ' + first.name + '\n' + first.message + '\n已完成批次已保留，可重新生成继续。');
    }
  } finally {
    if (!runFailures.length) {
      updateStrategyProgress(false);
    } else {
      updateStrategyProgress(true, '分析进度：', calcDone(), totalBatches);
    }
  }
}

function strategyPlanCard(option, index) {
  const card = document.createElement('article');
  card.className = 'strategy-card';
  const heading = document.createElement('h3');
  heading.textContent = index === undefined ? '已选方案：'+option.title : option.title;
  const body = document.createElement('p');
  const sources = [...new Set((option.sources || []).map(source => source.paper+' 第 '+source.page+' 页'))];
  body.textContent = '切入点：'+option.hook+'\n贡献定位：'+option.contribution_framing+
    '\n段落安排：\n'+option.paragraph_plan.map((step, i) => (i+1)+'. '+step).join('\n')+
    '\n适用原因：'+option.why_fit+(option.risks.length?'\n需核对：'+option.risks.join('；'):'')+
    '\n参考依据：'+(sources.join('；')||'当前稿');
  card.append(heading, body);
  if (index !== undefined) {
    const adopt = document.createElement('button');
    adopt.type = 'button';
    adopt.textContent = '选用方案并返回对话';
    adopt.onclick = () => adoptStrategy(index);
    card.append(adopt);
  }
  return card;
}

function renderStrategyProposal(result) {
  const diagnosis = document.createElement('p');
  diagnosis.textContent = result.diagnosis;
  if (result.missing_information.length)
    diagnosis.textContent += '\n待补信息：'+result.missing_information.join('；');
  if (result.papers_without_section_examples?.length)
    diagnosis.textContent += '\n缺少当前章节范例：'+result.papers_without_section_examples.join('、');
  $('strategy-options').replaceChildren(diagnosis, ...result.options.map(strategyPlanCard));
}

$('strategy-recommend').onclick = () => strategyTask(async () => {
  if (!strategySelected.size || !$('strategy-section').value) return;
  const request = strategyRequest();
  if (!await persist()) throw new Error('请先解决 Project 保存问题');
  const selection = await saveStrategySelection();
  clearStrategyProposal();
  await analyzeStrategyPapers(selection.paper_ids);
  strategyStatus('GPT 正在根据所选论文生成写作方案…');
  strategyProposal = await libraryAPI('/recommend',{
    ...request, section:$('strategy-section').value, goal:selection.goal, paper_ids:selection.paper_ids,
  });
  renderStrategyProposal(strategyProposal);
  strategyStatus('请选择适合当前章节的方案。');
});

function adoptStrategy(index) {
  return strategyTask(async () => {
    if (!strategyProposal) return;
    if (strategyDirty() && !confirm('放弃未保存的章节规则修改？')) return;
    const result = await libraryAPI('/adopt-strategy',{
      ...strategyRequest(), proposal_id:strategyProposal.id, index,
    });
    const request = '请按照已选定的“'+result.option.title+'”章节写作计划修改当前稿。'+result.goal+' 保留当前论文事实。';
    const prompt = $('prompt');
    const previousInput = prompt.value;
    prompt.value = [previousInput.trim(),request].filter(Boolean).join('\n');
    active().input = prompt.value;
    if (!await persist()) {
      prompt.value = active().input = previousInput;
      throw new Error('计划已保存。请求未能保存，请重试。');
    }
    strategyDialog.close();
    strategyMemory = null;
    localStatus('章节计划已保存。请检查输入后发送。');
  });
}

function strategyDirty() {
  return strategyMemory && $('strategy-memory-text').value !== strategyMemory.text;
}
function closeStrategy() {
  if (strategyBusy || strategyDirty() && !confirm('放弃未保存的章节规则修改？')) return false;
  strategyDialog.close();
  strategyMemory = null;
  return true;
}
$('strategy-close').onclick = closeStrategy;
strategyDialog.addEventListener('cancel',event => { event.preventDefault(); closeStrategy(); });
$('strategy-library').onclick = () => { if (closeStrategy()) return originalLibraryOpen(); };

function showStrategyMemory(memory) {
  strategyMemory = memory;
  $('strategy-memory-editor').hidden = false;
  $('strategy-memory-path').textContent = memory.path;
  $('strategy-memory-text').value = memory.text;
}
function loadStrategyMemory(build) {
  if (strategyDirty() && !confirm('放弃未保存的章节规则修改？')) return;
  return strategyTask(async () => {
    const rawTarget = $('strategy-author').value;
    const isCollection = rawTarget.startsWith('collection:');
    const collectionId = isCollection ? rawTarget.slice('collection:'.length) : '';
    const section = $('strategy-section').value;
    if (build && isCollection) {
      const colPapers = (strategyCatalog.items || []).filter(p => p.collection === collectionId);
      if (!colPapers.length) {
        strategyStatus('当前文献库暂无论文，请先上传参考 PDF。');
        return;
      }
      const unanalyzed = colPapers.filter(p => p.done < p.batches).map(p => p.id);
      if (unanalyzed.length) await analyzeStrategyPapers(unanalyzed);
    }
    const input = isCollection ? { collection: collectionId, section } : { author: rawTarget, section };
    if (build) strategyStatus(isCollection ? 'GPT 正在归纳所选文献库与章节的规则…' : 'GPT 正在归纳所选作者与章节的规则…');
    const result = build ? await libraryAPI('/build-memory', input)
      : await libraryAPI('/memory?' + new URLSearchParams(input));
    showStrategyMemory(result);
    strategyStatus(build ? '章节规则已更新，旧版已保留。'
      : result.exists ? '已读取章节规则。'
        : isCollection ? '该文献库在本章节暂无规则。' : '该作者在本章节暂无规则。');
  });
}
$('strategy-memory-read').onclick = () => loadStrategyMemory(false);
$('strategy-memory-build').onclick = () => loadStrategyMemory(true);
$('strategy-memory-save').onclick = () => strategyTask(async () => {
  if (!strategyMemory) return;
  const { author, collection, section, sha256 } = strategyMemory;
  const payload = collection
    ? { collection, section, sha256, text: $('strategy-memory-text').value }
    : { author, section, sha256, text: $('strategy-memory-text').value };
  showStrategyMemory(await libraryAPI('/save-memory', payload));
  strategyStatus('章节规则已保存，旧版已保留。');
});
window.addEventListener('beforeunload',event => {
  if (strategyDirty()) {
    event.preventDefault();
    event.returnValue = '';
  }
});

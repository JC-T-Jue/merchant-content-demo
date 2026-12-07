import { activityLabels, contentTypes, draftFields, factFields, formSections, readFacts } from './task.js';

const offline = typeof globalThis.merchantOfflineRequest === 'function';
const request = offline ? globalThis.merchantOfflineRequest : (path, options) => fetch(path, options);

const example = {
  shop: '鲜烤轻食店',
  category: '餐饮 / 轻食',
  type: 'promotion',
  audience: '附近写字楼白领',
  products: '低脂鸭胸肉便当、牛油果沙拉',
  sellingPoints: '低脂鸭胸肉便当和牛油果沙拉可按午餐喜好选择',
  activityState: 'confirmed',
  activity: '新品轻食套餐推广',
  offer: '新品套餐第二份半价',
  scope: '指定新品轻食套餐',
  period: '工作日 11:00–14:00',
};

const get = (id) => document.getElementById(id);
const steps = [...document.querySelectorAll('[data-step]')];
const intakePages = [...document.querySelectorAll('[data-intake-page]')];
const intakeSteps = [...document.querySelectorAll('.intake-steps li')];
const drafts = new Map();
let workspace;
let selectedId;
let activeStep = 0;
let intakePage = 0;
let busy = false;
let toastTimer;
let settingModel = false;
let modelProviders = [];
const modelControls = ['model-connect', 'model-sample', 'model-provider', 'model-key', 'model-id', 'model-close'];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, className, action) {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', () => { if (!busy) action(); });
  return node;
}

function notice(text) {
  get('error').textContent = text;
  get('error').hidden = !text;
}

function flash(text) {
  clearTimeout(toastTimer);
  get('toast').hidden = false;
  get('toast').textContent = text;
  toastTimer = setTimeout(() => { get('toast').hidden = true; }, 2800);
}

function setForm(facts) {
  for (const key of Object.keys(factFields)) {
    if (key !== 'type') get(key).value = key === 'activityState' ? facts[key] || (facts.offer ? 'confirmed' : 'none') : facts[key] || '';
  }
  for (const option of get('type-options').querySelectorAll('input')) option.checked = option.value === facts.type;
  markFields({});
  renderIntake();
  renderRailShop();
}

function formFacts() {
  const facts = Object.fromEntries(Object.keys(factFields).map((key) => [key,
    key === 'type' ? get('type-options').querySelector('input:checked')?.value ?? '' : get(key).value,
  ]));
  if (facts.type === 'promotion') facts.activityState = 'confirmed';
  return facts;
}

function renderIntake() {
  intakePages.forEach((page, index) => { page.hidden = index !== intakePage; });
  intakeSteps.forEach((step, index) => {
    if (index === intakePage) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  get('intake-title').textContent = intakeSteps[intakePage].textContent;
  get('intake-back').hidden = intakePage === 0;
  get('generate').textContent = intakePage === 2 ? '生成两份候选稿 →' : '下一步 →';
  const { type, activityState } = formFacts();
  const selection = Object.hasOwn(contentTypes, type) ? contentTypes[type] : undefined;
  get('other-field').hidden = type !== 'other';
  get('activity-state-field').hidden = type === 'promotion';
  get('activity-fields').hidden = activityState !== 'confirmed';
  get('length').placeholder = selection?.length ?? '按内容类型给出默认长度';
  get('brief-title').textContent = selection?.label ?? '本次交付';
  get('brief-description').textContent = selection?.format ?? '选定类型后，创作台会生成两份同类型候选稿。';
}

function renderRailShop() {
  const shop = activeStep === 0 ? get('shop').value.trim() : workspace?.task?.facts.shop;
  get('rail-shop').textContent = shop || '未填写门店';
}

function markFields(fields) {
  for (const key of Object.keys(factFields)) {
    const message = get(`${key}-error`);
    message.textContent = fields[key] || '';
    message.hidden = !fields[key];
    get(key).setAttribute('aria-invalid', String(Boolean(fields[key])));
  }
}

function showFieldErrors(fields) {
  const first = Object.keys(fields)[0];
  intakePage = formSections.findIndex((group) => group.includes(first));
  renderIntake();
  markFields(fields);
  (first === 'type' ? get('type').querySelector('input') : get(first))?.focus();
}

function selectedVersion() {
  return workspace?.task?.versions.find((version) => version.id === selectedId);
}

function copyInEditor() {
  return Object.fromEntries(Object.keys(draftFields(workspace.task.facts)).map((key) => [key, get(key).value]));
}

function dirty() {
  const version = selectedVersion();
  const draft = drafts.get(selectedId);
  return Boolean(version && draft && Object.keys(draft).some((key) => draft[key] !== version[key]));
}

function refreshNavigation() {
  steps.forEach((step, index) => {
    step.disabled = busy || (index > 0 && !workspace?.task);
    if (index === activeStep) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  get('generate').disabled = busy || !workspace;
  get('intake-back').disabled = busy;
  get('example').disabled = busy;
  get('open-examples').disabled = busy;
  get('open-model').disabled = busy || !workspace;
  get('rewrite-submit').disabled = busy;
  get('review').disabled = busy;
  document.querySelectorAll('input, textarea').forEach((input) => { input.readOnly = busy; });
  get('activityState').disabled = busy;
  get('type').disabled = busy;
}

function showStep(index, focus = true) {
  if (index > 0 && !workspace?.task) return;
  activeStep = index;
  notice('');
  steps.forEach((_, position) => { get(`screen-${position}`).hidden = index !== position; });
  renderRailShop();
  if (index === 1) renderEditor();
  if (index === 2) renderReview();
  refreshNavigation();
  if (focus) {
    get(`screen-${index}`).querySelector('h1').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
}

function readWorkspace(data) {
  if (workspace?.task?.id !== data.task?.id) drafts.clear();
  workspace = data;
  if (data.providers) {
    modelProviders = data.providers;
    get('model-provider').replaceChildren(...modelProviders.map((provider) => new Option(provider.label, provider.id)));
  }
  renderModelStatus();
  renderRailShop();
  if (data.selectedId) {
    drafts.delete(selectedId);
    selectedId = data.selectedId;
  } else if (data.task) {
    selectedId = data.task.finalId ?? data.task.versions.at(-1).id;
  }
}

function renderModelStatus() {
  const connected = workspace.mode === 'model';
  get('mode').textContent = connected ? '模型生成' : '样稿演示';
  const provider = modelProviders.find((option) => option.id === workspace.modelProvider);
  get('model-current').textContent = connected ? `${provider?.label ?? '当前模型'} · ${workspace.modelName}` : '当前使用样稿演示';
}

function modelNotice(message) {
  const error = get('model-error');
  error.textContent = message;
  error.hidden = !message;
}

async function changeModel(data, control, waitingLabel) {
  if (settingModel) return;
  settingModel = true;
  const idle = control.textContent;
  control.textContent = waitingLabel;
  for (const id of modelControls) get(id).disabled = true;
  modelNotice('');
  try {
    const response = await request('/api/model', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) {
      modelNotice(result.error);
      return;
    }
    Object.assign(workspace, result);
    renderModelStatus();
    get('model-dialog').close();
    flash(result.mode === 'model' ? '模型连接成功' : '已切换到样稿模式');
  } catch {
    modelNotice('无法连接本地服务，请确认终端中的服务仍在运行。');
  } finally {
    settingModel = false;
    control.textContent = idle;
    for (const id of modelControls) get(id).disabled = false;
  }
}

function updateModelFields(model) {
  const provider = modelProviders.find((option) => option.id === get('model-provider').value);
  get('model-id').value = model ?? provider?.suggestedModel ?? '';
  get('model-key').value = '';
  get('model-key').placeholder = provider ? `粘贴 ${provider.label} API Key` : '粘贴你的 API Key';
  modelNotice('');
}

get('open-model').addEventListener('click', () => {
  get('model-provider').value = workspace.modelProvider ?? 'deepseek';
  updateModelFields(workspace.modelName);
  get('model-dialog').showModal();
});
get('model-provider').addEventListener('change', () => updateModelFields());
get('model-dialog').addEventListener('cancel', (event) => { if (settingModel) event.preventDefault(); });
get('model-dialog').addEventListener('close', () => { get('model-key').value = ''; });
get('model-form').addEventListener('submit', (event) => {
  event.preventDefault();
  changeModel({ mode: 'model', provider: get('model-provider').value, key: get('model-key').value, model: get('model-id').value },
    get('model-connect'), '正在测试…');
});
get('model-sample').addEventListener('click', () => changeModel({ mode: 'sample' }, get('model-sample'), '正在切换…'));

function renderFacts(target, facts = workspace.task.facts, keys = facts.type
  ? ['type', 'products', 'sellingPoints', 'audience', 'activityState', 'activity', 'offer', 'scope', 'period', 'style', 'length', 'other']
  : ['offer', 'scope', 'period', 'audience']) {
  const labels = { ...facts, type: contentTypes[facts.type]?.label, activityState: activityLabels[facts.activityState] };
  target.replaceChildren(...keys.filter((key) => labels[key]).flatMap((key) => [
    element('dt', factFields[key][0]), element('dd', labels[key]),
  ]));
}

function renderEditor() {
  const { task } = workspace;
  const selected = selectedVersion();
  const draft = drafts.get(selectedId) ?? selected;
  const fields = draftFields(task.facts);
  get('editor-fields').replaceChildren(...Object.entries(fields).flatMap(([key, caption]) => {
    const label = element('label', caption);
    label.htmlFor = key;
    const input = element('textarea');
    input.id = key;
    input.maxLength = 1200;
    input.rows = task.facts.type === 'headline' ? 3 : 6;
    input.spellcheck = false;
    input.value = draft[key];
    input.addEventListener('input', () => {
      drafts.set(selectedId, copyInEditor());
      get('editor-status').textContent = dirty() ? '有未提交的编辑' : `版本 ${task.versions.indexOf(selectedVersion()) + 1}`;
    });
    return [label, input];
  }));
  get('edit-description').textContent = `${contentTypes[task.facts.type]?.label ?? '口播稿和发布文案'} · 可直接编辑，也可用指令改写。`;
  get('editor-title').textContent = selected.label;
  get('editor-status').textContent = dirty() ? '有未提交的编辑' : `版本 ${task.versions.indexOf(selected) + 1}`;

  function choose(id) {
    selectedId = id;
    renderEditor();
    [...get('history').children].find((item) => item.getAttribute('aria-current') === 'true')?.focus();
  }

  get('candidates').replaceChildren(...task.candidateIds.map((id) => {
    const version = task.versions.find((item) => item.id === id);
    const node = button(undefined, 'candidate', () => choose(id));
    node.setAttribute('aria-pressed', String(id === selectedId));
    node.append(element('strong', version.label), element('small', (version.text ?? version.caption).split('\n')[0]));
    return node;
  }));

  get('history').replaceChildren(...task.versions.map((version, index) => {
    const node = button(undefined, 'version', () => choose(version.id));
    if (version.id === selectedId) node.setAttribute('aria-current', 'true');
    node.append(element('strong', version.label), element('span', `V${index + 1}`, 'revision-number'));
    if (version.instruction) node.append(element('small', version.instruction));
    if (task.finalId === version.id) node.append(element('small', '已通过预检'));
    return node;
  }).reverse());
  renderFacts(get('facts'));
}

async function post(path, data, control, waitingLabel, next) {
  if (busy) return;
  busy = true;
  const idle = control.innerHTML;
  control.textContent = waitingLabel;
  control.disabled = true;
  get('workspace').setAttribute('aria-busy', 'true');
  refreshNavigation();
  notice('');
  try {
    const response = await request(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, revision: workspace.revision }),
    });
    const result = await response.json();
    if (!response.ok) {
      if (result.fields) {
        showFieldErrors(result.fields);
      }
      notice(result.error);
      return;
    }
    readWorkspace(result);
    next();
  } catch {
    notice('连接不到本地服务，请确认终端中的服务仍在运行。');
  } finally {
    control.innerHTML = idle;
    control.disabled = false;
    busy = false;
    get('workspace').removeAttribute('aria-busy');
    refreshNavigation();
  }
}

function copyPreview(copy, facts) {
  const preview = element('article', undefined, 'panel preview');
  for (const [key, label] of Object.entries(draftFields(facts))) {
    const section = element('section');
    section.append(element('h2', label), element('pre', copy[key]));
    preview.append(section);
  }
  return preview;
}

function metricsCard(sample) {
  const metrics = element('section', undefined, 'panel metrics');
  metrics.append(element('h2', '模拟发布结果'), element('p', '示例数据，用于演示定稿与作品效果的关联。'));
  const list = element('dl');
  for (const [label, value] of [['示例曝光', sample.views], ['示例入口点击', sample.clicks], ['示例转化', sample.orders]]) {
    const pair = element('div');
    pair.append(element('dt', label), element('dd', value.toLocaleString('zh-CN')));
    list.append(pair);
  }
  metrics.append(list);
  return metrics;
}

function reviewIssues(issues, facts) {
  const list = element('ul', undefined, 'issues');
  for (const issue of issues) {
    const item = element('li');
    const evidence = issue.evidence ? `「${issue.evidence}」${issue.reason.replace(/^这段表述/u, '')}` : issue.reason;
    item.append(element('strong', draftFields(facts)[issue.field]), document.createTextNode(` · ${evidence}`), element('small', issue.fix));
    list.append(item);
  }
  return list;
}

function renderReview() {
  renderFacts(get('review-facts'));
  const { task } = workspace;
  const selected = selectedVersion();
  const issues = dirty() ? undefined : task.reviews[selected.id];
  const approved = issues?.length === 0 && task.finalId === selected.id;
  const outcome = element('section', undefined, `panel review-card ${approved ? 'pass' : issues?.length ? 'fix' : ''}`);
  const actions = element('div', undefined, 'review-actions');
  actions.append(button('← 返回编辑', 'button quiet', () => showStep(1)));
  const sections = [outcome];

  if (approved) {
    outcome.append(element('h2', '预检通过，可使用当前定稿'), element('p', '确认无误后，复制定稿到你打算使用的渠道。'));
    actions.append(button('复制定稿', 'button outline', async () => {
      try {
        const fields = draftFields(task.facts);
        const text = task.facts.type ? selected.text : Object.entries(fields).map(([key, label]) => `${label}\n${selected[key]}`).join('\n\n');
        await navigator.clipboard.writeText(text);
        flash('已复制定稿');
      } catch {
        flash('复制失败，可选中下方正文手动复制。');
      }
    }));
    const sample = task.posts[selected.id];
    if (!sample) {
      const publish = button('模拟发布', 'button primary', () => {
        post('publish', { selectedId }, publish, '正在记录…', renderReview);
      });
      actions.append(publish);
    }
    if (sample) sections.push(metricsCard(sample));
    sections.push(copyPreview(selected, task.facts));
  } else if (issues?.length) {
    outcome.append(element('h2', '需要修改后再提交'), reviewIssues(issues, task.facts));
  } else {
    outcome.append(element('h2', '待提交预检'), element('p', '请回到文案创作，确认要使用的稿件版本。'));
  }
  outcome.append(actions);
  get('review-results').replaceChildren(...sections);
}

const exampleStages = {
  published: '已模拟发布', approved: '预检通过', returned: '预检退回', candidate: '候选稿待选',
};
let exampleTasks;

function showExample(task) {
  for (const node of get('examples-list').children) {
    node.setAttribute('aria-pressed', String(node.dataset.exampleId === task.id));
  }
  const heading = element('div', undefined, 'example-heading');
  heading.append(element('h3', task.title), element('span', exampleStages[task.status], `example-stage ${task.status}`));
  const facts = element('section', undefined, 'panel facts');
  const details = element('dl');
  renderFacts(details, task.facts, ['shop', 'products', 'audience', 'offer', 'scope', 'period']);
  facts.append(details);

  const label = element('label', '版本记录', 'example-version');
  const select = element('select');
  const versionDetails = element('div', undefined, 'example-detail');
  select.append(...task.versions.map((version, index) => {
    const option = element('option', `V${index + 1} · ${version.label}`);
    option.value = index;
    return option;
  }));
  select.value = task.versions.length - 1;
  function showVersion() {
    const version = task.versions[select.value];
    const sections = [];
    if (version.issues?.length) {
      const result = element('section', undefined, 'panel review-card fix');
      result.append(element('h2', '预检退回原因'), reviewIssues(version.issues));
      sections.push(result);
    } else if (version.metrics) {
      sections.push(metricsCard(version.metrics));
    } else if (version.issues) {
      const result = element('section', undefined, 'panel review-card pass');
      result.append(element('h2', '该版本预检通过'));
      sections.push(result);
    }
    sections.push(copyPreview(version));
    versionDetails.replaceChildren(...sections);
  }
  select.addEventListener('change', showVersion);
  label.append(select);
  get('example-detail').replaceChildren(heading, facts, label, versionDetails);
  showVersion();
}

get('open-examples').addEventListener('click', async () => {
  const dialog = get('examples-dialog');
  const status = get('examples-status');
  dialog.showModal();
  if (exampleTasks) return;
  status.hidden = false;
  status.textContent = '正在读取示例任务…';
  try {
    const response = await request('/api/examples');
    if (!response.ok) throw new Error();
    const { examples } = await response.json();
    if (!examples.length) {
      status.textContent = '暂无示例任务。';
      return;
    }
    exampleTasks = examples;
    get('examples-list').replaceChildren(...examples.map((task) => {
      const node = button(undefined, 'example-option', () => showExample(task));
      node.dataset.exampleId = task.id;
      node.append(element('strong', task.facts.shop), element('small', exampleStages[task.status]));
      return node;
    }));
    showExample(examples[0]);
    get('examples-grid').hidden = false;
    status.hidden = true;
  } catch {
    status.textContent = '读取示例失败，请关闭后重试。';
  }
});

steps.forEach((step, index) => step.addEventListener('click', () => showStep(index)));
get('edit-back').addEventListener('click', () => { if (!busy) showStep(0); });
get('example').addEventListener('click', () => {
  if (busy) return;
  const type = formFacts().type || example.type;
  setForm({ ...example, type, activityState: type === 'promotion' ? 'confirmed' : 'none', other: '门店介绍短文，一小段' });
  notice('');
  get('intake-title').focus();
});
get('intake-back').addEventListener('click', () => {
  if (busy || intakePage === 0) return;
  intakePage--;
  notice('');
  markFields({});
  renderIntake();
  get('intake-title').focus();
});
get('intake').addEventListener('input', (event) => {
  const input = event.target;
  if (input.id === 'shop') renderRailShop();
  const key = input.name;
  const message = get(`${key}-error`);
  if (message) {
    message.hidden = true;
    get(key).setAttribute('aria-invalid', 'false');
    if (!get('intake').querySelector('[aria-invalid="true"]')) notice('');
  }
});
get('intake').addEventListener('change', (event) => {
  if (event.target.name === 'type' || event.target.name === 'activityState') {
    markFields({});
    renderIntake();
    notice('');
  }
});
get('intake').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!workspace || busy) return;
  const { facts, fields } = readFacts(formFacts());
  const errors = Object.fromEntries(formSections.slice(0, intakePage + 1).flatMap((keys) => keys.filter((key) => fields[key]).map((key) => [key, fields[key]])));
  if (Object.keys(errors).length) {
    showFieldErrors(errors);
    return;
  }
  if (intakePage < 2) {
    intakePage++;
    notice('');
    markFields({});
    renderIntake();
    get('intake-title').focus();
    return;
  }
  post('generate', { facts }, get('generate'), '正在生成…', () => {
    setForm(workspace.task.facts);
    get('instruction').value = '';
    showStep(1);
  });
});
document.querySelectorAll('[data-instruction]').forEach((node) => {
  node.addEventListener('click', () => {
    if (busy) return;
    get('instruction').value = node.dataset.instruction;
    get('instruction').focus();
  });
});
get('rewrite').addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  post('rewrite', { selectedId, copy: copyInEditor(), instruction: get('instruction').value }, get('rewrite-submit'), '正在改写…', () => {
    get('instruction').value = '';
    renderEditor();
    flash('已保存改写版本');
  });
});
get('review').addEventListener('click', () => {
  post('review', { selectedId, copy: copyInEditor() }, get('review'), '正在预检…', () => showStep(2));
});

get('type-options').replaceChildren(...Object.entries(contentTypes).map(([id, type]) => {
  const label = element('label', undefined, 'type-option');
  const radio = element('input');
  radio.type = 'radio';
  radio.name = 'type';
  radio.value = id;
  label.append(radio, element('span', type.label));
  return label;
}));
if (offline) {
  get('open-model').hidden = true;
  get('offline-mode').hidden = false;
}
setForm({});
try {
  const response = await request('/api/workspace');
  if (!response.ok) throw new Error();
  readWorkspace(await response.json());
  if (workspace.task) {
    setForm(workspace.task.facts);
    showStep(workspace.task.finalId ? 2 : 1, false);
  } else refreshNavigation();
} catch {
  get('mode').textContent = '服务未连接';
  notice(offline ? '无法读取离线演示，请刷新页面。' : '无法连接本地服务，请启动服务后刷新页面。');
}

import { contentTypes, draftFields, readFacts } from './public/task.js';
import { checkCopy, generateCopies, readCopy, rewriteCopy, supportsSampleRewrite } from './content.js';

export const actions = new Set(['/api/generate', '/api/rewrite', '/api/review', '/api/publish']);

export class RequestError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function staleWorkspace() {
  return new RequestError(409, '当前任务已在其他窗口更新。请刷新页面后继续。');
}

function version(content, label, kind, sourceId = null, instruction = null) {
  return { id: crypto.randomUUID(), label, kind, sourceId, instruction, ...content, createdAt: new Date().toISOString() };
}

function addManualVersion(task, source, copy) {
  if (Object.keys(copy).every((key) => source[key] === copy[key])) return source;
  const manual = version(copy, '手动编辑', 'manual', source.id);
  task.versions.push(manual);
  return manual;
}

function assertCandidate(copy, facts) {
  const issues = checkCopy(copy, facts);
  if (issues.length) throw new RequestError(422, `候选稿未通过交付检查。${issues[0].reason}。请重试或调整活动信息。`);
}

export async function nextWorkspace(path, body, { revision, task: currentTask }, config) {
  if (body.revision !== revision) throw staleWorkspace();
  let task = currentTask;

  if (path === '/api/generate') {
    const { facts, fields } = readFacts(body.facts);
    if (Object.keys(fields).length) throw new RequestError(422, '有任务信息需要补充。', fields);
    const copies = await generateCopies(facts, config);
    copies.forEach((copy) => assertCandidate(copy, facts));
    const changed = !task || JSON.stringify(task.facts) !== JSON.stringify(facts);
    if (changed) task = { id: crypto.randomUUID(), facts, versions: [], candidateIds: [], finalId: null, reviews: {}, posts: {} };
    const labels = contentTypes[facts.type].angles;
    const candidates = copies.map((copy, index) => version(copy, labels[index], 'candidate'));
    task.versions.push(...candidates);
    task.candidateIds = candidates.map((candidate) => candidate.id);
    task.finalId = null;
    return { task, selectedId: candidates[0].id };
  }

  if (!task) throw new RequestError(404, '请先填写活动信息并生成候选稿。');
  const selected = task.versions.find((item) => item.id === body.selectedId);
  if (!selected) throw new RequestError(404, '找不到这个版本。');

  if (path === '/api/publish') {
    if (task.finalId !== selected.id || task.reviews[selected.id]?.length !== 0) {
      throw new RequestError(409, '请先对这个版本完成预检。');
    }
    task.posts[selected.id] ??= { views: 1240, clicks: 86, orders: 12, publishedAt: new Date().toISOString() };
    return { task, selectedId: selected.id };
  }

  const copy = readCopy(body.copy, task.facts);
  if (Object.values(copy).some((value) => value.length > 1200)) throw new RequestError(422, '每份稿件最多 1200 字。');

  if (path === '/api/rewrite') {
    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction || instruction.length > 200) throw new RequestError(422, '请输入 1–200 字的改写要求。');
    if (!config && !supportsSampleRewrite(instruction)) {
      throw new RequestError(422, '样稿模式支持缩短、改口语和突出卖点。可以先试下方快捷指令。');
    }
    if (Object.keys(draftFields(task.facts)).some((key) => !copy[key])) throw new RequestError(422, '请填写稿件正文后再改写。');
    const rewritten = await rewriteCopy(task.facts, copy, instruction, config);
    assertCandidate(rewritten, task.facts);
    const base = addManualVersion(task, selected, copy);
    const next = version(rewritten, '指令改写', 'rewrite', base.id, instruction);
    task.versions.push(next);
    return { task, selectedId: next.id };
  }

  const submitted = addManualVersion(task, selected, copy);
  const issues = checkCopy(copy, task.facts);
  task.reviews[submitted.id] = issues;
  task.finalId = issues.length ? null : submitted.id;
  return { task, selectedId: submitted.id };
}

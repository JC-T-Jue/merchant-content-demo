import { exampleTasks } from './example-tasks.js';
import { actions, nextWorkspace, RequestError, staleWorkspace } from './workflow.js';

const storageKey = 'merchant-content-demo-offline/v1';
const modelState = { mode: 'sample', modelName: null, modelProvider: null };
let current = { revision: 0, task: null };
let useStorage = true;

function workspace() {
  if (useStorage) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Number.isSafeInteger(saved?.revision) && (saved.task === null || Array.isArray(saved.task?.versions))) {
          current = saved;
        }
      }
    } catch {
      useStorage = false;
    }
  }
  return structuredClone(current);
}

function save(workspaceState) {
  current = workspaceState;
  if (useStorage) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(current));
    } catch {
      useStorage = false;
    }
  }
}

export async function offlineRequest(path, { method = 'GET', body } = {}) {
  try {
    if (method === 'GET' && path === '/api/workspace') return Response.json({ ...workspace(), ...modelState });
    if (method === 'GET' && path === '/api/examples') return Response.json({ examples: exampleTasks() });
    if (method === 'POST' && actions.has(path)) {
      const initial = workspace();
      const { task, selectedId } = await nextWorkspace(path, JSON.parse(body), initial);
      if (workspace().revision !== initial.revision) throw staleWorkspace();
      const result = { revision: initial.revision + 1, task };
      save(result);
      return Response.json({ ...result, selectedId, ...modelState });
    }
    return Response.json({ error: '该操作在离线演示中不可用。' }, { status: 404 });
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message, fields: error.fields }, { status: error.status });
    console.error(error);
    return Response.json({ error: '离线操作失败，请重试。' }, { status: 500 });
  }
}

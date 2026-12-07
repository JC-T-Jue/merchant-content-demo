import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { seedExampleTasks } from './example-tasks.js';
import { testModelConnection, modelProviders, ModelError, ModelQuestion } from './content.js';
import { actions, nextWorkspace, RequestError, staleWorkspace } from './workflow.js';

const directory = new URL('./data/', import.meta.url);
const databasePath = process.env.DEMO_DATABASE || fileURLToPath(new URL('workspace.sqlite', directory));
if (!process.env.DEMO_DATABASE) await mkdir(directory, { recursive: true });
const database = new DatabaseSync(databasePath);
database.exec(`
  CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, state TEXT NOT NULL);
  INSERT OR IGNORE INTO workspace (id, revision, state) VALUES (1, 0, 'null');
`);
seedExampleTasks(database);
const readWorkspace = database.prepare('SELECT revision, state FROM workspace WHERE id = 1');
const updateWorkspace = database.prepare('UPDATE workspace SET revision = revision + 1, state = ? WHERE id = 1 AND revision = ?');
const readExamples = database.prepare('SELECT state FROM example_tasks ORDER BY sort_order');

const keyFromEnv = process.env.OPENAI_API_KEY?.trim();
const modelFromEnv = process.env.OPENAI_MODEL?.trim();
const defaultModel = keyFromEnv && modelFromEnv ? { provider: 'openai', key: keyFromEnv, model: modelFromEnv } : null;
const providerOptions = Array.from(modelProviders, ([id, { label, suggestedModel }]) => ({ id, label, suggestedModel }));
const browserModels = new Map();
const modelSessionSeconds = 8 * 60 * 60;

function modelSession(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)merchant_demo_model=([a-z0-9-]+)/u)?.[1];
}

function modelFor(request) {
  const session = modelSession(request);
  return session === 'sample' ? null : browserModels.get(session) ?? defaultModel;
}

function modelState(config) {
  return { mode: config ? 'model' : 'sample', modelName: config?.model ?? null, modelProvider: config?.provider ?? null };
}

function workspace(config) {
  const row = readWorkspace.get();
  return { revision: row.revision, task: JSON.parse(row.state), ...modelState(config) };
}

function save(task, revision, config) {
  if (!updateWorkspace.run(JSON.stringify(task), revision).changes) throw staleWorkspace();
  return { revision: revision + 1, task, ...modelState(config) };
}

const staticFiles = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/task.js', ['task.js', 'text/javascript']],
]);

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function requestBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32_768) throw new RequestError(413, '请求内容太长。');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
    return body;
  } catch {
    throw new RequestError(400, '无法识别提交内容。');
  }
}

async function changeModel(request, response, body) {
  const origin = request.headers.origin;
  const host = request.headers.host ?? '';
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/iu.test(host) || (origin && origin !== `http://${host}`)) {
    throw new RequestError(403, '请从门店创作台页面修改模型设置。');
  }
  let config = null;
  let nextSession = 'sample';
  if (body.mode === 'model') {
    const provider = body.provider ?? 'openai';
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    if (!modelProviders.has(provider)) throw new RequestError(422, '请选择支持的模型服务商。');
    if (!/^[!-~]{8,512}$/u.test(key)) throw new RequestError(422, '请输入所选服务商的 API Key。');
    if (!/^[a-zA-Z0-9_.:-]{1,150}$/u.test(model)) throw new RequestError(422, '请输入有效的模型 ID。');
    config = { provider, key, model };
    await testModelConnection(config);
    nextSession = randomUUID();
    browserModels.set(nextSession, config);
    setTimeout(() => browserModels.delete(nextSession), modelSessionSeconds * 1000).unref();
  } else if (body.mode !== 'sample') {
    throw new RequestError(422, '请选择模型生成或样稿演示。');
  }
  browserModels.delete(modelSession(request));
  response.setHeader('Set-Cookie', `merchant_demo_model=${nextSession}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${modelSessionSeconds}`);
  return modelState(config);
}

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (request.method === 'GET' && path === '/api/workspace') {
      return json(response, 200, { ...workspace(modelFor(request)), providers: providerOptions });
    }
    if (request.method === 'GET' && path === '/api/examples') {
      return json(response, 200, { examples: readExamples.all().map(({ state }) => JSON.parse(state)) });
    }
    if (request.method === 'POST' && (path === '/api/model' || actions.has(path))) {
      if (!request.headers['content-type']?.startsWith('application/json')) return json(response, 415, { error: '请提交 JSON 内容。' });
      const body = await requestBody(request);
      if (path === '/api/model') return json(response, 200, await changeModel(request, response, body));
      const config = modelFor(request);
      const initial = workspace(config);
      const { task, selectedId } = await nextWorkspace(path, body, initial, config);
      return json(response, 200, { ...save(task, initial.revision, config), selectedId });
    }
    const file = staticFiles.get(path);
    if (request.method !== 'GET' || !file) return json(response, 404, { error: '页面不存在。' });
    const data = await readFile(new URL(`./public/${file[0]}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8`, 'Cache-Control': 'no-store' });
    response.end(data);
  } catch (error) {
    if (error instanceof RequestError) return json(response, error.status, { error: error.message, fields: error.fields });
    if (error instanceof ModelQuestion) return json(response, 422, { error: error.message });
    if (error instanceof ModelError) return json(response, 502, { error: error.message });
    console.error(error);
    return json(response, 500, { error: '处理失败，请重试。' });
  }
});

const port = Number(process.env.PORT ?? 3000);
const openOnStart = process.platform === 'win32' && process.argv.includes('--open');

function openBrowser(url) {
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  const browser = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath '${url}'`], {
    env, windowsHide: true, stdio: 'ignore',
  });
  const manual = () => console.log(`请手动打开 ${url}`);
  browser.once('error', manual);
  browser.once('exit', (code) => { if (code !== 0) manual(); });
}

async function openRunningDemo(url) {
  try {
    const response = await fetch(new URL('/api/workspace', url), { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const result = await response.json();
    if (!Number.isInteger(result.revision) || !Array.isArray(result.providers)) return false;
    openBrowser(url);
    return true;
  } catch {
    return false;
  }
}

server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    if (openOnStart && await openRunningDemo(`http://127.0.0.1:${port}/`)) return;
    console.error(`端口 ${port} 已有服务在运行。若已启动门店创作台，请直接打开 http://127.0.0.1:${port}/`);
  } else {
    console.error('门店创作台启动失败。', error);
  }
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/`;
  console.log(`门店创作台 · ${url}`);
  if (openOnStart) openBrowser(url);
});

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

const sources = new Map([
  ['public/task.js', 'merchant-demo/task'],
  ['content.js', 'merchant-demo/content'],
  ['workflow.js', 'merchant-demo/workflow'],
  ['example-tasks.js', 'merchant-demo/examples'],
  ['offline.js', 'merchant-demo/offline'],
  ['public/app.js', 'merchant-demo/app'],
]);
const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');

const modules = await Promise.all(Array.from(sources, async ([file, specifier]) => {
  const source = (await read(file)).replace(/(\bfrom\s*)(["'])(\.[^"']+)\2/gu, (_, prefix, quote, relative) => {
    const target = sources.get(posix.join(posix.dirname(file), relative));
    if (!target) throw new Error(`离线模块缺少依赖：${file} → ${relative}`);
    return `${prefix}${quote}${target}${quote}`;
  });
  return [specifier, `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`];
}));

let [html, css] = await Promise.all([read('public/index.html'), read('public/styles.css')]);
const replace = (pattern, replacement) => {
  if (!pattern.test(html)) throw new Error(`离线构建未找到页面标记：${pattern}`);
  html = html.replace(pattern, () => replacement);
};
replace(/<title>[^<]*<\/title>/u, '<title>门店创作台 · 离线演示</title>');
replace(/<link rel="stylesheet" href="\.\/styles\.css">/u, `<style>\n${css}\n</style>`);
replace(/<main class="file-preview" id="file-preview" hidden>[\s\S]*?<\/main>\s*/u, '');
replace(/<script id="server-file-guard">[\s\S]*?<\/script>/u, '');
replace(/<script type="module" id="server-entry">[\s\S]*?<\/script>/u, `
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'">
  <script type="importmap">${JSON.stringify({ imports: Object.fromEntries(modules) })}</script>
  <script type="module">
    import { offlineRequest } from 'merchant-demo/offline';
    globalThis.merchantOfflineRequest = offlineRequest;
    await import('merchant-demo/app');
  </script>`);

const output = new URL('../门店创作台_离线演示/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html, 'utf8');
console.log('已构建门店创作台离线演示 index.html。');

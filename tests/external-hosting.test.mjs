import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const mod = await import(pathToFileURL(path.join(root, 'index.js')).href);

let captured = '';
const ctx = {
  effect: (fn) => fn(),
  inject: (_d, cb) => cb(ctx),
  get: (n) => ({
    commands: { register: () => () => {} },
    tools: { register: () => () => {} },
    systemPrompt: { section: (s) => { captured = s.text; return () => {}; } },
  })[n],
};
mod.apply(ctx);

// 1. 系统提示词：触发段与规范路径
assert.match(captured, /## 外链托管（3D／大动画／超大 HTML／上传超时／静态托管时触发）/, '系统提示词必须有外链托管触发段');
assert.match(captured, /7-外链托管\.txt/, '系统提示词必须注入外链托管规范路径');
assert.match(captured, /先读 .*7-外链托管\.txt/, '触发后必须先读规范');

// 2. 必须先向用户解释这个功能是什么
assert.match(captured, /先用大白话告诉用户这个功能是什么/, '必须先向用户解释功能是什么');
assert.match(captured, /平台里只放一个很小的 HTML/, '解释必须说清薄平台 HTML + 外部站点结构');
assert.match(captured, /为什么需要用户注册\/上传/, '解释必须说明为什么需要用户注册与上传');

// 3. 引导注册/上传，但不替用户操作账号
assert.match(captured, /默认 Netlify/, '默认托管必须是 Netlify');
assert.match(captured, /给出注册\/登录、拖文件夹上传、拿站点地址的步骤/, '必须给出注册、上传、拿地址的引导');
assert.match(captured, /一个成品文件夹和明确的拖拽位置/, '必须让用户上传一个成品文件夹');
assert.match(captured, /不要让用户逐个上传几十个文件/, '必须禁止让用户逐个上传大量文件');
assert.match(captured, /不替用户注册账号、不索要密码或 API Key/, '不得替用户注册账号或索要凭据');

// 4. 一次上传、先验收再回填、平台未验证不得声称已验证
assert.match(captured, /用户上传后先验证/, '必须先验证站点再回填平台 HTML');
assert.match(captured, /不能把本地或跨域模拟说成“平台已验证”/, '不得把本地验证说成平台验证');
assert.match(captured, /Access-Control-Allow-Origin: \*/, '必须写明跨域头');
assert.match(captured, /平台若拦外链脚本，保留内嵌脚本备选 HTML/, '必须保留内嵌脚本备选');

// 5. 规范文件本身的内容
const docPath = path.join(root, 'docs', '7-外链托管.txt');
assert.ok(fs.existsSync(docPath), '7-外链托管.txt 必须存在');
const doc = fs.readFileSync(docPath, 'utf8');
for (const needle of [
  '## 一、先向用户解释（必须做，用大白话）',
  '## 五、Netlify 注册与上传引导（标准步骤）',
  '## 六、硬要求',
  '## 七、验收清单（每次部署/更新后）',
  '## 八、常见故障（问题 → 原因 → 两条路）',
  'https://app.netlify.com/signup',
  'https://app.netlify.com/drop',
  'Deploys',
  '_headers',
  'Access-Control-Allow-Origin: *',
  'file://',
  'WebP',
  '4.5 秒',
  '平台图床只适合放图片，不是通用文件托管',
  '**上传一次**',
  '平台已验证',
  'CC BY',
  'MIT',
]) {
  assert.ok(doc.includes(needle), `外链托管规范缺少：${needle}`);
}

console.log('external hosting tests passed');

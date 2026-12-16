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

// 1. 系统提示词：触发段、规范路径、不塞进四部分流程、不新增工具
assert.match(captured, /## 3D 资产：检索开源项目 \/ 本地建模（用户需要 3D 模型、3D 道具，或说建模／找开源模型时触发）/, '系统提示词必须有 3D 资产触发段');
assert.match(captured, /8-本地建模与开源检索\.txt/, '系统提示词必须注入本地建模规范路径');
assert.match(captured, /不要塞进 card_build 四部分流程/, '3D 资产流程不应混入四部分流程');
assert.match(captured, /不新增工具/, '1.8.3 不新增工具');

// 2. 先二选一提问；本地分支先读本机配置、Windows 优先
assert.match(captured, /ask_user_question/, '二分选择必须用 ask_user_question');
assert.match(captured, /检索开源项目（找现成的开源 3D 模型\/资产）/, '必须提供检索开源项目选项');
assert.match(captured, /本地建模（在本机生成）/, '必须提供本地建模选项');
assert.match(captured, /已在首轮说明方向的不要重复问/, '已明确方向时不重复提问');
assert.match(captured, /先读本机配置（只读，Windows 优先）/, '本地分支必须先读本机配置且 Windows 优先');
assert.match(captured, /Sculta 不需要 GPU/, '不得把 GPU 当作 Sculta 的门槛');
assert.match(captured, /node\/npm\/npx/, '配置检查必须包含 Node/npm/npx');
assert.match(captured, /PowerShell 执行策略/, 'Windows 必须检查 PowerShell 执行策略');
assert.match(captured, /SHA-256/, '官方 release zip 必须核对校验和');

// 3. 安装前必须征得明确同意；许可与工具边界
assert.match(captured, /征得用户明确同意/, '安装前必须征得用户明确同意');
assert.match(captured, /默认推荐 Sculta/, 'Sculta 应是默认推荐');
assert.match(captured, /Blender 等工具/, '应允许玩家已有/指定的其他工具');
assert.match(captured, /不硬绑 Sculta/, '不得硬性只支持 Sculta');
assert.match(captured, /不要默认执行远程安装脚本/, '不得默认执行远程安装脚本');
assert.match(captured, /不改系统 PATH/, '不得擅自修改系统 PATH');
assert.match(captured, /不打包\/再分发 GPL 的 Sculta/, '不得打包或再分发 Sculta');
assert.match(captured, /不适合人物\/有机雕塑/, '必须说明 Sculta 的人物/有机建模边界');
assert.match(captured, /7-外链托管或图像资源流程/, '建模输出必须衔接外链托管/图像资源流程');

// 4. 规范文件内容
const docPath = path.join(root, 'docs', '8-本地建模与开源检索.txt');
assert.ok(fs.existsSync(docPath), '8-本地建模与开源检索.txt 必须存在');
const doc = fs.readFileSync(docPath, 'utf8');
for (const needle of [
  '## 〇、触发与提问流程',
  '## 一、分支 A：检索开源项目（现成开源 3D 模型/资产）',
  '## 二、分支 B：本地建模（Windows 优先）',
  '### 2.1 先读本机配置（只读）',
  '### 2.2 部署建模工具（先征得明确同意）',
  '### 2.3 建模与验证闭环',
  '## 三、安全、许可与边界',
  'ask_user_question',
  '检索开源项目',
  '本地建模',
  'Windows 优先',
  'npx -y sculta-3d@0.4.7',
  'SHA-256',
  '玩家明确同意',
  'Sculta 不需要 GPU',
  'GPL-3.0-or-later',
  '不适合人物/有机雕塑',
  'CC0',
  'NC',
  'ND',
  '不打包、不再分发',
  '不新增工具',
  'sculta spec',
  'eval --strict --critique',
  'docs/7-外链托管.txt',
  'https://github.com/wrong-nebula/sculta',
]) {
  assert.ok(doc.includes(needle), `本地建模规范缺少：${needle}`);
}

console.log('local modeling tests passed');

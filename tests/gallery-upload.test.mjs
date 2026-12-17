import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runAssetAction } from '../lib/asset-actions.js';
import { planAsset } from '../lib/assets.js';

const root = path.resolve(import.meta.dirname, '..');
const mod = await import(pathToFileURL(path.join(root, 'index.js')).href);

let captured = '';
const registeredTools = new Map();
const ctx = {
  effect: (fn) => fn(),
  inject: (_d, cb) => cb(ctx),
  get: (n) => ({
    commands: { register: () => () => {} },
    tools: { register: (definition) => { registeredTools.set(definition.name, definition); return () => {}; } },
    systemPrompt: { section: (s) => { captured = s.text; return () => {}; } },
  })[n],
};
mod.apply(ctx);

test('系统提示词：创作图库上传触发段与规范路径', () => {
  assert.match(captured, /## 创作图库图像上传（位图需要换成平台长期 URL，或用户要求把本地图片上传风月创作图库时触发）/);
  assert.match(captured, /10-创作图库图像上传\.txt/);
  assert.match(captured, /先读 .*10-创作图库图像上传\.txt/);
  assert.match(captured, /只在用户明确要求助手代办上传时操作浏览器/);
  assert.match(captured, /用户可自行上传，也可明确要求助手协助/);
});

test('系统提示词：入口、编辑确认与上传成功判据', () => {
  assert.match(captured, /我的作品页（实测 `\/zh\/apps`）右上「导入配置」→「创作图库」→「上传图片」→ 原生文件框选本地图片/);
  assert.match(captured, /加载后出现「编辑」确认框：用户没要求时保持默认命名与默认分组，点「确认」；不是「取消」/);
  assert.match(captured, /必须等平台明确出现「上传成功 \(N 张图片\)」类提示，并核对图库容量增加、新图确实出现，才能说上传成功/);
  assert.match(captured, /未成功不得猜 URL，不提前操作也不虚报/);
  assert.match(captured, /不删除、不改名他人图库图片/);
});

test('系统提示词：悬浮按钮必须真实系统鼠标，禁止盲点与误删', () => {
  assert.match(captured, /只在真实鼠标悬浮时出现：左＝复制 URL（重叠方块）、中＝编辑（铅笔）、右＝删除（红色垃圾桶）/);
  assert.match(captured, /`cua\.getCapabilities\(\)` 确认 `systemInput:true`/);
  assert.match(captured, /激活 Chrome 后用 `useSystemInput:true` 移动真实系统指针到刚上传的图片/);
  assert.match(captured, /出现悬浮层后只点最左侧复制，绝不误点右侧删除/);
  assert.match(captured, /`hoverRoute:"window-message"`、`systemPointerMoved:false`.*不会让按钮出现/);
  assert.match(captured, /键盘 Tab、盲点估算坐标都不能替代/);
  assert.match(captured, /`systemInput:false` 或报 `FOREGROUND_REQUIRED` 时先停下并请用户开启系统级鼠标输入或手动完成悬浮点击/);
  assert.match(captured, /不把上传成功说成 URL 已复制/);
});

test('系统提示词：复制 URL、CDN 域名与回填边界', () => {
  assert.match(captured, /「已复制图片URL地址」和剪贴板实际 `http\(s\)` 内容为准/);
  assert.match(captured, /形如 `https:\/\/catai\.wiki\/<标识>\/w=3000`/);
  assert.match(captured, /不要因为不是风月主域而拒绝，也不要按文件名猜或自行拼 URL/);
  assert.match(captured, /`image_asset`（action=set_url）回填对应资源，再 action=embed/);
  assert.match(captured, /上传成功、URL 可访问或刷新核对只说明图片已托管且地址有效，不等于平台内卡片渲染已验收/);
  assert.ok(!captured.includes('必须提醒用户把图上传到平台换长期 URL'), '不能再把图片上传写成只能由用户手动完成');
});

test('规范文件：完整流程、真实鼠标约束与边界', () => {
  const docPath = path.join(root, 'docs', '10-创作图库图像上传.txt');
  assert.ok(fs.existsSync(docPath), '10-创作图库图像上传.txt 必须存在');
  const doc = fs.readFileSync(docPath, 'utf8');
  for (const needle of [
    '# 创作图库图像上传（把本地图片换成平台长期 URL）',
    '## 一、什么时候由助手代办',
    '用户明确要求助手',
    '不要静默上传本地图片',
    '## 二、前置检查',
    '`systemInput` 必须为 `true`',
    '## 三、标准上传流程（从「我的作品」页进入）',
    '/zh/apps',
    '右上角「**导入配置**」',
    '选择「**创作图库**」',
    '「**上传图片**」',
    'Chrome 进程下的独立原生窗口',
    '完整绝对路径',
    '「**编辑**」确认窗口',
    '默认取文件名去扩展名',
    '「添加至」',
    '点击窗口底部蓝色「**确认**」按钮',
    '**确认后等待上传成功，不要提前宣称完成。**',
    '上传成功 (N 张图片)',
    '图库容量计数增加、新图片出现在图库中',
    '## 四、悬浮三按钮：必须用真实系统鼠标',
    '只在鼠标真正悬浮到目标图片上时出现',
    '左侧（深灰圆角方块）',
    '复制图片 URL',
    '中间',
    '右侧（红色方块）',
    '危险操作，绝不误点',
    '`useSystemInput: true`',
    '`hoverRoute: "window-message"`',
    '`systemPointerMoved: false`',
    '键盘 Tab、盲点隐藏按钮坐标、猜位置都不可靠',
    '`FOREGROUND_REQUIRED`',
    '`systemInput` 为 `false`',
    '或请手动把鼠标移到刚上传的图片上点击左侧复制按钮',
    '不要点到相邻旧图的编辑或删除按钮',
    '## 五、复制后验证 URL',
    '「**已复制图片URL地址**」',
    '以剪贴板实际内容为唯一来源',
    '不要根据文件名、图片 id 或平台路径自行拼 URL',
    'https://catai.wiki/<图片标识>/w=3000',
    '不要因为不是 `fengyue.ai` 就拒绝或改写它',
    '本次实测 HTTP 200、`Content-Type: image/png`',
    '## 六、回填到图像资源清单并交付',
    '`action=set_url`',
    '`action=embed`',
    '包括本次的 `catai.wiki` 图片地址',
    '不要用一张图的 URL 填多个资源',
    '确认后再把资源标为 `platform_verified`',
    '## 七、实测排障备忘',
    '`hoverRoute` 是 `window-message`、`systemPointerMoved` 是 `false`',
    '盲点估算的复制位置没反应、剪贴板未变',
  ]) {
    assert.ok(doc.includes(needle), `创作图库上传规范缺少：${needle}`);
  }
  assert.ok(!doc.includes('1797473164841'), '规范不能写死测试图片文件名');
  assert.ok(!doc.includes('c5d495a1-c3c2-4c1c-6499-4ad88527ca00'), '规范不能写死测试图片的实际 URL');
  assert.ok(!doc.includes('75/1050'), '规范不能写死测试账号容量');
});

test('图像资源链：本地上传地址可回填平台来源并嵌入', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-gallery-asset-'));
  try {
    fs.mkdirSync(path.join(out, '.card-build'), { recursive: true });
    fs.writeFileSync(path.join(out, '.card-build', 'assets.json'), JSON.stringify({
      version: 1,
      assets: [{
        id: 'bg-01', type: 'background_image', name: '雨夜咖啡馆', mime: 'image/png',
        localFile: 'assets/bg-01.png', remoteUrl: 'https://temporary.provider.example/x.png',
        remoteUrlSource: 'provider-temporary',
      }],
    }, null, 2));
    const url = 'https://catai.wiki/00000000-0000-0000-0000-000000000000/w=3000';
    const set = await runAssetAction({ action: 'set_url', asset_id: 'bg-01', url }, out);
    assert.equal(set.action, 'set_url');
    assert.equal(set.asset.remoteUrl, url);
    assert.equal(set.asset.remoteUrlSource, 'platform');
    assert.match(set.note, /平台内实际显示仍需用户在平台实际查看确认/);
    const emb = await runAssetAction({ action: 'embed', asset_id: 'bg-01', class_name: 'hero-bg', alt: '雨夜咖啡馆' }, out);
    assert.equal(emb.warning, '', '已回填平台地址后不应再报临时 URL');
    assert.ok(emb.html.includes(url), '嵌入片段必须使用回填后的平台长期 URL');
    assert.ok(!emb.html.includes('temporary.provider.example'));
    const manifest = JSON.parse(fs.readFileSync(path.join(out, '.card-build', 'assets.json'), 'utf8'));
    assert.equal(manifest.assets[0].remoteUrlSource, 'platform');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('图像资源提示：计划、生成、嵌入与工具说明同步允许创作图库代办', () => {
  const plan = planAsset({ assetType: 'background_image', purpose: '背景' });
  assert.ok(plan.steps.some((s) => s.includes('创作图库图像上传')));
  assert.ok(plan.notes.some((s) => s.includes('用户自行上传，或明确要求助手按《创作图库图像上传》代办')));
  const tool = registeredTools.get('image_asset');
  assert.match(tool.description, /必须换成平台长期 URL/);
  assert.match(tool.description, /可在用户明确要求时按《创作图库图像上传》代办上传并复制 URL，再 set_url 回填/);
  const actions = fs.readFileSync(path.join(root, 'lib', 'asset-actions.js'), 'utf8');
  assert.match(actions, /在用户明确要求时由助手按《创作图库图像上传》代办/);
  assert.match(actions, /用真实系统鼠标悬浮新图→点左侧复制 URL/);
  assert.ok(!actions.includes('把这张图上传到平台资源库或图床'));
  assert.ok(!actions.includes('交付前必须提醒用户上传平台、把长期 URL 交给 agent 用 set_url 回填'));
  const assets = fs.readFileSync(path.join(root, 'lib', 'assets.js'), 'utf8');
  assert.match(assets, /在用户明确要求时按《创作图库图像上传》代办换平台长期 URL/);
  assert.match(assets, /用户自行上传，或明确要求助手按《创作图库图像上传》代办/);
});

test('配套文档同步：资料页规范、README 与安全说明', () => {
  const doc2 = fs.readFileSync(path.join(root, 'docs', '2-档案页.txt'), 'utf8');
  assert.match(doc2, /生图后必须提醒玩家换成平台长期地址/);
  assert.match(doc2, /也可在明确要求时由助手按 `docs\/10-创作图库图像上传\.txt` 代办上传/);
  assert.ok(!doc2.includes('生图后必须提醒玩家把图片上传到平台或图床换取长期地址'));
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /帮我上传到创作图库并复制 URL/);
  assert.match(readme, /代办需要开启 DSH 电脑操作的系统级鼠标输入/);
  assert.match(readme, /`~\/\.dsh\/rp-card-platform\.json`/);
  assert.ok(!readme.includes('插件不上传你的作品内容，只在生成图像时请求上述两个服务商'));
  const security = fs.readFileSync(path.join(root, 'SECURITY.md'), 'utf8');
  assert.match(security, /常用平台网址 \| `~\/\.dsh\/rp-card-platform\.json`/);
  assert.match(security, /平台导入、保存与创作图库图片上传属于用户主动发起的浏览器操作/);
  assert.ok(!security.includes('其余功能全部本地执行，不上传作品内容'));
});

console.log('gallery upload tests passed');

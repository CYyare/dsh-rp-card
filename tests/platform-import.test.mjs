import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_PLATFORM_URL, PLATFORM_ACTIONS, platformAction, platformSiteStatus,
  normalizePlatformUrl, setPlatformUrl, resetPlatformUrl, platformStatePath,
} from '../lib/platform-site.js';

// 隔离：所有读写落在临时目录，不碰真实 ~/.dsh
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-platform-site-'));
process.env.RP_CARD_DSH_DIR = home;

const clearState = () => fs.rmSync(platformStatePath(), { force: true });

test.after(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

test('默认网址未确认：首次需要询问，不当作已设置', () => {
  clearState();
  const st = platformSiteStatus();
  assert.equal(st.url, 'https://fengyue.ai');
  assert.equal(st.defaultUrl, DEFAULT_PLATFORM_URL);
  assert.equal(st.confirmed, false);
  assert.equal(st.needsSetup, true);
  assert.equal(st.isDefault, true);
  assert.match(st.message, /问用户/);
});

test('status 动作返回当前确认状态', () => {
  clearState();
  const r = platformAction({ action: 'status' });
  assert.equal(r.ok, true);
  assert.equal(r.action, 'status');
  assert.equal(r.needsSetup, true);
});

test('网址归一：只保留 http/https 根地址，保留 www，去掉路径查询锚点与默认端口', () => {
  assert.equal(normalizePlatformUrl('fengyue.ai/zh/apps?x=1#top'), 'https://fengyue.ai');
  assert.equal(normalizePlatformUrl('  HTTPS://FengYue.Example:443/zh/apps?x=1#top  '), 'https://fengyue.example');
  assert.equal(normalizePlatformUrl('https://www.fengyue.example:8443/a/b'), 'https://www.fengyue.example:8443');
  assert.equal(normalizePlatformUrl('//mirror.fengyue.example/path'), 'https://mirror.fengyue.example');
  assert.equal(normalizePlatformUrl('http://mirror.fengyue.example:8080/zh/apps'), 'http://mirror.fengyue.example:8080');
  assert.equal(normalizePlatformUrl('https://fengyue.ai/'), 'https://fengyue.ai');
});

test('网址拒绝：空值、空白、非 http(s)、带账号密码', () => {
  assert.throws(() => normalizePlatformUrl(''), /没有收到常用网址/);
  assert.throws(() => normalizePlatformUrl('   '), /没有收到常用网址/);
  assert.throws(() => normalizePlatformUrl('https://feng yue.example'), /空白或控制字符/);
  assert.throws(() => normalizePlatformUrl('ftp://fengyue.example'), /只支持 http 或 https/);
  assert.throws(() => normalizePlatformUrl('file:///C:/card.json'), /只支持 http 或 https/);
  assert.throws(() => normalizePlatformUrl('javascript:alert(1)'), /网址格式不正确|只支持 http 或 https/);
  assert.throws(() => normalizePlatformUrl('https://user:pass@fengyue.example'), /不能带账号或密码/);
});

test('set_url 持久化：自定义网址记为已确认，之后不再要求设置', () => {
  clearState();
  const r = platformAction({ action: 'set_url', url: 'https://user.fengyue.example/zh/apps?from=bookmark' });
  assert.equal(r.ok, true);
  assert.equal(r.action, 'set_url');
  assert.equal(r.url, 'https://user.fengyue.example');
  assert.equal(r.confirmed, true);
  assert.equal(r.needsSetup, false);
  assert.equal(r.isDefault, false);
  assert.ok(r.updatedAt);
  const file = JSON.parse(fs.readFileSync(platformStatePath(), 'utf8'));
  assert.equal(file.url, 'https://user.fengyue.example');
  assert.equal(file.confirmed, true);
  assert.ok(!file.url.includes('/zh/'), '不能把作品路径写进常用网址');
  const again = platformAction({ action: 'status' });
  assert.equal(again.url, 'https://user.fengyue.example');
  assert.equal(again.confirmed, true);
  assert.equal(again.needsSetup, false);
  assert.equal(again.message, undefined, '已确认后不再返回首次询问提示');
});

test('明确采用默认网址也记为已确认，isDefault 为 true', () => {
  clearState();
  const r = setPlatformUrl('https://fengyue.ai/zh');
  assert.equal(r.url, DEFAULT_PLATFORM_URL);
  assert.equal(r.isDefault, true);
  assert.equal(r.confirmed, true);
  assert.equal(r.needsSetup, false);
});

test('reset 回到未确认的默认值，下次会重新询问', () => {
  setPlatformUrl('https://other.fengyue.example');
  const r = platformAction({ action: 'reset' });
  assert.equal(r.url, DEFAULT_PLATFORM_URL);
  assert.equal(r.confirmed, false);
  assert.equal(r.needsSetup, true);
  assert.equal(platformSiteStatus().confirmed, false);
});

test('状态文件损坏或未确认时回退到未确认的默认值', () => {
  fs.writeFileSync(platformStatePath(), '{not json', 'utf8');
  assert.equal(platformSiteStatus().confirmed, false);
  assert.equal(platformSiteStatus().url, DEFAULT_PLATFORM_URL);
  fs.writeFileSync(platformStatePath(), JSON.stringify({ url: 'https://saved.fengyue.example', confirmed: false }), 'utf8');
  const st = platformSiteStatus();
  assert.equal(st.confirmed, false);
  assert.equal(st.url, DEFAULT_PLATFORM_URL);
  assert.equal(st.needsSetup, true);
});

test('未知动作抛错给出可用路线', () => {
  assert.deepEqual(PLATFORM_ACTIONS, ['status', 'set_url', 'reset']);
  assert.throws(() => platformAction({ action: 'nope' }), /未知动作：nope/);
});

// 系统提示词与工具注册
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

test('注册 card_platform 工具，动作枚举与模块一致', () => {
  const tool = registeredTools.get('card_platform');
  assert.ok(tool, '必须注册 card_platform');
  assert.deepEqual(tool.parameters.properties.action.enum, PLATFORM_ACTIONS);
  assert.match(tool.description, /只校验、归一、记住网址/);
  assert.match(tool.description, /不联网验证可达性，也不驱动浏览器/);
});

test('card_platform 工具执行：status / set_url / 错误返回', async () => {
  clearState();
  const tool = registeredTools.get('card_platform');
  const first = await tool.execute({ action: 'status' });
  assert.equal(first.ok, true);
  assert.equal(JSON.parse(first.output).needsSetup, true);
  const set = await tool.execute({ action: 'set_url', url: 'my.fengyue.example/zh/apps' });
  assert.equal(set.ok, true);
  const payload = JSON.parse(set.output);
  assert.equal(payload.url, 'https://my.fengyue.example');
  assert.equal(payload.confirmed, true);
  const bad = await tool.execute({ action: 'set_url', url: 'ftp://fengyue.example' });
  assert.equal(bad.ok, false);
  assert.match(bad.output, /^错误：/);
  assert.equal(platformSiteStatus().url, 'https://my.fengyue.example', '非法网址不能覆盖已保存配置');
});

test('系统提示词：平台导入保存触发段与规范路径', () => {
  assert.match(captured, /## 平台导入与保存（用户要求把成品导入风月高级创作、更新已有作品并落盘时触发）/, '系统提示词必须有平台导入与保存触发段');
  assert.match(captured, /9-平台导入与保存\.txt/, '必须注入平台导入与保存规范路径');
  assert.match(captured, /先读 .*9-平台导入与保存\.txt/);
  assert.match(captured, /card_platform/);
});

test('系统提示词：网址只问一次、不抓发布页、只接受 http(s)、不自动换域名', () => {
  assert.match(captured, /常用网址只在首次确认/);
  assert.match(captured, /action=status/);
  assert.match(captured, /默认 `https:\/\/fengyue\.ai` 还是自己的常用网址/);
  assert.match(captured, /用户本轮已明确给出就直接 `set_url`，不重复问/);
  assert.match(captured, /不要抓取地址发布页收集或轮换网址，不从搜索结果猜官方站/);
  assert.match(captured, /网址只接受 http\/https，只保存根地址/);
  assert.match(captured, /工具只校验格式/);
  assert.match(captured, /不自动换域名/);
  assert.match(captured, /不索要密码或验证码/);
});

test('系统提示词：导入不等于保存、保存不等于发布、等待+确认、成功后刷新', () => {
  assert.match(captured, /导入不等于保存，保存不等于发布/);
  assert.match(captured, /不自动点「发布」/);
  assert.match(captured, /「更多」→「导入json文件」→ 选本地文件/);
  assert.match(captured, /选完不要立刻点保存，等页面完成填充并稳定片刻再点「保存」/);
  assert.match(captured, /「更新日志」非必填，默认留空并点「确认」/);
  assert.match(captured, /等到平台明确出现「成功」后再刷新页面/);
  assert.match(captured, /刷新后仍保留才能说已保存成功/);
  assert.match(captured, /没点发布就明说没有发布/);
});

test('系统提示词：按本次文件验收，失败最多重试两次后停下报告', () => {
  assert.match(captured, /世界书按本次文件真实分组与条数，不套用某张测试卡的分类名或数量/);
  assert.match(captured, /最多重试两次（初始一次加两次重试）/);
  assert.match(captured, /两次重试都失败必须停下并如实报告用户/);
  assert.match(captured, /不继续乱点、不发布、不擅自改文件/);
  assert.ok(!captured.includes('偏好表'), '系统提示词不能把测试卡的分类名当规范');
  assert.ok(!captured.includes('BONDS'), '系统提示词不能写死测试作品名');
});

test('旧措辞复核：不再要求用户必须手动导入，也不再禁止助手操作平台', () => {
  for (const legacy of [
    '交付后停止等待人工平台验证',
    '请导入本部分文件到平台测试',
    '平台实测由玩家在平台执行，助手不操作',
    '平台实测由玩家做，助手不操作',
  ]) {
    assert.ok(!captured.includes(legacy), `系统提示词仍残留旧措辞：${legacy}`);
  }
  assert.ok(!captured.includes('助手不操作'), '不能笼统写助手不操作平台；只限定不代替实际试玩与 PASS');
  assert.match(captured, /交付后的「停止」是等用户实测并明确回复 PASS：用户可自行导入并保存，也可在明确要求后由助手按「平台导入与保存」协助；助手刷新核对只能证明内容已保存到平台，不能替代用户试玩，也不能替用户回复或调用 PASS/);
  assert.match(captured, /文件可自行导入并保存，也可在明确要求后由助手按「平台导入与保存」协助；PASS 仍由用户实际试玩后明确确认/);
  assert.match(captured, /交付消息里先给文件与验证方式（可自行导入并保存，也可在明确要求后由助手按「平台导入与保存」协助；实际试玩与 PASS 仍由用户确认）/);
  assert.match(captured, /导入并保存后（可自行操作，也可在明确要求时由助手按「平台导入与保存」协助），由用户实际玩几轮/);
  assert.ok(!captured.includes('提示「导入后再设置」'), '背景图提示应区分导入与保存');
});

test('旧措辞复核：平台实测只限定为实际试玩效果与 PASS，与导入保存分开', () => {
  assert.match(captured, /平台内的实际对话触发效果由玩家在平台试玩确认，助手不代替玩家判有效/);
  assert.match(captured, /助手可在用户明确要求时按「平台导入与保存」协助导入并保存，但本地模拟、保存核对与平台实际触发验证是不同的事，要分开记录/);
  assert.match(captured, /触发效果的平台实测由玩家实际游玩确认，助手不代替判 PASS/);
  assert.match(captured, /助手可按「平台导入与保存」协助把卡导入并保存到平台，但这不等于触发已验证/);
  assert.match(captured, /平台导入与保存可由助手在用户明确要求时按「平台导入与保存」代办并刷新核对，但这只证明内容已保存到平台；实际试玩效果、视觉\/正则\/变量表现与 PASS 仍由用户确认，助手不能替用户判定或调用 pass/);
});

test('产物与说明同步：报告、导出提示与 README 不再写死人工导入或人工核验落盘', () => {
  const core = fs.readFileSync(path.join(root, 'lib', 'core.js'), 'utf8');
  const review = fs.readFileSync(path.join(root, 'lib', 'review.js'), 'utf8');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  const supplement = fs.readFileSync(path.join(root, 'docs', 'supplements', '上传卡评估.md'), 'utf8');
  assert.ok(!indexSrc.includes('交付后停止等待人工平台验证'), '工作单与流程摘要不能再说交付后等待人工平台验证');
  assert.match(indexSrc, /交付后停止：由用户实测后明确确认 PASS（导入\/保存可自行操作，也可在用户明确要求时由助手按《平台导入与保存》协助并刷新核对；助手不能代替用户试玩判定或确认 PASS）/);
  assert.ok(!core.includes('仍需四次门禁人工验证'), '组装报告不能再说真实导入要人工验证');
  assert.ok(!core.includes('请在平台导入后再设置'), '组装报告背景图提示应说导入并保存后');
  assert.match(core, /平台导入与保存可由用户自行操作，也可在用户明确要求时由助手按《平台导入与保存》协助并刷新核对/);
  assert.match(core, /各部分的实际试玩效果、正则执行时机、变量与面板表现仍以用户在平台实测确认的 PASS 为准/);
  assert.match(core, /运行时触发效果仍需用户在平台实际对话验证/);
  assert.ok(!review.includes('平台真实表现仍需导入后实测'));
  assert.ok(!review.includes('平台真实行为需导入后实测'));
  assert.ok(!review.includes('导入后需人工确认'));
  assert.match(review, /可自行在平台导入并保存，也可在明确要求后让助手按《平台导入与保存》协助并刷新核对/);
  assert.match(review, /保存成功后由用户实际玩几轮/);
  assert.match(review, /助手的导入\/保存核对不能替代这类运行时验证/);
  assert.match(readme, /平台实测与 PASS（导入\/保存可代办，PASS 必须本人确认）/);
  assert.match(readme, /助手只在平台显示成功并刷新确认内容仍在后，才会报告已保存/);
  assert.match(readme, /助手的刷新核对只能证明内容保存到了服务器，不能证明卡的实际效果正确或好玩/);
  assert.ok(!readme.includes('告诉你去平台哪里粘贴'), 'README 不应再暗示只能手动去平台粘贴');
  assert.match(supplement, /导入并保存后由用户在平台界面核对、必要时补设/);
  assert.match(supplement, /导入\/保存可自行操作，也可明确要求助手按 `docs\/9-平台导入与保存\.txt` 协助/);
});

test('规范文件存在且包含完整流程与边界', () => {
  const docPath = path.join(root, 'docs', '9-平台导入与保存.txt');
  assert.ok(fs.existsSync(docPath), '9-平台导入与保存.txt 必须存在');
  const doc = fs.readFileSync(docPath, 'utf8');
  for (const needle of [
    '# 平台导入与保存（风月高级创作）',
    '## 一、四条铁律',
    '导入不等于保存',
    '保存不等于发布',
    '看到成功提示不算完成',
    '导入与保存可代办，平台实测与 PASS 不代办',
    '也可明确要求助手按本规范代办导入、保存与刷新核对',
    '助手不得代用户调用 `pass`',
    '验收标准来自本次导入文件本身，不来自某张测试卡',
    '不得把某次测试作品的分类名、条目数或分组方式写进规则、代码、提示词或交付话术',
    '## 二、常用网址：首次确认一次，之后复用',
    '不内置候选轮换，不自动切换域名，也不自动从发布页同步',
    '`~/.dsh/rp-card-platform.json`',
    '`action=status`',
    '`action=set_url`',
    '`action=reset`',
    '只接受 `http` / `https`',
    '不改写 `www`，不保证可达',
    '**可达性与登录状态必须由浏览器实测**',
    '不要静默尝试别的域名',
    '发布页只在用户需要找入口时作为人看的帮助信息，不作为自动化数据源',
    'www.fengyue.ai',
    '## 三、动手前的确认',
    '## 四、标准操作流程',
    '### 4.2 导入 JSON',
    '更多',
    '导入json文件',
    '完整绝对路径',
    'Chrome 的独立原生窗口',
    '导入阶段没有观察到独立的成功弹窗',
    '### 4.3 等待片刻，再点保存',
    '不要选完文件立刻点保存',
    '更新日志',
    '非必填',
    '默认留空',
    '确认',
    '### 4.4 出现「成功」后，刷新检验',
    '刷新页面（F5 或浏览器重新加载）',
    '有几组就核几组，有几条就按几条',
    '已导入、已保存到服务器，并已刷新验证',
    '## 五、保存失败：最多重试两次',
    '总计最多 **3 次保存尝试**（初始 1 次 + 最多 2 次重试）',
    '两次重试都失败（三次尝试均未通过）：**立即停下**',
    '不自动换域名/换账号/换卡',
    '不得说已经保存成功',
    '## 六、边界与交付口径',
    '不点「发布」，不代填更新日志，不改卡内内容',
    '没有点名要助手代办的导入/保存，不主动接管浏览器；用户自己完成导入后，助手仍可协助核对已保存内容',
    '核对结论都只说明「内容是否已保存到平台」',
    '实际试玩、视觉与交互效果、正则/触发/变量表现、是否 PASS 仍由用户实测确认',
    '保存核对不能写成「平台实测卡没问题」或代替 PASS',
    '没有发布就明说没有发布',
    '## 七、实测排障备忘（Windows Chrome）',
  ]) {
    assert.ok(doc.includes(needle), `平台导入与保存规范缺少：${needle}`);
  }
  assert.ok(!doc.includes('偏好表'), '规范不能把测试文件的未分组条目名写成通用内容');
  assert.ok(!doc.includes('BONDS'), '规范不能写死测试作品名');
});

console.log('platform import/save tests passed');

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUTPUT_SUBSCRIPTION, OUTPUT_VERSION, RELEASE_VERSION, REPO, PATHS, subscriptionVersion } from './config.mjs';
import { FINGERPRINT_VERSION, applyDefaultDisabledGroups, consolidateGroups, disableRedundantWeixinGroups, fetchWithFallback, injectSmzdmRules, normalizeOutputGroups, parseSubscription, removeUnwantedGroups, stats } from './lib.mjs';
import { discoverSources } from './discover.mjs';
import { buildPrecise } from './precise.mjs';
import { cleanApps } from './cleanup.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = rel => path.join(ROOT, rel);

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(p(file), 'utf8')); }
  catch { return fallback; }
}

function writeFile(rel, content) {
  const full = p(rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function groupKey(appId, fp) { return `${appId}|${fp}`; }

function nowISO() { return new Date().toISOString(); }
function today() { return new Date().toISOString().slice(0, 10); }
function st(sub) { return stats(sub); }

// 微信朋友圈、公众号（订阅号）文章广告类规则在上游多被默认关闭，用户反馈“不好用”。
// 合并后对这类同名广告组统一启用，选择器已取各源并集，覆盖更全。
function applyWeixinAdEnable(apps) {
  let changed = 0;
  const adName = /朋友圈广告|订阅号文章.*广告|公众号.*广告/;
  for (const app of apps) {
    if (app.id !== 'com.tencent.mm') continue;
    for (const group of app.groups) {
      if (!adName.test(group.name || '')) continue;
      const rules = Array.isArray(group.rules) ? group.rules : (group.rules ? [group.rules] : []);
      if (!rules.length) continue;
      if (!group.enable) changed++;
      group.enable = true;
    }
  }
  return changed;
}

async function main() {
  console.log(`[${nowISO()}] 开始全站订阅检测...`);

  // 1. 动态发现本周活跃源（含自动降级）
  const prevRegistry = readJSON(PATHS.sources, null);
  const discovery = await discoverSources(prevRegistry);
  const activeSources = discovery.active;

  // 2. 抓取并解析所有活跃源
  const subs = {};
  const failed = [];
  for (const s of activeSources) {
    console.log(`抓取 ${s.name} (${s.fullName})...`);
    try {
      const { url, text } = await fetchWithFallback(s.urls, 30000);
      subs[s.key] = parseSubscription(text);
      console.log(`  成功: ${url} (${(text.length / 1024).toFixed(0)} KB)`);
    } catch (e) {
      failed.push(s);
      console.error(`  [失败] ${s.name}: ${e.message}`);
    }
  }
  if (!Object.keys(subs).length) throw new Error('全部订阅源抓取失败，终止以避免产出空订阅');
  const sources = activeSources.filter(s => subs[s.key]);

  // 3. 全局指纹索引：fingerprint -> 出现在哪些源
  const fingerprintSources = new Map();
  for (const s of sources) {
    for (const [appId, app] of subs[s.key].apps) {
      for (const g of app.groups) {
        const k = groupKey(appId, g.fingerprint);
        if (!fingerprintSources.has(k)) fingerprintSources.set(k, new Set());
        fingerprintSources.get(k).add(s.key);
      }
    }
  }

  // 4. 读取基线并计算每源变化
  const baseline = readJSON(PATHS.baseline, null);
  const prevChanged = readJSON(PATHS.changed, null);
  const outputVersionChanged = !prevChanged || prevChanged.outputVersion !== OUTPUT_VERSION;
  const isFirstRun = !baseline;
  const isBaselineReset = !isFirstRun && baseline.fingerprintVersion !== FINGERPRINT_VERSION;
  const changes = {};
  for (const s of sources) {
    const currentKeys = new Set();
    for (const [appId, app] of subs[s.key].apps) {
      for (const g of app.groups) currentKeys.add(groupKey(appId, g.fingerprint));
    }
    const prevKeys = new Set(isBaselineReset ? currentKeys : (baseline?.sources?.[s.key]?.groups || []));
    changes[s.key] = {
      added: [...currentKeys].filter(k => !prevKeys.has(k)),
      removed: [...prevKeys].filter(k => !currentKeys.has(k)),
      current: [...currentKeys],
    };
  }

  // 5. 本周新增且跨源唯一的规则
  const newUnique = [];
  for (const s of sources) {
    for (const k of changes[s.key].added) {
      if ((fingerprintSources.get(k)?.size || 0) !== 1) continue;
      const [appId] = k.split('|');
      const app = subs[s.key].apps.get(appId);
      const g = app?.groups.find(g => groupKey(appId, g.fingerprint) === k);
      if (g) newUnique.push({ source: s.name, sourceKey: s.key, appId, appName: app.name, groupName: g.name });
    }
  }

  // 6. 各源当前独有规则数（按内容指纹）
  const uniqueCounts = {};
  for (const s of sources) {
    uniqueCounts[s.key] = 0;
    for (const [, owners] of fingerprintSources) if (owners.size === 1 && owners.has(s.key)) uniqueCounts[s.key]++;
  }

  // 7. 去重精选订阅（只保留跨源唯一规则）
  const uniqueApps = new Map();
  for (const s of sources) {
    for (const [appId, app] of subs[s.key].apps) {
      for (const g of app.groups) {
        if (fingerprintSources.get(groupKey(appId, g.fingerprint))?.size !== 1) continue;
        if (!uniqueApps.has(appId)) uniqueApps.set(appId, { id: appId, name: app.name, enable: true, groups: [] });
        const raw = { ...g.raw };
        delete raw.key;
        uniqueApps.get(appId).groups.push({ key: `${s.key}-${g.key ?? 0}`, ...raw, enable: g.enable && app.enable });
      }
    }
  }
  // 语义版本：配置值为基准；若上游内容变化且配置未手动抬升，则自动 +0.1
  const contentChanged = isFirstRun || isBaselineReset || newUnique.length > 0 ||
    discovery.newSources.length > 0 || discovery.droppedSources.length > 0 ||
    sources.some(s => changes[s.key].added.length || changes[s.key].removed.length);
  const [cfgMajor, cfgMinor] = RELEASE_VERSION.split('.').map(Number);
  let relMajor = cfgMajor;
  let relMinor = cfgMinor;
  if (prevChanged?.releaseVersion) {
    const [prevMajor, prevMinor] = String(prevChanged.releaseVersion).split('.').map(Number);
    // 上次版本不低于配置值，说明配置未手动抬升：沿用上次，内容变化时自动 +0.1
    if (prevMajor > relMajor || (prevMajor === relMajor && prevMinor >= relMinor)) {
      relMajor = prevMajor;
      relMinor = prevMinor + (contentChanged ? 1 : 0);
    }
  }
  const effectiveReleaseVersion = `${relMajor}.${relMinor}`;
  const releaseVersionChanged = prevChanged?.releaseVersion !== effectiveReleaseVersion;
  const version = subscriptionVersion(effectiveReleaseVersion);
  const uniqueConsolidated = consolidateGroups([...uniqueApps.values()]);
  const uniqueWeixinEnabled = applyWeixinAdEnable(uniqueConsolidated.apps);
  const uniqueSmzdmAdded = injectSmzdmRules(uniqueConsolidated.apps);
  const uniqueDefaultOff = applyDefaultDisabledGroups(uniqueConsolidated.apps);
  // 规则清洁：去重复实现、去失效、防同场景误触（幂等）
  const uniqueClean = cleanApps(uniqueConsolidated.apps);
  const uniqueRemoved = removeUnwantedGroups(uniqueConsolidated.apps);
  const uniqueSub = {
    id: OUTPUT_SUBSCRIPTION.id,
    name: OUTPUT_SUBSCRIPTION.name,
    version,
    author: OUTPUT_SUBSCRIPTION.author,
    checkUpdateUrl: OUTPUT_SUBSCRIPTION.checkUpdateUrl,
    apps: normalizeOutputGroups(uniqueConsolidated.apps),
  };
  writeFile(PATHS.uniqueRules, JSON.stringify(uniqueSub));
  writeFile(PATHS.uniqueVersion, JSON.stringify({ id: uniqueSub.id, version }));

  // 8. 合并全量订阅（按内容指纹去重）
  const mergedApps = new Map();
  const seen = new Set();
  for (const s of sources) {
    for (const [appId, app] of subs[s.key].apps) {
      for (const g of app.groups) {
        const k = groupKey(appId, g.fingerprint);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!mergedApps.has(appId)) mergedApps.set(appId, { id: appId, name: app.name, enable: true, groups: [] });
        const raw = { ...g.raw };
        delete raw.key;
        mergedApps.get(appId).groups.push({ key: `${s.key}-${g.key ?? 0}`, ...raw, enable: g.enable && app.enable });
      }
    }
  }
  const mergedConsolidated = consolidateGroups([...mergedApps.values()]);
  const mergedWeixinEnabled = applyWeixinAdEnable(mergedConsolidated.apps);
  const mergedSmzdmAdded = injectSmzdmRules(mergedConsolidated.apps);
  const mergedDefaultOff = applyDefaultDisabledGroups(mergedConsolidated.apps);
  const mergedClean = cleanApps(mergedConsolidated.apps);
  const mergedRemoved = removeUnwantedGroups(mergedConsolidated.apps);
  const mergedSub = {
    id: OUTPUT_SUBSCRIPTION.id + 1,
    name: 'GKD 全站动态合并全量',
    version,
    author: OUTPUT_SUBSCRIPTION.author,
    apps: normalizeOutputGroups(mergedConsolidated.apps),
  };
  writeFile(PATHS.merged, JSON.stringify(mergedSub));

  // 8.5 精准去重（快照 ID + 语义名），按动态评分与小米优先策略选保留源
  const preciseResult = buildPrecise(subs, sources);
  const preciseWeixinEnabled = applyWeixinAdEnable(preciseResult.apps);
  const preciseWeixinDedup = disableRedundantWeixinGroups(preciseResult.apps);
  const preciseSmzdmAdded = injectSmzdmRules(preciseResult.apps);
  const preciseDefaultOff = applyDefaultDisabledGroups(preciseResult.apps);
  const preciseClean = cleanApps(preciseResult.apps);
  const preciseRemoved = removeUnwantedGroups(preciseResult.apps);
  const preciseSub = {
    id: OUTPUT_SUBSCRIPTION.id + 2,
    name: 'GKD 全站动态精准去重',
    version,
    author: OUTPUT_SUBSCRIPTION.author,
    checkUpdateUrl: './precise.version.json5',
    apps: normalizeOutputGroups(preciseResult.apps),
  };
  writeFile(PATHS.preciseRules, JSON.stringify(preciseSub));
  writeFile(PATHS.preciseVersion, JSON.stringify({ id: preciseSub.id, version }));

  // 9. 生成报告
  const lines = [];
  lines.push('# GKD 全站动态订阅检测报告');
  lines.push('');
  lines.push(`生成时间：${nowISO()}`);
  lines.push(`版本：v${effectiveReleaseVersion}（订阅 version ${version}）`);
  lines.push('');
  lines.push('## 一、本周源发现与自动降级');
  lines.push('');
  const d = discovery.registry.discovery;
  lines.push(`扫描 GitHub 仓库 **${d.searched}** 个，社区名单种子 ${d.communitySeeds} 个，仓库级初筛 ${d.candidates} 个，规则文件校验通过 ${d.validated} 个，最终纳入 **${sources.length}** 个活跃源。`);
  lines.push('');
  if (discovery.newSources.length) {
    lines.push(`### 本周新增源（${discovery.newSources.length}）`);
    lines.push('');
    lines.push('| 订阅 | 仓库 | Stars | 规则组 | 独有规则 | 评分 |');
    lines.push('|---|---|---|---|---|---|');
    for (const s of discovery.newSources) {
      if (!subs[s.key]) continue;
      lines.push(`| ${s.name} | ${s.fullName} | ${s.stars} | ${st(subs[s.key]).groups} | ${uniqueCounts[s.key] ?? 0} | ${s.score} |`);
    }
    lines.push('');
  } else {
    lines.push('本周未发现符合门槛的新源。');
    lines.push('');
  }
  if (discovery.droppedSources.length) {
    lines.push(`### 本周降级源（${discovery.droppedSources.length}）`);
    lines.push('');
    lines.push('| 订阅 | 原因 |');
    lines.push('|---|---|');
    for (const s of discovery.droppedSources) lines.push(`| ${s.name || s.fullName} | ${s.reason} |`);
    lines.push('');
  }
  if (failed.length) {
    lines.push(`> 注意：${failed.map(s => s.name).join('、')} 本周抓取失败，已从本次合并中跳过（仍在注册表中，下周重试）。`);
    lines.push('');
  }

  lines.push('## 二、活跃订阅状态');
  lines.push('');
  lines.push('| 订阅 | ID | 版本 | 应用数 | 规则组 | 启用组 | 规则条目 | 评分 | 来源 |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  const idCount = {};
  for (const s of sources) if (s.id) idCount[s.id] = (idCount[s.id] || 0) + 1;
  for (const s of sources) {
    const stx = st(subs[s.key]);
    const idMark = s.id && idCount[s.id] > 1 ? `${s.id} ⚠️` : `${s.id ?? '-'}`;
    lines.push(`| ${s.name} | ${idMark} | ${stx.version} | ${stx.apps} | ${stx.groups} | ${stx.enabledGroups} | ${stx.ruleItems} | ${s.score ?? '-'} | ${s.core ? '核心' : s.origin === 'community' ? '社区名单' : 'GitHub发现'} |`);
  }
  lines.push('');
  if (Object.values(idCount).some(n => n > 1)) {
    lines.push('> ⚠️ 表示上游订阅 ID 撞号（不影响本仓库产物：三档订阅 ID 990667/990668/990669 独立且唯一）。');
    lines.push('');
  }
  lines.push('## 三、本周变化');
  lines.push('');
  if (isFirstRun) {
    lines.push('> 首次运行，已建立基线快照。下周起将报告精确的新增/删除规则。');
  } else if (isBaselineReset) {
    lines.push('> 指纹算法已升级，本周重新建立基线；历史规则不计为新增或删除。');
  } else {
    lines.push('| 订阅 | 新增规则组 | 删除规则组 |');
    lines.push('|---|---|---|');
    for (const s of sources) lines.push(`| ${s.name} | ${changes[s.key].added.length} | ${changes[s.key].removed.length} |`);
  }
  lines.push('');
  lines.push('## 四、本周新增且不重复的规则');
  lines.push('');
  if (discovery.newSources.length) {
    lines.push('> 新源首次纳入时，其存量规则会计入本周新增；下周起该数字才反映真实增量。');
    lines.push('');
  }
  if (!newUnique.length) {
    lines.push(isFirstRun ? '> 首次运行无对比基线，暂不列出。' : isBaselineReset ? '> 指纹算法升级，本周重建基线，暂不列出。' : '本周无新增的独有规则。');
  } else {
    lines.push(`共 ${newUnique.length} 条来自单一源的新规则（其他源均无相同规则）：`);
    lines.push('');
    for (const item of newUnique.slice(0, 100)) {
      lines.push(`- **${item.source}** · ${item.appName || item.appId} · ${item.groupName || '未命名规则组'} \`${item.appId}\``);
    }
    if (newUnique.length > 100) lines.push(`- ...另有 ${newUnique.length - 100} 条，见去重订阅文件`);
  }
  lines.push('');
  lines.push('## 五、各源当前独有规则数');
  lines.push('');
  for (const s of sources) lines.push(`- ${s.name}：${uniqueCounts[s.key] ?? 0} 条`);
  lines.push('');
  const preciseGroups = preciseResult.apps.reduce((s, a) => s + a.groups.length, 0);
  lines.push('## 六、精准去重结果（推荐）');
  lines.push('');
  lines.push(`基于「快照图片 ID + 语义组名」识别跨源的同一广告（即使选择器写法不同也能识别），共合并 **${preciseResult.dedupCount}** 条重复规则；再按「同应用同名」做二次合并，又合并 **${preciseResult.consolidatedCount}** 个同名重复组。`);
  lines.push('');
  lines.push('| 产物 | 应用数 | 规则组数 | 说明 |');
  lines.push('|---|---|---|---|');
  lines.push(`| 全站合并全量 | ${mergedApps.size} | ${mergedSub.apps.reduce((s, a) => s + a.groups.length, 0)} | 内容指纹去重 + 同名组二次合并 |`);
  lines.push(`| 全站去重精选 | ${uniqueApps.size} | ${uniqueSub.apps.reduce((s, a) => s + a.groups.length, 0)} | 只保留跨源唯一规则 + 同名组二次合并 |`);
  lines.push(`| **全站精准去重** | ${preciseResult.apps.length} | ${preciseGroups} | 语义级去重 + 同名组二次合并，推荐导入 |`);
  lines.push('');
  lines.push('精准去重策略：先按「快照 ID + 组级适用范围」聚类，再按「同应用同名」二次合并；同名组合并时并集适用范围与规则集，规则 key 冲突自动重编号并修正 preKeys 引用，时序调参（actionMaximum/matchTime 等）取保留组配置，仅 matchRoot 等选择器解析语义不同的组保持独立；小米系统应用优先奥怪版本，其余按「热度 + 活跃度 + 规则规模」评分选保留源。');
  lines.push('');
  if (preciseWeixinEnabled || uniqueWeixinEnabled || mergedWeixinEnabled) {
    lines.push(`微信适配：朋友圈/公众号广告类规则在上游多默认关闭，已在合并产物中统一启用（精准版 ${preciseWeixinEnabled} 组、精选版 ${uniqueWeixinEnabled} 组、全量版 ${mergedWeixinEnabled} 组）。`);
    lines.push('');
  }
  lines.push(`微信冗余去重：精准版默认关闭 **${preciseWeixinDedup}** 组被同应用其他规则 100% 覆盖的冗余组（青少年模式每日验证、付款后延点返回）。数据保留、可手动开启，避免重复触发与误触。`);
  lines.push('');
  lines.push('什么值得买补充规则：注入开屏广告跳过（Activity `WelComeActivity`，跳过按钮 `tv_skip`，依据 GuoXiCheng/SKIP 与 LTweaksSystem 实证）；首页贴图广告关闭规则因社区无实证快照，默认关闭、可按需开启。注入组数：精准版 ' + preciseSmzdmAdded + ' / 精选版 ' + uniqueSmzdmAdded + ' / 全量版 ' + mergedSmzdmAdded + '。');
  lines.push('');
  lines.push('用户指定移除规则：应用商店启动后跳升级页（2 组）、通话与微信语音自动免提/扬声器（2 组）、京东支付后跳首页（1 组）共 5 类功能组已按应用 ID + 组名整组删除。删除组数：精准版 ' + preciseRemoved + ' / 精选版 ' + uniqueRemoved + ' / 全量版 ' + mergedRemoved + '。');
  lines.push('');
  lines.push('小米应用商店默认关闭：`com.xiaomi.market` 的「功能类-自动点击[查看全部升级]」「功能类-忽略升级」「全屏广告-忽略升级」统一置为默认关闭，规则数据保留，用户可在 GKD 内手动开启。本次关闭组数：精准版 ' + preciseDefaultOff + ' / 精选版 ' + uniqueDefaultOff + ' / 全量版 ' + mergedDefaultOff + '。');
  lines.push('');
  lines.push('### 规则清洁（去冗余 / 去失效 / 防误触）');
  lines.push('');
  lines.push('| 产物 | 重复规则 | 悬空 preKeys | 跨组重复链 | 版本条件规则 | 重复组合并 | 冲突组合并 | activityIds 冗余 | 空组清理 |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  const cleanRow = (name, s) =>
    `| ${name} | ${s.duplicateRules + s.positionVariants} | ${s.danglingPreKeys} | ${s.crossGroupDuplicates} | ${s.versionRules + s.versionGroups} | ${s.mergedDuplicateGroups} | ${s.mergedConflictGroups} | ${s.redundantActivityIds} | ${s.removedGroups} |`;
  lines.push(cleanRow('全站合并全量', mergedClean));
  lines.push(cleanRow('全站去重精选', uniqueClean));
  lines.push(cleanRow('**全站精准去重**', preciseClean));
  lines.push('');
  lines.push('清洁规则：① 同一组内选择器与执行参数相同、仅 `activityIds` 简写/完整写法或 `fastQuery` 不同的规则合并为一条，并重映射 `preKeys` 引用；② `vid!="x"` 与 `!(vid="x")` 这类语义等价的选择器按同一规则合并；③ 带 `versionCode`/`versionName` 版本条件的规则与规则组按用户要求删除；④ `preKeys` 指向组内不存在规则的规则永远不会触发，直接删除；⑤ 同应用两个命名相近的组，选择器集合完全一致时合并为重复组，存在相同选择器但动作不同且范围有交集时合并为冲突组，合并后规则去重、组名与规则名自动去重；⑥ 跨组存在完全相同的点击链且界面范围一致时，删除后出现的重复链。点击链按 `preKeys` 拓扑整体识别，不会拆散。');
  lines.push('');
  lines.push('## 七、产物说明');
  lines.push('');
  lines.push('- `dist/precise.json5`：**精准去重订阅（推荐）**，ID 990669');
  lines.push('- `dist/unique_rules.json5`：去重精选订阅，ID 990667');
  lines.push('- `dist/merged.json5`：合并全量订阅，ID 990668');
  lines.push('- `dist/*.version.json5`：更新检查文件');
  lines.push('- `data/sources.json`：动态源注册表（活跃/降级记录）');
  lines.push('');
  const rawUrl = `https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/main/`;
  lines.push('### 一键导入链接');
  lines.push('');
  lines.push('```txt');
  lines.push(rawUrl + PATHS.preciseRules);
  lines.push(rawUrl + PATHS.uniqueRules);
  lines.push(rawUrl + PATHS.merged);
  lines.push('```');
  lines.push('');
  writeFile(PATHS.report, lines.join('\n'));
  writeFile(`${PATHS.reportArchiveDir}/${today()}.md`, lines.join('\n'));

  // 10. 更新基线
  const newBaseline = { generatedAt: nowISO(), fingerprintVersion: FINGERPRINT_VERSION, sources: {} };
  for (const s of sources) {
    newBaseline.sources[s.key] = { version: subs[s.key].version, groups: changes[s.key].current };
  }
  writeFile(PATHS.baseline, JSON.stringify(newBaseline, null, 2));
  writeFile(PATHS.changed, JSON.stringify({
    date: today(),
    releaseVersion: effectiveReleaseVersion,
    releaseVersionChanged,
    outputVersion: OUTPUT_VERSION,
    outputVersionChanged,
    isFirstRun,
    baselineReset: isBaselineReset,
    changed: releaseVersionChanged || outputVersionChanged || contentChanged,
    newUnique: newUnique.length,
    consolidated: preciseResult.consolidatedCount,
    newSources: discovery.newSources.map(s => ({
      name: s.name, fullName: s.fullName,
      groups: subs[s.key] ? st(subs[s.key]).groups : 0,
      unique: uniqueCounts[s.key] ?? 0, score: s.score,
    })),
    droppedSources: discovery.droppedSources.map(s => ({ name: s.name || s.fullName, reason: s.reason })),
    added: Object.fromEntries(sources.map(s => [s.key, changes[s.key].added.length])),
    removed: Object.fromEntries(sources.map(s => [s.key, changes[s.key].removed.length])),
  }, null, 2));

  console.log('\n=== 完成 ===');
  console.log(`活跃源 ${sources.length} 个，新增 ${discovery.newSources.length}，降级 ${discovery.droppedSources.length}，抓取失败 ${failed.length}`);
  console.log(`新增独有规则: ${newUnique.length}`);
  console.log(`精准去重: 合并 ${preciseResult.dedupCount} 条重复, 同名二次合并 ${preciseResult.consolidatedCount} 组, 产出 ${preciseGroups} 组`);
  console.log(`微信广告适配: 精准版启用 ${preciseWeixinEnabled} 组, 精选版 ${uniqueWeixinEnabled} 组, 全量版 ${mergedWeixinEnabled} 组`);
  console.log(`微信冗余去重: 精准版默认关闭 ${preciseWeixinDedup} 组（100% 被覆盖，数据保留可手动开启）`);
  console.log(`什么值得买补充: 精准版注入 ${preciseSmzdmAdded} 组（开屏广告跳过已启用，首页贴图广告默认关闭）`);
  console.log(`用户指定移除: 精准版 ${preciseRemoved} 组 / 精选版 ${uniqueRemoved} 组 / 全量版 ${mergedRemoved} 组（应用商店跳升级、通话免提、京东下单跳首页）`);
  console.log(`默认关闭(小米应用商店升级): 精准版 ${preciseDefaultOff} 组 / 精选版 ${uniqueDefaultOff} 组 / 全量版 ${mergedDefaultOff} 组`);
  console.log(`规则清洁(精准版): 重复规则 ${preciseClean.duplicateRules + preciseClean.positionVariants}, 悬空 preKeys ${preciseClean.danglingPreKeys}, 跨组重复链 ${preciseClean.crossGroupDuplicates}, 版本条件 ${preciseClean.versionRules + preciseClean.versionGroups}, 重复组合并 ${preciseClean.mergedDuplicateGroups}, 冲突组合并 ${preciseClean.mergedConflictGroups}, activityIds 冗余 ${preciseClean.redundantActivityIds}, 空组 ${preciseClean.removedGroups}`);
  console.log(`产物: ${PATHS.preciseRules}, ${PATHS.uniqueRules}, ${PATHS.merged}, ${PATHS.report}`);
}

main().catch(e => { console.error(e); process.exit(1); });

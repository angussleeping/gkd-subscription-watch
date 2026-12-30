// 订阅产物规则清洁：处理三类问题
// 1. 同一功能用不同写法重复出现，占用多条规则（组内重复、activityIds 冗余写法、跨组重复）
// 2. 已失效的规则（preKeys 指向组内不存在的规则、空选择器、空规则组）
// 3. 同一场景下多条规则同时命中导致误触（同元素重复点击、同元素多个坐标连点）
// 清洗保持保守：只合并行为等价或在数学上被完全覆盖的规则，不猜测 UI 文案。
import {
  groupRuleList,
  mergeRuleGroups,
  normalizeGroupName,
  ruleContentFingerprint,
} from './lib.mjs';

const POSITION_FIELD = 'position';

// 统计容器：所有清洗动作都会累加计数并保留少量样本，供报告展示
function createStats() {
  return {
    emptyRules: 0,            // 空选择器规则
    danglingPreKeys: 0,       // preKeys 悬空（永不触发）而删除的规则
    duplicateRules: 0,        // 组内完全重复而合并的规则
    positionVariants: 0,      // 同一元素多个点击坐标而合并的规则
    redundantActivityIds: 0,  // activityIds 完整名与简写重复
    crossGroupDuplicates: 0,  // 跨组重复规则
    removedGroups: 0,         // 清理后为空的规则组
    versionRules: 0,          // 带版本条件而删除的规则
    versionGroups: 0,         // 整组仅按版本条件生效而删除的组
    mergedDuplicateGroups: 0, // 选择器集合完全相同的重复组
    mergedConflictGroups: 0,  // 同范围同元素但动作不同的冲突组
    sampleVersion: [],
    sampleMergedDuplicate: [],
    sampleMergedConflict: [],
    mergedDuplicateList: [],
    mergedConflictList: [],
    sampleDuplicate: [],
    samplePosition: [],
    sampleDangling: [],
    sampleCrossGroup: [],
  };
}

// GKD 中 preKeys 允许单值或数组两种写法，统一成数组处理
function preKeyList(rule) {
  if (!rule || typeof rule !== 'object') return [];
  if (rule.preKeys === undefined || rule.preKeys === null) return [];
  return Array.isArray(rule.preKeys) ? rule.preKeys : [rule.preKeys];
}

// 选择器语义归一：压缩空白，并把 !(attr="value") 改写为等价的取反运算符，
// 使 `vid!="title"` 与 `!(vid="title")` 这类不同写法被视为同一个选择器。
const NEG_EQ = /!\(\s*([\w.]+)\s*=\s*("(?:[^"\\]|\\.)*")\)/g;
const NEG_NEQ = /!\(\s*([\w.]+)\s*!=\s*("(?:[^"\\]|\\.)*")\)/g;
function normalizeSelector(selector) {
  return String(selector)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(NEG_EQ, '$1!=$2')
    .replace(NEG_NEQ, '$1=$2');
}

// 规则签名：忽略 key/preKeys/名称/快照等元数据与 fastQuery 性能开关；
// activityIds 统一成完整类名，避免「完整名 / 简写」两种写法被当成两条规则。
// preKeys 处理：
//   exact - 组内比较，前置链必须完全一致（preKeys 不同的规则属于不同点击链，不能合并）
//   state - 跨组比较，只区分「有无前置」，且只处理无前置规则，避免破坏点击链
function ruleSig(rule, appId, { ignorePosition = true, preKeys = 'exact' } = {}) {
  if (typeof rule !== 'string' && (!rule || typeof rule !== 'object')) return ruleContentFingerprint(rule);
  const suffix = preKeys === 'exact'
    ? (preKeyList(rule).length
      ? `|pre:${[...preKeyList(rule)].sort((a, b) => a - b).join(',')}`
      : '|pre:')
    : `|pre:${preKeyList(rule).length ? 'has' : 'none'}`;
  if (typeof rule === 'string') return ruleContentFingerprint(normalizeSelector(rule)) + suffix;
  const copy = structuredClone(rule);
  delete copy.fastQuery;
  if (ignorePosition) delete copy[POSITION_FIELD];
  for (const field of ['matches', 'anyMatches', 'excludeMatches', 'excludeAllMatches']) {
    if (copy[field] === undefined) continue;
    copy[field] = (Array.isArray(copy[field]) ? copy[field] : [copy[field]]).map(normalizeSelector);
  }
  for (const field of ['activityIds', 'excludeActivityIds']) {
    if (!copy[field]) continue;
    const ids = [...new Set([].concat(copy[field]).map(id => normalizeActivityId(appId, id)))].sort();
    copy[field] = ids.length === 1 ? ids[0] : ids;
  }
  return ruleContentFingerprint(copy) + suffix;
}

function hasSelector(rule) {
  if (typeof rule === 'string') return rule.trim().length > 0;
  if (!rule || typeof rule !== 'object') return false;
  const count = value => (Array.isArray(value) ? value.length : value ? 1 : 0);
  return count(rule.matches) + count(rule.anyMatches) > 0;
}

function selectorStrings(rule) {
  if (typeof rule === 'string') return [rule];
  if (!rule || typeof rule !== 'object') return [];
  return [...[].concat(rule.matches || [], rule.anyMatches || [])].filter(Boolean);
}

function urlList(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function mergeUrlField(target, source, field) {
  if (typeof target !== 'object' || typeof source !== 'object') return;
  const merged = [...urlList(target[field])];
  for (const url of urlList(source[field])) if (!merged.includes(url)) merged.push(url);
  if (merged.length === 1) target[field] = merged[0];
  else if (merged.length > 1) target[field] = merged;
}

function maxRuleKey(rules) {
  let max = -1;
  for (const rule of rules) {
    if (rule && typeof rule === 'object' && typeof rule.key === 'number') max = Math.max(max, rule.key);
  }
  return max;
}

// 为需要被 preKeys 引用的保留规则分配组内唯一 key
function ensureKey(rule, counter) {
  if (typeof rule !== 'object' || !rule) return;
  if (typeof rule.key !== 'number') rule.key = counter.value++;
}

// activityId 规范化：GKD 中 `.X` 等价于 `${appId}.X`，比较前统一成完整类名
function normalizeActivityId(appId, id) {
  return id.startsWith('.') ? appId + id : id;
}

function activityIdSet(group, appId) {
  return new Set([].concat(group.activityIds || []).map(id => normalizeActivityId(appId, id)));
}

// 组内 activityIds 去重：简写与完整名并存时只保留简写（更短且等价）
function dedupeActivityIds(appId, group, stats) {
  for (const field of ['activityIds', 'excludeActivityIds']) {
    const ids = [].concat(group[field] || []);
    if (ids.length < 2) continue;
    const seen = new Set();
    const kept = [];
    for (const id of ids) {
      const full = normalizeActivityId(appId, id);
      if (seen.has(full)) { stats.redundantActivityIds++; continue; }
      // 完整名在前、简写在后时，保留简写：先记录完整名，遇到简写则替换
      const short = id.startsWith('.') ? id : (full.startsWith(appId + '.') ? full.slice(appId.length) : null);
      if (short) {
        const fullOfShort = normalizeActivityId(appId, short);
        if (kept.some(x => normalizeActivityId(appId, x) === fullOfShort && x.startsWith('.'))) {
          stats.redundantActivityIds++;
          continue;
        }
        const idx = kept.findIndex(x => !x.startsWith('.') && normalizeActivityId(appId, x) === fullOfShort);
        if (idx >= 0 && id.startsWith('.')) {
          kept[idx] = short; // 用简写替换已收录的完整名
          seen.add(full);
          stats.redundantActivityIds++;
          continue;
        }
      }
      seen.add(full);
      kept.push(id);
    }
    if (kept.length === 1) group[field] = kept[0];
    else if (kept.length > 1) group[field] = kept;
    else delete group[field];
  }
}

// 清理单个规则组：无效规则、悬空 preKeys、重复规则、位置变体，并修正 preKeys 引用
function cleanGroupRules(appId, group, stats) {
  let rules = groupRuleList(group).map(rule =>
    typeof rule === 'string' ? rule : structuredClone(rule));

  rules = rules.filter(rule => {
    const ok = hasSelector(rule);
    if (!ok) stats.emptyRules++;
    return ok;
  });

  // 版本条件判定规则：按用户要求统一删除，避免随应用升级长期失效或误判
  rules = rules.filter(rule => {
    if (typeof rule !== 'object' || !rule || (!rule.versionCode && !rule.versionName)) return true;
    stats.versionRules++;
    if (stats.sampleVersion.length < 10) {
      stats.sampleVersion.push(`${appId}/${group.name}: rule.${rule.key ?? '-'} versionCode=${JSON.stringify(rule.versionCode ?? '')} versionName=${JSON.stringify(rule.versionName ?? '')}`);
    }
    return false;
  });

  // 悬空 preKeys：GKD 要求前置规则真实存在，否则此规则永远不会触发
  let changed = true;
  while (changed) {
    changed = false;
    const keys = new Set(rules
      .filter(rule => rule && typeof rule === 'object' && typeof rule.key === 'number')
      .map(rule => rule.key));
    const kept = [];
    for (const rule of rules) {
      const pre = preKeyList(rule);
      if (typeof rule !== 'object' || !rule || !pre.length) {
        kept.push(rule);
        continue;
      }
      const valid = pre.filter(key => keys.has(key));
      if (!valid.length) {
        stats.danglingPreKeys++;
        if (stats.sampleDangling.length < 10) {
          stats.sampleDangling.push(`${appId}/${group.name}: preKeys [${pre.join(',')}] 不存在`);
        }
        changed = true;
        continue;
      }
      if (valid.length !== pre.length) {
        rule.preKeys = valid;
        stats.danglingPreKeys++;
        changed = true;
      }
      kept.push(rule);
    }
    rules = kept;
  }

  // 按「选择器 + 执行参数 + 前置链」聚类，识别重复规则与同一元素的多个点击坐标。
  // 合并后 preKeys 会被重映射，可能让原本不同链的规则变成同一条链，因此循环到稳定。
  let progressed = true;
  while (progressed) {
    progressed = false;

    const buckets = new Map();
    for (const rule of rules) {
      const sig = ruleSig(rule, appId, { ignorePosition: true, preKeys: 'exact' });
      if (!buckets.has(sig)) buckets.set(sig, []);
      buckets.get(sig).push(rule);
    }

    const counter = { value: maxRuleKey(rules) + 1 };
    const keyMap = new Map(); // 被删规则 key -> 保留规则 key
    const duplicates = [];

    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      // 同签名候选的前置链完全一致，直接保留数组中的第一条
      const keeper = list[0];
      const rest = list.slice(1);
      const posKey = rule => JSON.stringify(typeof rule === 'object' && rule ? rule.position ?? null : null);
      const samePosition = rest.every(rule => posKey(rule) === posKey(keeper));

      if (samePosition) {
        stats.duplicateRules += rest.length;
        if (stats.sampleDuplicate.length < 10) {
          stats.sampleDuplicate.push(`${appId}/${group.name}: ${selectorStrings(keeper)[0] || ''}`);
        }
      } else {
        stats.positionVariants += rest.length;
        if (stats.samplePosition.length < 10) {
          stats.samplePosition.push(`${appId}/${group.name}: ${selectorStrings(keeper)[0] || ''}`);
        }
      }

      // 合并可选字段：快照与示例并集
      for (const rule of rest) {
        if (typeof keeper === 'object' && keeper && typeof rule === 'object' && rule) {
          mergeUrlField(keeper, rule, 'snapshotUrls');
          mergeUrlField(keeper, rule, 'exampleUrls');
        }
        duplicates.push({ deleted: rule, keeper });
      }
    }

    // 被删规则的 key 若仍被同组其他规则引用，需要重定向到保留规则
    const referenced = new Set();
    for (const rule of rules) {
      for (const key of preKeyList(rule)) referenced.add(key);
    }
    for (const { deleted, keeper } of duplicates) {
      if (typeof deleted !== 'object' || !deleted || typeof deleted.key !== 'number') continue;
      if (!referenced.has(deleted.key)) continue;
      ensureKey(keeper, counter);
      if (typeof keeper.key === 'number') keyMap.set(deleted.key, keeper.key);
    }

    const removed = new Set(duplicates.map(item => item.deleted));
    if (!removed.size) break;

    rules = rules.filter(rule => !removed.has(rule));
    for (const rule of rules) {
      const pre = preKeyList(rule);
      if (!pre.length) continue;
      const mapped = [...new Set(pre.map(key => keyMap.get(key) ?? key))]
        .filter(key => key !== rule.key);
      if (mapped.length) rule.preKeys = mapped;
      else delete rule.preKeys;
    }
    progressed = true;
  }

  if (rules.length === 1) group.rules = rules[0];
  else group.rules = rules;
  return rules.length;
}

// 按 preKeys 把组内规则连成点击链：多步点击（点关闭→选择原因→确认）必须整条链一起处理
function chainClusters(appId, group) {
  const rules = groupRuleList(group);
  const indexOfKey = new Map();
  rules.forEach((rule, index) => {
    if (rule && typeof rule === 'object' && typeof rule.key === 'number') indexOfKey.set(rule.key, index);
  });
  const parent = rules.map((_, index) => index);
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  rules.forEach((rule, index) => {
    for (const key of preKeyList(rule)) {
      const target = indexOfKey.get(key);
      if (target !== undefined) union(index, target);
    }
  });
  const clusters = new Map();
  rules.forEach((rule, index) => {
    const root = find(index);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(rule);
  });
  return [...clusters.values()].map(cluster => ({
    rules: cluster,
    // 链签名只包含链内规则的选择器与执行参数，不含 key 编号，便于跨组识别同一条点击链
    sigs: cluster.map(rule => ruleSig(rule, appId, { ignorePosition: true, preKeys: 'none' })).sort(),
    keys: new Set(cluster
      .filter(rule => rule && typeof rule === 'object' && typeof rule.key === 'number')
      .map(rule => rule.key)),
  }));
}

// 跨组重复规则：同应用内两个启用组存在完全相同的点击链（含单条规则）且界面范围一致，
// 同一场景下会重复点击同一元素，删除后出现的重复链。
function dedupeAcrossGroups(appId, groups, stats) {
  const enabled = groups.filter(group => group.enable !== false && !group.scopeKeys);
  const firstOwner = new Map(); // 链签名 -> 首次出现的组
  const toRemove = new Set();   // 需要删除的规则引用

  for (const group of enabled) {
    for (const cluster of chainClusters(appId, group)) {
      const activities = [...activityIdSet(group, appId)].sort().join(',');
      const sigKey = `${activities}#${cluster.sigs.join('|')}`;
      const owner = firstOwner.get(sigKey);
      if (!owner) { firstOwner.set(sigKey, group); continue; }
      if (owner === group) continue;
      // 只在界面范围完全一致时删除，避免丢失覆盖
      const a = activityIdSet(owner, appId);
      const b = activityIdSet(group, appId);
      if (a.size !== b.size || [...a].some(id => !b.has(id))) continue;
      // 链外规则引用链内 key 时不能删，否则会破坏其它点击链
      const outsideRefs = groupRuleList(group).some(rule =>
        !cluster.rules.includes(rule) && preKeyList(rule).some(key => cluster.keys.has(key)));
      if (outsideRefs) continue;
      for (const rule of cluster.rules) toRemove.add(rule);
      stats.crossGroupDuplicates += cluster.rules.length;
      if (stats.sampleCrossGroup.length < 10) {
        stats.sampleCrossGroup.push(`${appId}: ${owner.name} ↔ ${group.name}（${selectorStrings(cluster.rules[0])[0] || ''}）`);
      }
    }
  }

  for (const group of groups) {
    const rules = groupRuleList(group);
    if (!rules.some(rule => toRemove.has(rule))) continue;
    const kept = rules.filter(rule => !toRemove.has(rule));
    if (kept.length === 1) group.rules = kept[0];
    else group.rules = kept;
  }
}

// 选择器集合使用语义归一后的字符串，`vid!="x"` 与 `!(vid="x")` 视为同一个
function selectorSignatureSet(group) {
  const set = new Set();
  for (const rule of groupRuleList(group)) for (const selector of selectorStrings(rule)) set.add(normalizeSelector(selector));
  return set;
}

function actionOf(rule) {
  return typeof rule === 'object' && rule ? (rule.action || 'click') : 'click';
}

// 组名归一 + 二元组 Dice 相似度：只合并命名高度相近（同一场景的不同分类叫法）的组
function groupNameKey(name) {
  return normalizeGroupName(name).replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
}

function diceSimilarity(a, b) {
  if (a === b) return 1;
  const bigrams = text => {
    const set = new Set();
    for (let i = 0; i < text.length - 1; i++) set.add(text.slice(i, i + 2));
    if (!set.size) set.add(text);
    return set;
  };
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const item of A) if (B.has(item)) inter++;
  return (2 * inter) / (A.size + B.size);
}

function nameRelated(a, b) {
  const ka = groupNameKey(a);
  const kb = groupNameKey(b);
  if (!ka || !kb) return false;
  if (ka === kb || ka.includes(kb) || kb.includes(ka)) return true;
  return diceSimilarity(ka, kb) >= 0.6;
}

// 合并两组的界面范围：保留原写法，只追加另一组独有的 activityId
function mergeActivityIds(keeper, dropped, appId) {
  const seen = new Set([].concat(keeper.activityIds || []).map(id => normalizeActivityId(appId, id)));
  const out = [].concat(keeper.activityIds || []);
  for (const id of [].concat(dropped.activityIds || [])) {
    const norm = normalizeActivityId(appId, id);
    if (!seen.has(norm)) { seen.add(norm); out.push(id); }
  }
  if (out.length === 1) keeper.activityIds = out[0];
  else if (out.length > 1) keeper.activityIds = out;
  else delete keeper.activityIds;
}

// 同应用两个组：选择器集合完全相同（重复）或同元素动作不同（冲突）时合并为一个组。
// 至少一组启用即合并；重复组合并要求界面范围完全一致，冲突组合允许范围有交集，合并后取并集。
function mergeEquivalentGroups(appId, groups, stats) {
  let duplicates = 0;
  let conflicts = 0;
  const removed = new Set();
  const candidates = groups;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      if (removed.has(a) || removed.has(b)) continue;
      if (a.enable === false && b.enable === false) continue;
      if (!nameRelated(a.name, b.name)) continue;
      const actA = activityIdSet(a, appId);
      const actB = activityIdSet(b, appId);
      const sameActivity = actA.size === actB.size && [...actA].every(id => actB.has(id));
      const actOverlap = !actA.size || !actB.size || [...actA].some(id => actB.has(id));

      const selA = selectorSignatureSet(a);
      const selB = selectorSignatureSet(b);
      if (!selA.size || !selB.size) continue;
      let inter = 0;
      for (const sel of selA) if (selB.has(sel)) inter++;
      const union = selA.size + selB.size - inter;
      const jaccard = union ? inter / union : 0;

      const actionsA = new Set(groupRuleList(a).map(actionOf));
      const actionsB = new Set(groupRuleList(b).map(actionOf));
      const actionDiff = [...actionsA].some(x => !actionsB.has(x)) || [...actionsB].some(x => !actionsA.has(x));

      const isDuplicate = jaccard >= 0.99 && sameActivity;
      const isConflict = !isDuplicate && inter > 0 && actionDiff && actOverlap;
      if (!isDuplicate && !isConflict) continue;

      const [keeper, dropped] = groupRuleList(a).length >= groupRuleList(b).length ? [a, b] : [b, a];
      const keepRulesBefore = groupRuleList(keeper).length;
      const mergedRulesBefore = groupRuleList(dropped).length;
      keeper.rules = mergeRuleGroups([keeper, dropped]);
      mergeActivityIds(keeper, dropped, appId);
      mergeUrlField(keeper, dropped, 'snapshotUrls');
      mergeUrlField(keeper, dropped, 'exampleUrls');
      keeper.enable = true;
      // 合并后可能出现新的组内重复（不同组里同一元素的两种写法），再清洁一次
      cleanGroupRules(appId, keeper, stats);
      removed.add(dropped);

      if (isDuplicate) {
        duplicates++;
        const entry = { app: appId, keep: keeper.name, merged: dropped.name, keepRules: keepRulesBefore, mergedRules: mergedRulesBefore };
        stats.mergedDuplicateList.push(entry);
        if (stats.sampleMergedDuplicate.length < 10) stats.sampleMergedDuplicate.push(`${appId}: ${dropped.name} → ${keeper.name}`);
      } else {
        conflicts++;
        const entry = { app: appId, keep: keeper.name, merged: dropped.name, keepRules: keepRulesBefore, mergedRules: mergedRulesBefore };
        stats.mergedConflictList.push(entry);
        if (stats.sampleMergedConflict.length < 10) stats.sampleMergedConflict.push(`${appId}: ${dropped.name} → ${keeper.name}`);
      }
    }
  }

  stats.mergedDuplicateGroups += duplicates;
  stats.mergedConflictGroups += conflicts;
  return groups.filter(group => !removed.has(group));
}

// 合并后可能出现同名组，追加序号保证组名唯一
function dedupeGroupNames(groups) {
  const seen = new Map();
  for (const group of groups) {
    const name = String(group.name || '');
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    if (count > 1) group.name = `${name} (${count})`;
  }
}

// 合并后同一组内可能出现同名规则，GKD 要求规则名唯一，重名时追加未被占用的序号
function dedupeRuleNames(group) {
  const rules = groupRuleList(group);
  const used = new Set();
  for (const rule of rules) if (typeof rule === 'object' && rule && rule.name) used.add(rule.name);
  const seen = new Set();
  for (const rule of rules) {
    if (typeof rule !== 'object' || !rule || !rule.name) continue;
    if (!seen.has(rule.name)) { seen.add(rule.name); continue; }
    let index = 2;
    let candidate = `${rule.name} (${index})`;
    while (used.has(candidate)) candidate = `${rule.name} (${++index})`;
    rule.name = candidate;
    used.add(candidate);
    seen.add(candidate);
  }
}

// 主入口：对某个产物的 apps 数组做原地清理，返回统计
export function cleanApps(apps, options = {}) {
  const stats = createStats();
  for (const app of apps) {
    const versionGroups = new Set();
    for (const group of app.groups) {
      // 组级版本条件：整组只在特定版本生效，按用户要求删除
      if (group.versionCode || group.versionName) {
        stats.versionGroups++;
        if (stats.sampleVersion.length < 10) {
          stats.sampleVersion.push(`${app.id}/${group.name}: 组级条件 versionCode=${JSON.stringify(group.versionCode ?? '')} versionName=${JSON.stringify(group.versionName ?? '')}`);
        }
        versionGroups.add(group);
        continue;
      }
      dedupeActivityIds(app.id, group, stats);
      cleanGroupRules(app.id, group, stats);
    }
    if (versionGroups.size) app.groups = app.groups.filter(group => !versionGroups.has(group));

    // 先合并重复/冲突组（多轮直到没有新的可合并组），再清理跨组重复规则，最后统一处理同名与空组
    if (options.mergeGroups !== false) {
      for (let round = 0; round < 10; round++) {
        const size = app.groups.length;
        app.groups = mergeEquivalentGroups(app.id, app.groups, stats);
        if (app.groups.length === size) break;
      }
    }
    if (options.crossGroup !== false) dedupeAcrossGroups(app.id, app.groups, stats);
    dedupeGroupNames(app.groups);
    for (const group of app.groups) dedupeRuleNames(group);

    // 清理后没有任何规则的组没有意义；带 desc 的说明组是上游用来展示版本信息的入口，保留
    app.groups = app.groups.filter(group => {
      const count = groupRuleList(group).length;
      if (!count && !group.desc) { stats.removedGroups++; return false; }
      return true;
    });
  }
  return stats;
}

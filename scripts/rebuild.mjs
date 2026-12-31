// 离线重建：读取 dist 现有产物，应用规则清洁后写回，不重新抓取上游。
// 用于把已发布的订阅就地清理（去重复、去失效、防误触），版本号随 RELEASE_VERSION 升一档。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSON5 from 'json5';
import { PATHS, RELEASE_VERSION, subscriptionVersion } from './config.mjs';
import { cleanApps } from './cleanup.mjs';
import { applyDefaultDisabledGroups } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = rel => path.join(ROOT, rel);

const outputs = [
  { rules: PATHS.preciseRules, version: PATHS.preciseVersion },
  { rules: PATHS.uniqueRules, version: PATHS.uniqueVersion },
  { rules: PATHS.merged, version: null },
];

const version = subscriptionVersion(RELEASE_VERSION);
const mergeRecords = {};
for (const output of outputs) {
  const sub = JSON5.parse(fs.readFileSync(p(output.rules), 'utf8'));
  const before = {
    apps: sub.apps.length,
    groups: sub.apps.reduce((sum, app) => sum + app.groups.length, 0),
    rules: sub.apps.reduce((sum, app) => sum + app.groups.reduce((count, group) =>
      count + (Array.isArray(group.rules) ? group.rules.length : group.rules ? 1 : 0), 0), 0),
  };
  const stats = cleanApps(sub.apps);
  const defaultOff = applyDefaultDisabledGroups(sub.apps);
  sub.version = version;
  fs.writeFileSync(p(output.rules), JSON.stringify(sub), 'utf8');
  if (output.version) fs.writeFileSync(p(output.version), JSON.stringify({ id: sub.id, version }), 'utf8');

  const after = {
    groups: sub.apps.reduce((sum, app) => sum + app.groups.length, 0),
    rules: sub.apps.reduce((sum, app) => sum + app.groups.reduce((count, group) =>
      count + (Array.isArray(group.rules) ? group.rules.length : group.rules ? 1 : 0), 0), 0),
  };
  console.log(`${output.rules}: 规则组 ${before.groups} → ${after.groups}，规则 ${before.rules} → ${after.rules}`);
  console.log(`  重复规则 ${stats.duplicateRules + stats.positionVariants}，悬空 preKeys ${stats.danglingPreKeys}，跨组重复链 ${stats.crossGroupDuplicates}，版本条件 ${stats.versionRules + stats.versionGroups}，重复组合并 ${stats.mergedDuplicateGroups}，冲突组合并 ${stats.mergedConflictGroups}，activityIds 冗余 ${stats.redundantActivityIds}，空组 ${stats.removedGroups}，默认关闭 ${defaultOff}`);
  mergeRecords[output.rules] = {
    duplicate: stats.mergedDuplicateList,
    conflict: stats.mergedConflictList,
    versionRules: stats.sampleVersion,
    duplicatedRules: stats.duplicateRules,
    danglingPreKeys: stats.danglingPreKeys,
    crossGroup: stats.crossGroupDuplicates,
    defaultOff,
  };
}

const mergeFile = `reports/merge-v${RELEASE_VERSION}.json`;
fs.writeFileSync(p(mergeFile), JSON.stringify(mergeRecords, null, 1), 'utf8');
console.log(`\n已写入版本 ${RELEASE_VERSION}（订阅 version ${version}）`);
console.log(`合并清单: ${mergeFile}`);

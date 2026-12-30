import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consolidateGroups,
  applyDefaultDisabledGroups,
  disableRedundantWeixinGroups,
  injectSmzdmRules,
  groupBehaviorFingerprint,
  groupFingerprint,
  groupScopeFingerprint,
  normalizeOutputGroups,
  parseSubscription,
  removeUnwantedGroups,
  ruleContentFingerprint,
} from './lib.mjs';
import { buildPrecise } from './precise.mjs';
import { cleanApps } from './cleanup.mjs';

const snapshots = ['https://i.gkd.li/i/12345678'];

function parsed(app) {
  return parseSubscription(JSON.stringify({ id: 1, name: 'test', version: 1, apps: [app] }));
}

function appWithGroup(group, enable = true) {
  return { id: 'com.example.app', name: 'Example', enable, groups: [group] };
}

test('规则指纹忽略展示元数据但保留完整行为字段', () => {
  const group = {
    key: 1,
    name: '开屏广告',
    activityIds: ['.MainActivity'],
    rules: [{
      key: 0,
      matches: ['[text="跳过"]'],
      preKeys: [],
      position: { left: 0 },
      matchDelay: 100,
    }],
  };
  const renamed = {
    ...group,
    name: '重命名',
    snapshotUrls: snapshots,
    rules: [{ ...group.rules[0], name: '规则别名', snapshotUrls: snapshots }],
  };
  assert.equal(groupFingerprint(group), groupFingerprint(renamed));

  const variants = [
    { ...group, matchTime: 2000 },
    { ...group, rules: [{ ...group.rules[0], preKeys: [1] }] },
    { ...group, rules: [{ ...group.rules[0], position: { left: 1 } }] },
    { ...group, rules: [{ ...group.rules[0], key: 2 }] },
  ];
  for (const variant of variants) assert.notEqual(groupFingerprint(group), groupFingerprint(variant));
});

test('组级适用范围指纹独立于规则内容', () => {
  const group = { name: '广告', activityIds: ['.Main'], matchTime: 1000, rules: [{ matches: ['A'] }] };
  assert.equal(groupScopeFingerprint(group), groupScopeFingerprint({
    ...group,
    name: '另一个名称',
    rules: [{ matches: ['B'] }],
  }));
  assert.notEqual(groupScopeFingerprint(group), groupScopeFingerprint({ ...group, matchTime: 2000 }));
  assert.notEqual(groupScopeFingerprint(group), groupScopeFingerprint({ ...group, activityIds: ['.Other'] }));
});

test('输出组 key 为连续整数且组名在应用内唯一', () => {
  const apps = normalizeOutputGroups([{
    id: 'com.example.app',
    groups: [
      { key: 'old-1', name: '广告', rules: [{ name: '规则', matches: ['A'] }, { name: '规则', matches: ['B'] }] },
      { key: 'old-2', name: '广告' },
      { key: 'old-3', name: '其他' },
    ],
  }]);
  assert.deepEqual(apps[0].groups.map(group => group.key), [1, 2, 3]);
  assert.deepEqual(apps[0].groups.map(group => group.name), ['广告', '广告 (2)', '其他']);
  assert.deepEqual(apps[0].groups[0].rules.map(rule => rule.name), ['规则', '规则 (2)']);
});

test('精准去重仅合并同快照且组级配置兼容的规则', () => {
  const a = parsed(appWithGroup({
    key: 1,
    name: '开屏广告',
    activityIds: ['.Main'],
    snapshotUrls: snapshots,
    rules: [{ matches: ['A'] }],
  }));
  const b = parsed(appWithGroup({
    key: 2,
    name: '开屏广告',
    activityIds: ['.Main'],
    snapshotUrls: snapshots,
    rules: [{ matches: ['B'] }],
  }));
  const result = buildPrecise({ a, b }, [{ key: 'a', score: 90 }, { key: 'b', score: 80 }]);
  assert.equal(result.apps[0].groups.length, 1);
  assert.equal(result.apps[0].groups[0].rules.length, 2);
  assert.equal(result.dedupCount, 1);
});

test('组级配置不同的同快照规则不会被拼接', () => {
  const makeApp = matchRoot => appWithGroup({
    key: 1,
    name: '开屏广告',
    activityIds: ['.Main'],
    matchRoot,
    snapshotUrls: snapshots,
    rules: [{ matches: [matchRoot ? 'A' : 'B'] }],
  });
  const result = buildPrecise(
    { a: parsed(makeApp(true)), b: parsed(makeApp(false)) },
    [{ key: 'a', score: 90 }, { key: 'b', score: 80 }],
  );
  assert.equal(result.apps[0].groups.length, 2);
  assert.equal(result.apps[0].groups.flatMap(group => group.rules).length, 2);
});

test('同名组二次合并会重新编号冲突的规则 key 并修正 preKeys', () => {
  const makeApp = selector => appWithGroup({
    key: 1,
    name: '开屏广告',
    snapshotUrls: snapshots,
    rules: [
      { key: 0, matches: [selector] },
      { key: 1, preKeys: [0], matches: [`${selector} > [text="关闭"]`] },
    ],
  });
  const result = buildPrecise(
    { a: parsed(makeApp('A')), b: parsed(makeApp('B')) },
    [{ key: 'a', score: 90 }, { key: 'b', score: 80 }],
  );
  const group = result.apps[0].groups[0];
  assert.equal(result.apps[0].groups.length, 1);
  assert.equal(result.consolidatedCount, 1);
  assert.equal(group.rules.length, 4);
  const keys = group.rules.map(rule => rule.key);
  assert.equal(new Set(keys).size, keys.length, '规则 key 必须组内唯一');
  const keySet = new Set(keys);
  for (const rule of group.rules) {
    for (const preKey of rule.preKeys || []) assert.ok(keySet.has(preKey), `preKeys 引用 ${preKey} 不存在`);
  }
});

test('规则内容指纹忽略 key 与展示元数据但保留选择器', () => {
  const a = { key: 0, name: '别名', matches: ['A'], preKeys: [3], snapshotUrls: snapshots };
  const b = { key: 9, matches: ['A'], preKeys: [7] };
  const c = { key: 0, matches: ['B'] };
  assert.equal(ruleContentFingerprint(a), ruleContentFingerprint(b));
  assert.notEqual(ruleContentFingerprint(a), ruleContentFingerprint(c));
});

test('同名组合并会并集适用范围并在任一启用时启用', () => {
  const apps = [
    {
      id: 'com.example.app',
      name: 'Example',
      enable: true,
      groups: [
        { key: 1, name: '广告', enable: false, activityIds: ['.A'], rules: [{ key: 0, matches: ['X'] }] },
        { key: 2, name: '广告 (2)', enable: true, activityIds: '.B', rules: [{ key: 0, matches: ['Y'] }] },
      ],
    },
  ];
  const { apps: out, removedGroups } = consolidateGroups(apps);
  assert.equal(removedGroups, 1);
  assert.equal(out[0].groups.length, 1);
  const group = out[0].groups[0];
  assert.equal(group.name, '广告');
  assert.equal(group.enable, true);
  assert.deepEqual(group.activityIds, ['.A', '.B']);
  assert.equal(group.rules.length, 2);
});

test('组级行为配置不同的同名组不会被合并', () => {
  const make = matchRoot => ({
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [{ key: 1, name: '广告', matchRoot, rules: [{ matches: ['X'] }] }],
  });
  assert.notEqual(groupBehaviorFingerprint(make(true).groups[0]), groupBehaviorFingerprint(make(false).groups[0]));
  const apps = [
    {
      id: 'com.example.app',
      name: 'Example',
      enable: true,
      groups: [
        { key: 1, name: '广告', matchRoot: true, rules: [{ matches: ['X'] }] },
        { key: 2, name: '广告 (2)', matchRoot: false, rules: [{ matches: ['Y'] }] },
      ],
    },
  ];
  const { apps: out, removedGroups } = consolidateGroups(apps);
  assert.equal(removedGroups, 0);
  assert.equal(out[0].groups.length, 2);
});


test('精准去重保留上游应用禁用状态', () => {
  const sub = parsed(appWithGroup({ key: 1, name: '广告', rules: [{ matches: ['A'] }] }, false));
  const result = buildPrecise({ a: sub }, [{ key: 'a', score: 90 }]);
  assert.equal(result.apps[0].groups[0].enable, false);
});

test('什么值得买补充规则注入：开屏跳过启用、贴图广告默认关闭且幂等', () => {
  const apps = [{ id: 'com.smzdm.client.android', name: '什么值得买', enable: true, groups: [] }];
  assert.equal(injectSmzdmRules(apps), 2);
  const splash = apps[0].groups.find(g => g.name.includes('开屏广告-跳过'));
  const sticker = apps[0].groups.find(g => g.name.includes('首页贴图广告'));
  assert.ok(splash, '开屏规则应注入');
  assert.equal(splash.enable, true, '开屏规则应默认启用');
  assert.equal(splash.activityIds, 'com.smzdm.client.android.app.WelComeActivity');
  assert.ok(JSON.stringify(splash.rules).includes('tv_skip'), '应包含 tv_skip 选择器');
  assert.ok(sticker, '贴图广告规则应注入');
  assert.equal(sticker.enable, false, '贴图广告规则默认关闭以防误触');
  assert.equal(injectSmzdmRules(apps), 0, '重复注入应幂等');
  assert.equal(apps[0].groups.length, 2, '不应重复添加');
});

test('什么值得买缺失时自动创建应用条目', () => {
  const apps = [];
  injectSmzdmRules(apps);
  assert.equal(apps.length, 1);
  assert.equal(apps[0].id, 'com.smzdm.client.android');
  assert.equal(apps[0].groups.length, 2);
});

test('微信冗余组默认关闭且幂等，不影响其他应用与规则数据', () => {
  const redundant = '功能类-开启青少年模式后的每日验证';
  const makeApps = () => [
    {
      id: 'com.tencent.mm',
      name: '微信',
      groups: [
        { key: 1, name: redundant, enable: true, rules: [{ key: 0, matches: ['A'] }] },
        { key: 2, name: '功能类-朋友圈广告', enable: true, rules: [{ key: 0, matches: ['B'] }] },
      ],
    },
    {
      id: 'com.example.other',
      name: '其他',
      groups: [{ key: 1, name: redundant, enable: true, rules: [{ key: 0, matches: ['C'] }] }],
    },
  ];
  const apps = makeApps();
  assert.equal(disableRedundantWeixinGroups(apps), 1);
  assert.equal(apps[0].groups[0].enable, false); // 冗余组被关闭
  assert.equal(apps[0].groups[1].enable, true);  // 正常微信组不受影响
  assert.equal(apps[1].groups[0].enable, true);  // 其他应用的同名组不受影响
  assert.equal(apps[0].groups[0].rules.length, 1); // 规则数据保留
  assert.equal(disableRedundantWeixinGroups(apps), 0); // 幂等：再次调用无变化
});

test('用户指定移除的应用商店跳升级/通话免提/京东下单跳首页规则组被整组删除且幂等', () => {
  const apps = [
    {
      id: 'com.xiaomi.market', name: '小米应用商店', enable: true, groups: [
        { key: 1, name: '功能类-启动后自动打开更新页面', enable: true, rules: [{ key: 0, matches: ['A'] }] },
        { key: 2, name: '功能类-首次打开直接进入应用升级页面', enable: true, rules: [{ key: 0, matches: ['B'] }] },
        { key: 3, name: '功能类-忽略升级', enable: true, rules: [{ key: 0, matches: ['C'] }] }, // 保留
      ],
    },
    {
      id: 'com.android.incallui', name: '电话', enable: true, groups: [
        { key: 4, name: '功能类-通话时自动开[免提]', enable: true, rules: [{ key: 0, matches: ['D'] }] },
        { key: 5, name: '功能类-接通话时自动[录音]', enable: true, rules: [{ key: 0, matches: ['E'] }] }, // 保留
      ],
    },
    {
      id: 'com.tencent.mm', name: '微信', enable: true, groups: [
        { key: 6, name: '功能类-语音通话时自动开[扬声器]', enable: true, rules: [{ key: 0, matches: ['F'] }] },
        { key: 7, name: '功能类-朋友圈广告', enable: true, rules: [{ key: 0, matches: ['G'] }] }, // 保留
      ],
    },
    {
      id: 'com.jingdong.app.mall', name: '京东', enable: true, groups: [
        { key: 8, name: '功能类-支付订单后点击[完成/回首页]', enable: true, rules: [{ key: 0, matches: ['H'] }] },
        { key: 9, name: '功能类-支付订单后跳过开通[刷脸支付]', enable: true, rules: [{ key: 0, matches: ['I'] }] }, // 保留
      ],
    },
    {
      id: 'com.example.other', name: '其他应用', enable: true, groups: [
        { key: 10, name: '功能类-启动后自动打开更新页面', enable: true, rules: [{ key: 0, matches: ['J'] }] }, // 其他应用同名组不受影响
      ],
    },
  ];

  assert.equal(removeUnwantedGroups(apps), 5);
  assert.deepEqual(apps[0].groups.map(g => g.name), ['功能类-忽略升级']);
  assert.deepEqual(apps[1].groups.map(g => g.name), ['功能类-接通话时自动[录音]']);
  assert.deepEqual(apps[2].groups.map(g => g.name), ['功能类-朋友圈广告']);
  assert.deepEqual(apps[3].groups.map(g => g.name), ['功能类-支付订单后跳过开通[刷脸支付]']);
  assert.equal(apps[4].groups.length, 1);
  assert.equal(removeUnwantedGroups(apps), 0); // 幂等
});

test('用户指定移除规则组兼容全角括号与末尾版本后缀', () => {
  const apps = [{
    id: 'com.android.incallui', name: '电话', enable: true, groups: [
      { key: 1, name: '功能类-通话时自动开［免提］', enable: true, rules: [{ key: 0, matches: ['A'] }] },
      { key: 2, name: '功能类-语音通话时自动开（扬声器） (2)', enable: true, rules: [{ key: 0, matches: ['B'] }] },
    ],
  }];
  // 全角方括号在 incallui 目标内应被归一化匹配；全角圆括号同理但属于微信目标，此处电话应用不误删
  assert.equal(removeUnwantedGroups(apps), 1);
  assert.equal(apps[0].groups.length, 1);
});

test('规则清洁合并仅 activityIds 简写与完整写法不同的重复规则', () => {
  const apps = [{
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [{
      key: 1,
      name: '广告',
      activityIds: '.Main',
      rules: [
        { key: 0, matches: ['A'], activityIds: '.Main' },
        { key: 1, matches: ['A'], activityIds: 'com.example.app.Main', fastQuery: true },
      ],
    }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.duplicateRules, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 1);
});

test('规则清洁保留 preKeys 串联的多点点击链', () => {
  const chain = {
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [{
      key: 1,
      name: '开屏广告',
      rules: [
        { key: 10, matches: ['[vid="ad"]'], position: { left: 'width * 0.8', top: 'width * 0.1' } },
        { key: 11, matches: ['[vid="ad"]'], preKeys: [10], position: { left: 'width * 0.8', top: 'width * 0.15' } },
        { key: 12, matches: ['[vid="ad"]'], preKeys: [11], position: { left: 'width * 0.8', top: 'width * 0.2' } },
      ],
    }],
  };
  cleanApps([chain]);
  const rules = chain.groups[0].rules;
  assert.equal(rules.length, 3);
  assert.deepEqual(rules.map(rule => rule.key), [10, 11, 12]);
});

test('规则清洁删除 preKeys 指向不存在规则的失效规则', () => {
  const apps = [{
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [{
      key: 1,
      name: '广告',
      rules: [
        { key: 0, matches: ['A'] },
        { key: 1, matches: ['B'], preKeys: [99] },
      ],
    }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.danglingPreKeys, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 1);
});

test('规则清洁删除同应用下重复的跨组点击链', () => {
  const apps = [{
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [
      { key: 1, name: '开屏广告', enable: true, activityIds: '.Main', rules: [{ key: 0, matches: ['A'] }] },
      { key: 2, name: '其他提示', enable: true, activityIds: '.Main', rules: [{ key: 0, matches: ['A'] }] },
    ],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.crossGroupDuplicates, 1);
  assert.equal(apps[0].groups.length, 1);
});

test('规则清洁去掉组级 activityIds 的简写与完整名重复写法', () => {
  const apps = [{
    id: 'com.example.app',
    name: 'Example',
    enable: true,
    groups: [{
      key: 1,
      name: '广告',
      activityIds: ['.Main', 'com.example.app.Main', '.Other'],
      rules: [{ key: 0, matches: ['A'] }],
    }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.redundantActivityIds, 1);
  assert.deepEqual(apps[0].groups[0].activityIds, ['.Main', '.Other']);
});

test('小米应用商店升级相关规则默认关闭', () => {
  const apps = [{
    id: 'com.xiaomi.market',
    name: '小米应用商店',
    enable: true,
    groups: [
      { key: 1, name: '功能类-自动点击[查看全部升级]', enable: true, rules: [{ key: 0, matches: ['A'] }] },
      { key: 2, name: '功能类-忽略升级', enable: true, rules: [{ key: 0, matches: ['B'] }] },
      { key: 3, name: '全屏广告-忽略升级', enable: true, rules: [{ key: 0, matches: ['C'] }] },
      { key: 4, name: '功能类-自动安装应用', enable: true, rules: [{ key: 0, matches: ['D'] }] },
    ],
  }];
  assert.equal(applyDefaultDisabledGroups(apps), 3);
  const byName = Object.fromEntries(apps[0].groups.map(g => [g.name, g.enable]));
  assert.equal(byName['功能类-自动点击[查看全部升级]'], false);
  assert.equal(byName['功能类-忽略升级'], false);
  assert.equal(byName['全屏广告-忽略升级'], false);
  assert.equal(byName['功能类-自动安装应用'], true);
  // 幂等：已关闭的组不会重复计数
  assert.equal(applyDefaultDisabledGroups(apps), 0);
});

test('默认关闭配置兼容组名序号后缀', () => {
  const apps = [{ id: 'com.xiaomi.market', groups: [{ key: 1, name: '功能类-忽略升级 (2)', enable: true, rules: [{ key: 0, matches: ['B'] }] }] }];
  assert.equal(applyDefaultDisabledGroups(apps), 1);
  assert.equal(apps[0].groups[0].enable, false);
});

test('规则清洁修复单值 preKeys 的悬空引用', () => {
  const apps = [{
    id: 'com.example.app',
    enable: true,
    groups: [{ key: 1, name: '广告', rules: [
      { key: 0, matches: ['A'] },
      { key: 5, matches: ['B'], preKeys: 4 },
    ] }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.danglingPreKeys, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 1);
});

test('规则清洁删除带版本条件的规则', () => {
  const apps = [{
    id: 'com.example.app',
    enable: true,
    groups: [{ key: 1, name: 'VIP', rules: [
      { key: 0, matches: ['A'] },
      { key: 1, matches: ['B'], versionCode: { minimum: 100191030 } },
    ] }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.versionRules, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 1);
});

test('规则清洁把语义等价的选择器写法合并为一条', () => {
  const apps = [{
    id: 'com.example.app',
    enable: true,
    groups: [{ key: 1, name: '开屏广告', activityIds: '.Main', rules: [
      { key: 0, matches: ['TextView[vid!="title"]'] },
      { key: 1, matches: ['TextView[!(vid="title")]'] },
    ] }],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.duplicateRules, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 1);
});

test('规则清洁合并选择器完全相同的重复组', () => {
  const apps = [{
    id: 'com.example.app',
    enable: true,
    groups: [
      { key: 1, name: '全屏广告', enable: true, activityIds: '.Main', rules: [{ key: 0, matches: ['A'] }] },
      { key: 2, name: '全屏广告-弹窗广告', enable: true, activityIds: '.Main', rules: [{ key: 0, matches: ['A'], name: '关闭' }] },
    ],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.mergedDuplicateGroups, 1);
  assert.equal(apps[0].groups.length, 1);
});

test('规则清洁合并同元素动作不同的冲突组且保留两套动作', () => {
  const apps = [{
    id: 'com.example.app',
    enable: true,
    groups: [
      { key: 1, name: '全屏广告', enable: true, activityIds: '.Main', rules: [{ key: 0, matches: ['A'], action: 'click' }] },
      { key: 2, name: '全屏广告-弹窗广告', enable: true, activityIds: '.Main', rules: [
        { key: 0, matches: ['A'], action: 'back' },
        { key: 1, matches: ['B'], action: 'back' },
      ] },
    ],
  }];
  const stats = cleanApps(apps);
  assert.equal(stats.mergedConflictGroups, 1);
  const rules = apps[0].groups[0].rules;
  assert.equal(Array.isArray(rules) ? rules.length : 1, 3);
});

# GKD 全站动态订阅检测报告

生成时间：2026-12-31T01:28:02.295Z
版本：v3.1（订阅 version 33010000）

## 一、本周源发现与自动降级

扫描 GitHub 仓库 **230** 个，社区名单种子 5 个，仓库级初筛 160 个，规则文件校验通过 13 个，最终纳入 **13** 个活跃源。

本周未发现符合门槛的新源。

## 二、活跃订阅状态

| 订阅 | ID | 版本 | 应用数 | 规则组 | 启用组 | 规则条目 | 评分 | 来源 |
|---|---|---|---|---|---|---|---|---|
| 甘霖 | 233 | 72 | 610 | 1389 | 104 | 1987 | 98 | 核心 |
| Lin-arm | 667 | 673 | 1026 | 2595 | 2591 | 4116 | 90 | 核心 |
| 奥怪 | 86 | 89 | 72 | 280 | 4 | 645 | 88 | 核心 |
| CKylinMC 补充规则 | 5506 | 26 | 30 | 37 | 37 | 43 | 29 | 核心 |
| mrlctate/gkd-mrlc | 2 | 75 | 693 | 1505 | 69 | 2446 | 82 | GitHub发现 |
| Lin-arm/gkd-Rules | 777 | 132 | 33 | 195 | 117 | 462 | 78 | GitHub发现 |
| MengNianxiaoyao/gkd-subscription | 1 | 79 | 285 | 870 | 59 | 1482 | 77 | GitHub发现 |
| oklazeno/gkd-subscription | 72 | 1 | 1036 | 3337 | 2663 | 5206 | 77 | GitHub发现 |
| AIsouler/gkd-subscription | 404 | 126 | 76 | 241 | 241 | 329 | 76 | GitHub发现 |
| Dear-Ded/gkd-subscription | 2026 | 56 | 1132 | 5187 | 3090 | 8071 | 72 | GitHub发现 |
| yanmuq/muqi_gkd | 808 | 56 | 35 | 118 | 18 | 165 | 66 | GitHub发现 |
| cjy0812/Ling033_GKD_Rules | 114 | 17 | 12 | 41 | 41 | 69 | 53 | GitHub发现 |
| LenorEric/GK-Lemon-D | 250 | 59 | 14 | 26 | 25 | 33 | 44 | GitHub发现 |

## 三、本周变化

| 订阅 | 新增规则组 | 删除规则组 |
|---|---|---|
| 甘霖 | 0 | 0 |
| Lin-arm | 6 | 3 |
| 奥怪 | 0 | 0 |
| CKylinMC 补充规则 | 0 | 0 |
| mrlctate/gkd-mrlc | 0 | 0 |
| Lin-arm/gkd-Rules | 0 | 0 |
| MengNianxiaoyao/gkd-subscription | 0 | 0 |
| oklazeno/gkd-subscription | 0 | 0 |
| AIsouler/gkd-subscription | 0 | 0 |
| Dear-Ded/gkd-subscription | 19 | 10 |
| yanmuq/muqi_gkd | 0 | 0 |
| cjy0812/Ling033_GKD_Rules | 0 | 0 |
| LenorEric/GK-Lemon-D | 0 | 0 |

## 四、本周新增且不重复的规则

共 11 条来自单一源的新规则（其他源均无相同规则）：

- **Lin-arm** · 美团 · 功能类-付款后自动点击完成 `com.sankuai.meituan`
- **Lin-arm** · 中国移动云盘 · 全屏广告-弹窗广告 `com.chinamobile.mcloud`
- **Dear-Ded/gkd-subscription** · 应用中心 · 开屏广告 `cn.nubia.neostore`
- **Dear-Ded/gkd-subscription** · 匠多多师傅版 · 开屏广告 `com.jdd.newjdd.app`
- **Dear-Ded/gkd-subscription** · 集换社 · 开屏广告 `com.jihuanshe`
- **Dear-Ded/gkd-subscription** · MyComic · 开屏广告 `com.qc.mycomic`
- **Dear-Ded/gkd-subscription** · 胖乖生活 · 开屏广告 `com.qiekj.user`
- **Dear-Ded/gkd-subscription** · 淘特 · 开屏广告 `com.taobao.litetao`
- **Dear-Ded/gkd-subscription** · TapTap · 开屏广告 `com.taptap`
- **Dear-Ded/gkd-subscription** · nubia主题 · 开屏广告 `com.zte.beautify`
- **Dear-Ded/gkd-subscription** · 哔哩哔哩 · 开屏广告 `tv.danmaku.bili`

## 五、各源当前独有规则数

- 甘霖：281 条
- Lin-arm：98 条
- 奥怪：5 条
- CKylinMC 补充规则：37 条
- mrlctate/gkd-mrlc：207 条
- Lin-arm/gkd-Rules：4 条
- MengNianxiaoyao/gkd-subscription：75 条
- oklazeno/gkd-subscription：141 条
- AIsouler/gkd-subscription：148 条
- Dear-Ded/gkd-subscription：618 条
- yanmuq/muqi_gkd：0 条
- cjy0812/Ling033_GKD_Rules：37 条
- LenorEric/GK-Lemon-D：16 条

## 六、精准去重结果（推荐）

基于「快照图片 ID + 语义组名」识别跨源的同一广告（即使选择器写法不同也能识别），共合并 **9692** 条重复规则；再按「同应用同名」做二次合并，又合并 **1451** 个同名重复组。

| 产物 | 应用数 | 规则组数 | 说明 |
|---|---|---|---|
| 全站合并全量 | 1143 | 4410 | 内容指纹去重 + 同名组二次合并 |
| 全站去重精选 | 573 | 1282 | 只保留跨源唯一规则 + 同名组二次合并 |
| **全站精准去重** | 1143 | 4592 | 语义级去重 + 同名组二次合并，推荐导入 |

精准去重策略：先按「快照 ID + 组级适用范围」聚类，再按「同应用同名」二次合并；同名组合并时并集适用范围与规则集，规则 key 冲突自动重编号并修正 preKeys 引用，时序调参（actionMaximum/matchTime 等）取保留组配置，仅 matchRoot 等选择器解析语义不同的组保持独立；小米系统应用优先奥怪版本，其余按「热度 + 活跃度 + 规则规模」评分选保留源。

微信适配：朋友圈/公众号广告类规则在上游多默认关闭，已在合并产物中统一启用（精准版 4 组、精选版 1 组、全量版 4 组）。

微信冗余去重：精准版默认关闭 **2** 组被同应用其他规则 100% 覆盖的冗余组（青少年模式每日验证、付款后延点返回）。数据保留、可手动开启，避免重复触发与误触。

什么值得买补充规则：注入开屏广告跳过（Activity `WelComeActivity`，跳过按钮 `tv_skip`，依据 GuoXiCheng/SKIP 与 LTweaksSystem 实证）；首页贴图广告关闭规则因社区无实证快照，默认关闭、可按需开启。注入组数：精准版 2 / 精选版 2 / 全量版 2。

用户指定移除规则：应用商店启动后跳升级页（2 组）、通话与微信语音自动免提/扬声器（2 组）、京东支付后跳首页（1 组）共 5 类功能组已按应用 ID + 组名整组删除。删除组数：精准版 5 / 精选版 1 / 全量版 4。

小米应用商店默认关闭：`com.xiaomi.market` 的「功能类-自动点击[查看全部升级]」「功能类-忽略升级」「全屏广告-忽略升级」统一置为默认关闭，规则数据保留，用户可在 GKD 内手动开启。本次关闭组数：精准版 2 / 精选版 1 / 全量版 2。

### 规则清洁（去冗余 / 去失效 / 防误触）

| 产物 | 重复规则 | 悬空 preKeys | 跨组重复链 | 版本条件规则 | 重复组合并 | 冲突组合并 | activityIds 冗余 | 空组清理 |
|---|---|---|---|---|---|---|---|---|
| 全站合并全量 | 508 | 17 | 70 | 23 | 55 | 16 | 128 | 8 |
| 全站去重精选 | 40 | 0 | 25 | 10 | 1 | 0 | 18 | 6 |
| **全站精准去重** | 509 | 17 | 66 | 23 | 55 | 15 | 132 | 13 |

清洁规则：① 同一组内选择器与执行参数相同、仅 `activityIds` 简写/完整写法或 `fastQuery` 不同的规则合并为一条，并重映射 `preKeys` 引用；② `vid!="x"` 与 `!(vid="x")` 这类语义等价的选择器按同一规则合并；③ 带 `versionCode`/`versionName` 版本条件的规则与规则组按用户要求删除；④ `preKeys` 指向组内不存在规则的规则永远不会触发，直接删除；⑤ 同应用两个命名相近的组，选择器集合完全一致时合并为重复组，存在相同选择器但动作不同且范围有交集时合并为冲突组，合并后规则去重、组名与规则名自动去重；⑥ 跨组存在完全相同的点击链且界面范围一致时，删除后出现的重复链。点击链按 `preKeys` 拓扑整体识别，不会拆散。

## 七、产物说明

- `dist/precise.json5`：**精准去重订阅（推荐）**，ID 990669
- `dist/unique_rules.json5`：去重精选订阅，ID 990667
- `dist/merged.json5`：合并全量订阅，ID 990668
- `dist/*.version.json5`：更新检查文件
- `data/sources.json`：动态源注册表（活跃/降级记录）

### 一键导入链接

```txt
https://raw.githubusercontent.com/angussleeping/gkd-subscription-watch/main/dist/precise.json5
https://raw.githubusercontent.com/angussleeping/gkd-subscription-watch/main/dist/unique_rules.json5
https://raw.githubusercontent.com/angussleeping/gkd-subscription-watch/main/dist/merged.json5
```

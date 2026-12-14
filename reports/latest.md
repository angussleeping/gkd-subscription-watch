# GKD 全站动态订阅检测报告

生成时间：2026-12-14T15:19:43.860Z
版本：v2.7（订阅 version 32070000）

## 一、本周源发现与自动降级

扫描 GitHub 仓库 **210** 个，社区名单种子 5 个，仓库级初筛 144 个，规则文件校验通过 14 个，最终纳入 **14** 个活跃源。

本周未发现符合门槛的新源。

## 二、活跃订阅状态

| 订阅 | ID | 版本 | 应用数 | 规则组 | 启用组 | 规则条目 | 评分 | 来源 |
|---|---|---|---|---|---|---|---|---|
| 甘霖 | 233 | 72 | 610 | 1389 | 104 | 1987 | 98 | 核心 |
| Lin-arm | 667 | 662 | 1023 | 2568 | 2564 | 4064 | 90 | 核心 |
| 奥怪 | 86 | 89 | 72 | 280 | 4 | 645 | 88 | 核心 |
| CKylinMC 补充规则 | 5506 | 26 | 30 | 37 | 37 | 43 | 28 | 核心 |
| mrlctate/gkd-mrlc | 2 | 75 | 693 | 1505 | 69 | 2446 | 82 | GitHub发现 |
| Lin-arm/gkd-Rules | 777 | 132 | 33 | 195 | 117 | 462 | 78 | GitHub发现 |
| MengNianxiaoyao/gkd-subscription | 1 | 79 | 285 | 870 | 59 | 1482 | 77 | GitHub发现 |
| oklazeno/gkd-subscription | 72 | 1 | 1036 | 3337 | 2663 | 5206 | 77 | GitHub发现 |
| AIsouler/gkd-subscription | 404 | 125 | 76 | 240 | 240 | 328 | 76 | GitHub发现 |
| Dear-Ded/gkd-subscription | 2026 | 49 | 1129 | 5158 | 3059 | 8024 | 72 | GitHub发现 |
| yanmuq/muqi_gkd | 808 | 54 | 35 | 117 | 16 | 164 | 65 | GitHub发现 |
| 362115815/GKD_subscription | 666 | 407 | 886 | 2074 | 2074 | 3214 | 60 | GitHub发现 |
| LenorEric/GK-Lemon-D | 250 | 59 | 14 | 26 | 25 | 33 | 54 | GitHub发现 |
| cjy0812/Ling033_GKD_Rules | 114 | 17 | 12 | 41 | 41 | 69 | 53 | GitHub发现 |

## 三、本周变化

| 订阅 | 新增规则组 | 删除规则组 |
|---|---|---|
| 甘霖 | 0 | 0 |
| Lin-arm | 18 | 13 |
| 奥怪 | 0 | 0 |
| CKylinMC 补充规则 | 0 | 0 |
| mrlctate/gkd-mrlc | 0 | 0 |
| Lin-arm/gkd-Rules | 2 | 2 |
| MengNianxiaoyao/gkd-subscription | 0 | 0 |
| oklazeno/gkd-subscription | 0 | 0 |
| AIsouler/gkd-subscription | 0 | 0 |
| Dear-Ded/gkd-subscription | 12 | 6 |
| yanmuq/muqi_gkd | 0 | 0 |
| 362115815/GKD_subscription | 0 | 0 |
| LenorEric/GK-Lemon-D | 0 | 0 |
| cjy0812/Ling033_GKD_Rules | 0 | 0 |

## 四、本周新增且不重复的规则

共 10 条来自单一源的新规则（其他源均无相同规则）：

- **Lin-arm** · YouTube · 全屏广告-会员广告 `com.google.android.youtube`
- **Lin-arm** · YouTube · 局部广告 `com.google.android.youtube`
- **Lin-arm** · 菜鸟 · 全屏广告-弹窗广告 `com.cainiao.wireless`
- **Lin-arm** · 番茄免费小说 · 功能类-自动[展开更多]评论 `com.dragon.read`
- **Lin-arm** · 京东 · 局部广告-悬浮广告 `com.jingdong.app.mall`
- **Lin-arm** · 京东 · 权限提示-通知权限 `com.jingdong.app.mall`
- **Lin-arm** · 淘宝 · 全屏广告-弹窗广告 `com.taobao.taobao`
- **Lin-arm** · 微信 · 功能类-网页版文件传输助手扫码自动授权 `com.tencent.mm`
- **Lin-arm** · 小米商城 · 全屏广告-弹窗广告 `com.xiaomi.shop`
- **Dear-Ded/gkd-subscription** · 起点读书 · 全屏广告-关闭广告 `com.qidian.QDReader`

## 五、各源当前独有规则数

- 甘霖：280 条
- Lin-arm：83 条
- 奥怪：5 条
- CKylinMC 补充规则：37 条
- mrlctate/gkd-mrlc：204 条
- Lin-arm/gkd-Rules：4 条
- MengNianxiaoyao/gkd-subscription：75 条
- oklazeno/gkd-subscription：129 条
- AIsouler/gkd-subscription：147 条
- Dear-Ded/gkd-subscription：324 条
- yanmuq/muqi_gkd：0 条
- 362115815/GKD_subscription：1 条
- LenorEric/GK-Lemon-D：16 条
- cjy0812/Ling033_GKD_Rules：37 条

## 六、精准去重结果（推荐）

基于「快照图片 ID + 语义组名」识别跨源的同一广告（即使选择器写法不同也能识别），共合并 **11760** 条重复规则；再按「同应用同名」做二次合并，又合并 **1429** 个同名重复组。

| 产物 | 应用数 | 规则组数 | 说明 |
|---|---|---|---|
| 全站合并全量 | 1140 | 4460 | 内容指纹去重 + 同名组二次合并 |
| 全站去重精选 | 512 | 1127 | 只保留跨源唯一规则 + 同名组二次合并 |
| **全站精准去重** | 1140 | 4648 | 语义级去重 + 同名组二次合并，推荐导入 |

精准去重策略：先按「快照 ID + 组级适用范围」聚类，再按「同应用同名」二次合并；同名组合并时并集适用范围与规则集，规则 key 冲突自动重编号并修正 preKeys 引用，时序调参（actionMaximum/matchTime 等）取保留组配置，仅 matchRoot 等选择器解析语义不同的组保持独立；小米系统应用优先奥怪版本，其余按「热度 + 活跃度 + 规则规模」评分选保留源。

微信适配：朋友圈/公众号广告类规则在上游多默认关闭，已在合并产物中统一启用（精准版 4 组、精选版 1 组、全量版 4 组）。

微信冗余去重：精准版默认关闭 **2** 组被同应用其他规则 100% 覆盖的冗余组（青少年模式每日验证、付款后延点返回）。数据保留、可手动开启，避免重复触发与误触。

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

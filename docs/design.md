# 《泡泡宠物打字大冒险》设计文档

> 基于 Aura 自进化引擎的 7 岁儿童**纯字母**打字入门游戏。
> 本文是 MVP 的设计基线；具体任务拆分见 [Issues](https://github.com/cybrid-systems/aura-type-pet/issues)。

## 1. 定位与边界

- **给谁玩**：7 岁左右、刚开始接触键盘的孩子；家长在旁边偶尔看看进度。
- **怎么玩**：打开浏览器即可。天上飘下带字母的彩虹泡泡，孩子按下对应的键，小宠物就发射星星把泡泡吃掉，获得爱心和星星。
- **纯字母**：只练 26 个字母 `a`–`z`；第 4 阶段起加入 `Shift`（打出大写字母）和空格键（超级大招）。**没有英文单词库，没有拼音，没有数字和标点目标。**
- **单机离线**：Aura 单进程 + 本地 SQLite，前端零外部 CDN，断网可玩，数据不出本机。

## 2. 总体架构

```
┌──────────────── 浏览器 ────────────────┐
│ Canvas 2D 场景 · 软键盘引导 · WebAudio │
│ 家长角落（长按/算术门）                │
└───────────⇅ HTTP / WebSocket ──────────┘
┌──────────── Aura 单进程 ───────────────┐
│ http：静态资源 + JSON 接口             │
│ ws：出泡泡指令、按键事件、规则变更推送  │
│ curriculum：纯字母 5 阶段课程          │
│ profile：26 键画像与混淆键对           │
│ lib/evo：S-expr 活规则 · 白名单 ·      │
│          影子回放 · mutate:rebind      │
│ flow：75%～85% 心流控制器              │
│ parent：热力图 · 进化日志 · 安全微调   │
└───────────────⇅────────────────────────┘
┌──────── 本地 SQLite ───────────────────┐
│ data/type-pet.sqlite                   │
└────────────────────────────────────────┘
```

建议目录（实现时可微调，但职责不变）：

```
main.aura            入口：启动 HTTP/WS、加载规则、打开数据库
aura.toml            项目配置与依赖
lib/db.aura          SQLite 访问与建表
lib/curriculum.aura  5 阶段课程与解锁
lib/profile.aura     按键事件统计、26 键画像、混淆键对
lib/flow.aura        心流控制器
lib/evo/*.aura       活规则 DSL、白名单、影子回放、热更新、回滚
lib/parent.aura      家长面板接口
web/                 index.html、js、css、本地绘制资源
tests/               单元与回归测试
run.sh               一键启动
```

### 2.1 通信约定

- HTTP：`GET /` 与静态资源；`GET /api/health`；`GET /api/profile`；`GET /api/rules`；家长接口见第 9 节。
- WebSocket `/ws`，消息为 JSON，字段 `type` 区分：
  - 客户端 → 服务端：`hello`（选择宠物/档案）、`round_start`、`key_event`、`round_end`、`boss_event`。
  - 服务端 → 客户端：`round_plan`（本局/本波泡泡计划）、`feedback`、`rule_update`（热更新后的速度、大小、提示）、`stage_unlock`、`boss_start`、`reward`。
- `key_event` 至少包含：`round_id`、`bubble_id`、`expected`（目标字母，小写）、`pressed`（实际按键）、`shift`（是否按住 Shift）、`shown_at_ms`、`pressed_at_ms`、`hit`（布尔）。

## 3. 纯字母 5 阶段课程

每个阶段有自己的**键集合**、**速度上下限**和**泡泡形态**。只有当前阶段的过关条件满足，且最近表现稳定，才解锁下一阶段；解锁由服务端判定并通过 `stage_unlock` 通知。

| 阶段 | 名称 | 键集合（按解锁顺序） | 泡泡形态 | 过关条件（建议初值） |
|---|---|---|---|---|
| 1 | 小手找家 | `F J` → `D K` → `S L` | 单个大写或小写字母，超慢、超大 | 每个键 ≥ 20 次且正确率 ≥ 80% |
| 2 | 中排大冒险 | `A S D F G H J K L` | 单字母，左手蓝、右手粉 | 中排每键 ≥ 15 次且正确率 ≥ 80% |
| 3 | 上下山寻宝 | 上排 `E I R U` → `T Y W O` → `Q P`；下排 `V M C` → `B N X Z` | 单字母，偶尔双字母 | 已解锁键正确率 ≥ 78%，26 键全部见过 |
| 4 | 超级连招 | 26 键 + 空格 + `Shift` | 双字母小连招、空格大招、`Shift`+字母金色大写星星 | 完成 3 次 Boss 挑战，Shift 大写正确率 ≥ 75% |
| 5 | 每日自进化冒险 | 26 键 + 空格 + `Shift` | 按孩子强弱键动态生成 | 无终点，每日生成专属关卡与贴纸挑战 |

说明：
- 阶段 1 先让食指找到 `F`/`J` 的小凸点，建立“小手回家”的位置感。
- 阶段 3 的“上下山”只是把上排、下排比作爬山和下坡，出现的仍然只是字母。
- 大写字母只在 `Shift` 玩法中出现：泡泡上画金色大写字母，需要按住 `Shift` 再按字母。
- 空格键只作为“超级大招”：连击攒满后出现大星星泡泡，按空格释放。

## 4. S-expr 活规则 DSL 与安全白名单

### 4.1 规则形态

活规则是一个 S 表达式，由若干命名槽组成。示例（初值，可随孩子进化）：

```scheme
(rules
  (spawn-policy
    (weak-key-boost 1.6)        ; 弱键出现权重倍数
    (confusion-pair-boost 1.4)  ; 混淆键对出现权重倍数
    (new-key-share 0.25)        ; 新解锁键占比
    (review-share 0.20))        ; 已熟练键复习占比
  (speed
    (base 0.35)                 ; 相对下落速度，0~1
    (weak-key-slow 0.80)        ; 弱键泡泡速度系数
    (step-up 0.05)              ; 单次提速幅度
    (step-down 0.10))           ; 单次降速幅度
  (bubble
    (weak-key-size 1.35)        ; 弱键泡泡放大倍数
    (double-letter-share 0.0))  ; 双字母泡泡占比（阶段 4 起）
  (hint
    (finger-highlight #t)
    (after-misses 1))
  (shield
    (after-consecutive-misses 2))
  (boss
    (wake-hits 4)               ; 连续按对几个键叫醒 Boss
    (time-limit-s 25))
  (flow
    (target-low 0.75)
    (target-high 0.85)))
```

### 4.2 白名单

- **槽名白名单**：只接受上表列出的槽和参数名；未知槽、未知参数一律拒绝。
- **类型白名单**：参数只能是数字或布尔；不接受字符串代码、符号调用、`lambda`。
- **取值范围**（建议初值，可在实现时微调但必须有上下界）：

| 参数 | 范围 |
|---|---|
| `weak-key-boost` / `confusion-pair-boost` | 1.0 ～ 3.0 |
| `new-key-share` / `review-share` | 0.0 ～ 0.5 |
| `speed.base` | 当前阶段速度下限 ～ 上限 |
| `weak-key-slow` | 0.6 ～ 1.0 |
| `step-up` / `step-down` | 0.0 ～ 0.15 |
| `weak-key-size` | 1.0 ～ 1.6 |
| `double-letter-share` | 0.0 ～ 0.4 |
| `boss.wake-hits` | 3 ～ 6 |
| `boss.time-limit-s` | 15 ～ 40 |
| `flow.target-low` / `target-high` | 固定 0.75 / 0.85，家长不可改 |

- **结构限制**：最大嵌套深度、最大节点数、最大文本长度；解析失败或超限直接拒绝。
- 家长微调只能改“重点练习字母”和“最高速度”两项，并映射到上述白名单参数。

### 4.3 生效流程

1. **提案**：进化器根据画像生成候选规则（参数小步调整）。
2. **白名单校验**：不通过则记录 `REJECT` 与原因。
3. **影子回放**：用孩子最近 N 条（建议 100～300 条）按键记录，在内存中模拟候选规则下的出题分布与速度，估计命中率和弱键覆盖；不修改线上规则，不写业务数据。
4. **采纳**：影子回放不劣于当前规则（命中率估计落在或更接近 75%～85%，弱键覆盖不下降）时，用 `mutate:rebind` 替换对应规则函数，记录 `KEEP`，通过 WebSocket 推送 `rule_update`。
5. **观察与回滚**：生效后的一个观察窗口（如下一波或下一局）内，若命中率明显跌出目标区间或错误率上升，自动 `mutate:rebind` 回上一版本，记录 `ROLLBACK`。
6. 全过程**不重启进程**，正在飘落的泡泡不被打断。

热更新时机：默认在**两波泡泡之间**或**两局之间**切换；局内只允许降速、放大弱键泡泡这类对孩子更友好的调整。

## 5. 26 键画像与混淆键对模型

### 5.1 单键画像

对每个字母 `k ∈ {a..z}` 维护：

| 字段 | 含义 |
|---|---|
| `attempts` / `hits` | 出现次数 / 按对次数 |
| `accuracy` | 指数滑动平均正确率 |
| `rt_ms` | 指数滑动平均反应时间（从泡泡出现或上一次按键到本次按键） |
| `hand` / `finger` | 左右手与标准指法手指 |
| `shift_attempts` / `shift_hits` | 大写（Shift）练习统计，阶段 4 起 |
| `mastery` | 0～1 熟练度，综合正确率与反应时间 |
| `weak` | 是否弱键：熟练度低于阈值或反应时间明显高于个人平均 |

熟练度建议：`mastery = 0.7 × accuracy + 0.3 × speed_score`，其中 `speed_score` 按该键反应时间相对个人中位数归一化并截断到 0～1。

### 5.2 左右手平衡

`balance = 左手平均熟练度 − 右手平均熟练度`。差距明显时，适当提高较弱一侧手的键出现率，并在家长面板用大白话提示。

### 5.3 混淆键对

记录“目标键 → 实际按错成的键”的计数矩阵 `confusion[expected][pressed]`。当一对键互相按错次数达到阈值（建议 ≥ 3 次）时，标记为混淆键对。常见候选：`E↔R`、`B↔V`、`J↔K`、`I↔O`、`C↔V`、`N↔M`。

特训方式：把混淆键对放在相邻的慢速大泡泡里交替出现，并高亮两者对应的手指；练熟后逐步恢复正常。

## 6. 75%～85% 心流控制器

- 以最近一个窗口（建议最近 30 次按键或最近一波）的命中率为依据。
- **命中率 > 85%**：小步提速（不超过 `step-up`），阶段 4 起可增加双字母小连招；连击音阶更欢快。
- **75% ≤ 命中率 ≤ 85%**：保持不变，只做弱键与混淆键的内容调整。
- **命中率 < 75%**：降速（`step-down`），弱键改为慢速大泡泡。
- **连续按错 2 次**：立即降速，并送一颗“护盾星”（本波泡泡不会掉到底）。
- 所有速度都夹在当前阶段的速度上下限之间，且不超过家长设置的最高速度。
- 每次调整都写入进化日志，附大白话原因。

## 7. 单局节奏与关底打瞌睡 Boss

- 单局 **90～120 秒**，匹配 7 岁孩子的注意力。
- 一局由若干波泡泡组成（每波约 8～12 个），波与波之间是安全的热更新时机。
- 攒满星星触发约 5 秒的「彩虹狂欢」：泡泡变慢、颜色变亮、音乐更欢快。
- 局末出现**打瞌睡的圆滚滚小 Boss**（如睡着的泡泡怪）：连续按对 3～5 个键（由 `boss.wake-hits` 决定）就能叫醒它；超时没叫醒也只是它翻个身继续睡，**不算失败**，下次再来。
- 叫醒 Boss 掉落贴纸，可给宠物换帽子、围巾、眼镜等配饰。
- 每局结束展示温柔的小结：今天练了哪些字母、哪几个变熟练了、获得了什么贴纸。

## 8. 可爱画面与音效

- **画风**：Canvas 2D 本地手绘糖果风，圆润造型、柔和马卡龙配色，所有图形用代码绘制，不依赖外部图片 CDN。
- **三只宠物**：小恐龙、小猫头鹰、小水獭，开局任选；随阶段成长（体型、表情、配饰变化）。
- **贴纸与帽子收集**：贴纸册展示已解锁和未解锁（剪影）的配饰。
- **软键盘引导**：屏幕下方画键盘，按**8 根手指**分色（左右手各 4 指，拇指负责空格），`F`/`J` 画小凸点提示。
- **按错反馈**：泡泡轻轻晃一下，目标键与对应手指在软键盘上柔和发光，不出现红色叉、爆炸或刺耳声音。
- **音效**：WebAudio 实时合成的软萌音效（按对：清脆小铃铛；按错：轻柔“啵”；连击：上行音阶；Boss 醒来：小欢呼），提供静音开关并记住选择。
- 适配常见笔记本与平板横屏尺寸；键盘输入为主，平板可点软键盘。

## 9. 家长角落

- **入口**：角落小图标，需**长按 3 秒**或回答一道简单算术题（如“3 + 4 = ?”），防止孩子误触。
- **26 键热力图**：键盘布局上按熟练度着色，点击某个键看正确率、反应时间和练习次数。
- **混淆键洞察**：列出常按混的键对及次数，例如“`E` 和 `R` 最近按混了 5 次”。
- **大白话进化日志**：例如“发现 `G` 键反应偏慢，已自动把速度降一点，并让它多出现几次”。
- **安全微调**：
  - 重点练习字母：选择若干字母，提高出现率；
  - 最高速度：限制自动提速的上限。
  - 提交后走第 4.3 节的白名单校验与热更新流程；非法输入给出中文错误提示，不改变当前规则。
- 家长可以查看当前阶段与规则版本，并可一键恢复到上一版规则。

## 10. 数据存储（SQLite）

建议表（字段可在实现时补充）：

```sql
CREATE TABLE profiles (id INTEGER PRIMARY KEY, pet TEXT NOT NULL, stage INTEGER NOT NULL DEFAULT 1,
                       created_at_ms INTEGER NOT NULL, settings_json TEXT NOT NULL DEFAULT '{}');
CREATE TABLE rounds (id INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL, stage INTEGER NOT NULL,
                     started_at_ms INTEGER NOT NULL, ended_at_ms INTEGER, hits INTEGER DEFAULT 0,
                     misses INTEGER DEFAULT 0, boss_woken INTEGER DEFAULT 0, rule_version INTEGER);
CREATE TABLE key_events (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, bubble_id TEXT,
                         expected TEXT NOT NULL, pressed TEXT NOT NULL, shift INTEGER NOT NULL DEFAULT 0,
                         shown_at_ms INTEGER NOT NULL, pressed_at_ms INTEGER NOT NULL, hit INTEGER NOT NULL);
CREATE TABLE key_stats (profile_id INTEGER NOT NULL, key TEXT NOT NULL, attempts INTEGER, hits INTEGER,
                        accuracy REAL, rt_ms REAL, mastery REAL, PRIMARY KEY (profile_id, key));
CREATE TABLE confusion (profile_id INTEGER NOT NULL, expected TEXT NOT NULL, pressed TEXT NOT NULL,
                        count INTEGER NOT NULL, PRIMARY KEY (profile_id, expected, pressed));
CREATE TABLE rule_versions (version INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL, rules_sexpr TEXT NOT NULL,
                            parent_version INTEGER, decision TEXT NOT NULL, created_at_ms INTEGER NOT NULL);
CREATE TABLE evo_log (id INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL, ts_ms INTEGER NOT NULL,
                      decision TEXT NOT NULL, reason TEXT NOT NULL, plain_text TEXT NOT NULL,
                      old_version INTEGER, new_version INTEGER, evidence_json TEXT);
CREATE TABLE stickers (profile_id INTEGER NOT NULL, sticker TEXT NOT NULL, unlocked_at_ms INTEGER NOT NULL,
                       PRIMARY KEY (profile_id, sticker));
```

`expected` 与 `pressed` 只保存单个字母（小写归一）或 `space`、`shift`；写入前校验，拒绝其他字符。

## 11. 测试与验证原则

- 规则 DSL、白名单、心流控制器、画像统计用固定随机种子做可重复的单元测试。
- 自进化轨迹回归：用脚本模拟“某几个键总按错”的孩子，检查弱键被加权、速度被调低、日志被记录、非法规则被拒绝、变差后能回滚。
- 前端契约验证：检查 `web/` 中没有任何外部 URL 引用，消息字段与第 2.1 节一致。
- 本地测试使用临时端口和临时数据库，**绝不占用 8080**。
- 不提交视频和大体积 GIF。

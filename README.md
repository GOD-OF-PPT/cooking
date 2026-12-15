# 《老板来一卷》 (Boss, One Wrap!)

> **一款面向移动端 H5 平台，采用「定格毛毡黏土微缩手工风」美术体系，深度融合《沙威玛传奇》(Shawarma Legend) 沉浸式案板叠料/店铺升级循环与《胡闹厨房》(Overcooked!) 2.5D 微缩箱庭空间乱斗/状态机危机管理的轻量化烹饪小游戏。**

- **GitHub 仓库**：`https://github.com/GOD-OF-PPT/cooking`
- **目标平台**：Mobile Web H5 / 微信小游戏 / 抖音小游戏（竖屏 `750×1334` 主适配，兼容平板横屏）
- **美术定位**：**定格毛毡黏土微缩手工风**（针刺羊毛毡角色 + 素烧陶土砖 + 轻木原木摊箱 + 麻布红线缝边标牌，零塑料反光与果冻按钮） + 四级分层贴图堆叠架构（Sprite / Slice Stacking）
- **主界面定稿**：[docs/art/main-ui-final-boss-one-wrap.jpg](docs/art/main-ui-final-boss-one-wrap.jpg)（交互预览：[assets/main-ui-options.html](assets/main-ui-options.html)）
- **单局节奏**：`150s ~ 210s` 快节奏单局闯关（20 关 4 大主题章节 + 无尽巴扎冲刺 + 2P H5 轻量化房号联机）

---

## 一、 核心设计支柱（Core Design Pillars）

1. **三区同屏无缝融合（Zero-Switch Portrait Architecture）**
   - **上区（`Y: 0–360px`）**：顶部 HUD + 街头柜台视窗。呈现 4 个顾客队列、模块化点单气泡、心形耐心条、必须手动划收的实体金币堆，以及乞丐/小偷/VIP/美食评论家等突发交互。
   - **中区（`Y: 360–940px`）**：`38°` 轴测俯视 2.5D 微缩箱庭厨房（`8×6` / `9×7` 网格），承载《胡闹厨房》的空间动线、生食材抛投、切炸烤煮状态机、厨房失火蔓延灭火、脏碗清洗循环，以及餐车分离、传送带反转、海盗船倾斜、火山传送门等动态机关。
   - **下区（`Y: 940–1334px`）**：实体木质前景卷饼案板，承接后厨运送至传菜台的备料，保留《沙威玛传奇》标志性的铺饼、逐层叠料、挤酱、上滑卷饼、套纸袋与拖拽出餐快感。
2. **风险与收益透明化的 7 分支 28 节点成长树**
   - 保留从纯手忙脚乱到全自动流水线的成长爽感（自动切肉机、自动发饼机、全自动压烤盘、自动炸薯条、老头帮工 AI、安保防盗与自动收银）。
   - 针对《沙威玛传奇》原版著名的“早期压烤盘/石榴酱/自选口味升级陷阱”，引入 **操作复杂度星标（⚡1–3）** 与 **高风险高溢价补偿机制（+35%~50% 单价溢价）**，让前期手动解锁成为高手冲榜的高收益选项而非死锁陷阱。
3. **微缩箱庭四级贴图堆叠体系（Miniature Texture Stacking）**
   - **宏观场景 10 层渲染栈（`L00`–`L09`）**：从微缩底座剖面、网格地面、接触 AO 阴影、 cutaway 切面墙体到 Y-Sorting 动态实体与前景案板。
   - **设备内部伪 3D 切片堆叠（Volumetric Slice Stacking）**：静态柜体离屏烘焙进 `RenderTexture` 控 Draw Call，动态烤肉柱（6 层锥形肉环旋转+径向消耗）、炸锅油面与炸篮三明治遮罩、压烤盘翻盖实时分层渲染。
   - **14 层动态卷饼组合堆叠 + 容器三明治遮罩**：无需穷举上百张排列组合成品图，通过 14 层独立贴图按位掩码动态叠出任意自选口味，并搭配薯条盒/透明饮料杯/汤碗的前后景遮罩层实现真实立体嵌套。
   - **角色与顾客模块化纸娃娃（Paper-Doll Stack）**：基础身躯 + 朝向切换 + 6 种夸张表情覆层 + 手部持物前后 Z 轴翻转。

---

## 二、 仓库目录与全量文档导航

| 路径 | 类型 | 内容说明 |
| :--- | :--- | :--- |
| [docs/research/01-reference-games-analysis.md](docs/research/01-reference-games-analysis.md) | 竞品调研 | 《沙威玛传奇》与《胡闹厨房》核心玩法、经济升级、关卡机关、视听风格深度拆解与融合切入点分析 |
| [docs/gameplay/01-core-gameplay-proposal.md](docs/gameplay/01-core-gameplay-proposal.md) | 玩法总案 | 游戏高概念定位、750×1334 三区同屏布局、局内/局外双循环、单人与 2P H5 联机模式框架 |
| [docs/gameplay/02-interaction-and-controls.md](docs/gameplay/02-interaction-and-controls.md) | 交互规范 | H5 触控热区、点击寻路+虚拟摇杆双操控模式、抛投物理规则、案板微操手势、全实体 FSM 状态机与容错反馈矩阵 |
| [docs/gameplay/03-systems-recipes-and-upgrades.md](docs/gameplay/03-systems-recipes-and-upgrades.md) | 系统数值 | 12 种食材状态流转、14 道菜谱+动态定制修饰符、7 分支 28 节点升级树与陷阱解法、8 类 NPC 与老头 AI 行为树、经济星级公式 |
| [docs/gameplay/04-complete-level-designs.md](docs/gameplay/04-complete-level-designs.md) | 关卡手册 | 4 大主题章节 × 5 关 = **20 关完整主线设计**（逐关 ASCII 网格地图、机关时序、三阶段波次、星级分数线）+ 无尽/双人模式 |
| [docs/gameplay/05-gameplay-completeness-and-logic-audit.md](docs/gameplay/05-gameplay-completeness-and-logic-audit.md) | 逻辑审计 | 7 大维度玩法完整性与合理性深度审计报告（多态 BFS 可达性、工位-菜谱双射闭合、分裂消防安全、单点消歧与 20 关经济模拟证明） |
| [docs/art/01-art-direction-and-mobile-h5-specs.md](docs/art/01-art-direction-and-mobile-h5-specs.md) | 美术规范 | 定格毛毡黏土微缩手工风定调、主界面定稿规范、4 大主题色板、手机 H5 安全区/微信胶囊避让、9 张图集与显存红线 |
| [docs/art/main-ui-final-boss-one-wrap.jpg](docs/art/main-ui-final-boss-one-wrap.jpg) | 主界面定稿 | 《老板来一卷》9:16 定格毛毡黏土微缩主界面最终视觉定稿（含 5 套备选归档于 `docs/art/main-ui-options/`） |
| [assets/main-ui-options.html](assets/main-ui-options.html) | 主界面预览 | 主界面最终定稿真机 9:16 预览与微信小游戏胶囊安全区实时叠加对比页 |
| [docs/art/02-miniature-scene-stacking-spec.md](docs/art/02-miniature-scene-stacking-spec.md) | 堆叠架构 | 38° 轴测数学投影、10 层渲染栈、Y-Sorting+局部 Z 切片排序公式、烤肉柱/炸锅切片拆解、14 层卷饼与容器遮罩、静态烘焙优化 |
| [docs/art/03-full-texture-enumeration.md](docs/art/03-full-texture-enumeration.md) | 全量贴图 | **603 张独立贴图资产（1,046 帧）全量明细表**（无任何省略），完整标注 ID、中文名、尺寸、锚点、渲染层、堆叠顺序、Z 偏移、帧数与图集归属 |
| [data/textures.json](data/textures.json) / [data/textures.csv](data/textures.csv) | 美术清单 | 与文档 1:1 对应的机器可读贴图资产 JSON 与排期 CSV |
| [data/recipes.json](data/recipes.json) | 菜谱配置 | 15 项菜谱/定制模块、食材状态链与堆叠贴图 ID 映射 |
| [data/upgrades.json](data/upgrades.json) | 升级配置 | 7 大分支 28 个升级节点的金币、前置、机制增量与贴图替换映射 |
| [data/npcs.json](data/npcs.json) | 角色配置 | 厨师、帮工、顾客与突发事件 NPC 的属性、AI 优先级与纸娃娃贴图层级映射 |
| [data/levels.json](data/levels.json) | 关卡配置 | 20 关完整主线 + 无尽/双人特殊模式的网格坐标、机关参数、波次与星级 JSON |
| [data/save_schema.json](data/save_schema.json) | 存档规范 | H5 `localStorage` 与微信/抖音小游戏本地存档 JSON Schema 与默认初始存档 |
| [assets/atlases/](assets/atlases/) | 贴图资源 | **9 张 `1024×2048` PixiJS v8 生产 WebP 图集 + JSON 描述文件**（实产全部 603 项贴图 / 1,046 帧，全量哑光毛毡/黏土/缝线质感 + 定稿主视觉与招牌，首包 6 图集 `1.32 MB`，全量 9 图集 `1.83 MB`，微信主包仅 `2.84 MB`） |
| [art_src/](art_src/) | 美术覆写 | 手工 PNG 热替换入口目录，放入真实贴图 ID 命名的 PNG（如 `TEX_CHEF_MAIN_HEAD_S.png`）即可由 `build_art_assets.py` 自动装入图集 |
| [src/](src/) / [server/](server/) / [tests/](tests/) | 完整工程 | **Vite 6 + TypeScript 5 + PixiJS v8** 全量可玩 H5 工程（`src/sim/` 确定性仿真核、`src/render/` 10 层三区渲染栈、`src/ui/` 8 大零塑料界面、`server/` 2P 房号联机服、`scripts/export_minigame.mjs` 微信小游戏分包导出与 CI） |
| [assets/preview-stacking.html](assets/preview-stacking.html) | 堆叠预览 | 零依赖 H5 Canvas 实时预览器：交互测试 14 层卷饼叠料、12 层旋转烤肉柱、三明治容器与 9 大图集 |
| [scripts/build_art_assets.py](scripts/build_art_assets.py) | 图集构建 | 确定性 2.5D 风格化贴图渲染与 MaxRects Best-Short-Side-Fit PixiJS 图集打包工具 |
| [scripts/verify_specs.py](scripts/verify_specs.py) | 校验工具 | 四支柱自动化完整性校验脚本：覆盖文档、数据表、21 图多态 BFS、经济模型及 9 张二进制 WebP/JSON 图集像素级装箱校验 |

---

## 三、 推荐 H5 工程技术栈

| 模块 | 推荐选型 | 选型理由 |
| :--- | :--- | :--- |
| **渲染引擎** | **PixiJS v8**（WebGL2 / Canvas 回退） | 原生 `RenderTexture` 静态烘焙、`SortableChildren` 深度排序、极低运行时包体（< 250KB gzip），完美契合微缩 2.5D 贴图堆叠 |
| **语言与构建** | **TypeScript 5 + Vite 6** | 强类型直接绑定 `data/*.json` Schema，开发期热更新迅速，支持微信/抖音小游戏适配层打包 |
| **图集打包** | **TexturePacker / FreeTexPacker** | 自动输出 JSON Hash 图集 + WebP/PNG8 压缩，严格控制按章节加载时的显存占用 `< 45MB` |
| **音频方案** | **Howler.js + WebAudio** | 支持切肉/油炸/蜂鸣报警多轨混音、动态连击升调（Pitch Escalation）与中东魔性语音切片 |
| **联机同步（2P）** | **WebSocket + 轻量状态快照** | 4 位房号快速匹配，按后厨/前台职责天然低冲突同步，弱网下客户端预测流畅 |

---

## 四、 开发启动与全链路自动化校验

```bash
pnpm install        # 安装 Vite + TypeScript + PixiJS v8 + Vitest 依赖
pnpm dev            # 启动 H5 竖屏开发服（支持手机局域网直连，加 ?debug=1 查看安全区与 FPS）
pnpm dev:server     # 启动 2P 4位房号 WebSocket 联机房间服（ws://localhost:8787）
pnpm build:wechat   # 打包 H5 生产 dist/ 并导出微信小游戏分包工程 dist-wechat/
pnpm verify         # 一键执行 verify_specs.py + tsc + vitest（含20关无头仿真）+ 微信分包校验
```

校验覆盖：
1. 检查全部 10 篇核心 Markdown 文档非空且不含 `TODO` / `TBD` / `待补充` / `其余同上` 等截断占位符；
2. 检查 `data/textures.json` 含 `>= 600` 条合法贴图资产，且与 `data/textures.csv`、`docs/art/03-full-texture-enumeration.md` 100% 同步；
3. 检查 `recipes.json`、`upgrades.json`、`npcs.json`、`levels.json` 及文档中引用的每一条 `texture_id` 均存在于 `textures.json`；
4. 检查全部 20 关主线 + 2P 联机地图的 **菜谱-工位双射闭合**（零缺失工位、零闲置工位）、**多态 BFS 正交可达性**（常态 / 裂隙与浮桥沉没分裂态 / 海盗船左右倾斜态 / 火山传送门互换态）、**分岛传菜与消防安全闭合**、**卷饼位掩码唯一性**、**28 节点升级 DAG 无环性**，以及 **20 关经济模拟三星可达性（`0.65 <= star3 / 理论满分 <= 0.86`）**；
5. 检查 `data/save_schema.json`、`assets/preview-stacking.html`、`scripts/build_art_assets.py` 及 **`assets/atlases/` 下全部 9 张 `.webp` + `.json` 二进制图集**：逐帧校验 `1,046` 个帧矩形边界合法、零重叠、锚点与尺寸 100% 匹配、帧内像素非空透明，且首包 6 图集总计 `< 3.8 MB`。

---

## 五、 研发里程碑路线图

- **Phase 1 — 灰盒原型（2 周）**：搭建 750×1334 三区框架，实现中区点击寻路/摇杆移动、烤肉切肉与下区 14 层卷饼叠料基础闭环。
- **Phase 2 — 微缩堆叠渲染与状态机（3 周）**：落地 10 层渲染栈、Y-Sorting、离屏烘焙静态柜体、油炸/压烤起火蔓延灭火逻辑、金币划收与小偷/乞丐事件。
- **Phase 3 — 全量 20 关与经济升级系统（4 周）**：导入 4 大章节美术图集与机关（餐车分离、传送带、海盗船倾斜、火山传送门），联调 28 项升级数值与 1–3 星平衡。
- **Phase 4 — 性能优化、魔性音频与双人联机（2 周）**：压测低端安卓机 60 FPS（Draw Call `< 35`）、接入微信/抖音分包与魔性中东语音包、上线 2P 房号联机与无尽榜。

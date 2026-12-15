# 《老板来一卷》全量贴图资产枚举总表

> 本文档对本项目全量 **603** 项独立贴图资产（合计 **1046** 帧美术切图，零省略、无占位）进行逐条枚举，与机器可读清单 [data/textures.json](../../data/textures.json) 及排期表 [data/textures.csv](../../data/textures.csv) 保持 **100% 严格同步**。所有像素尺寸均基于竖屏 `@2x`（`750 × 1334`）基准画布。

## 资产统计总览

### 按业务大类分布
| 类别代码 | 类别说明 | 独立贴图数 |
| :--- | :--- | :---: |
| `01_DIORAMA_ENV` | 微缩场景底座、切面墙体、街景与地砖（4大章节全量） | `76` |
| `02_STATIONS_UPGRADES` | 厨房工位、器具与 28 项升级立体切片（Volumetric Slices） | `124` |
| `03_GIMMICKS_HAZARDS` | 4 大主题动态机关、安保与环境交互贴图 | `48` |
| `04_FOOD_WORKBENCH_STACK` | 食材多态、14 层卷饼堆叠、容器三明治与前景案板 | `112` |
| `05_CHARACTERS_NPCS` | 主副厨、老头帮工、偷菜鼠与 8 类顾客模块化纸娃娃 | `92` |
| `06_ECONOMY_PROPS` | 金币堆、纸币、小费连击与经济结算道具 | `18` |
| `07_VFX_LIGHTING` | 烹饪、起火灭火、抛投瞄准与环境氛围特效（VFX） | `38` |
| `08_UI_HUD_MENUS` | 悬浮气泡、15 道菜谱图标、双操控按钮、工坊与地图 UI | `95` |
| **合计** | **全量零遗漏贴图清单** | **`603`** |

### 按 H5 图集（Texture Atlas）分布
| 图集名称 | 资产数量 | 加载策略 |
| :--- | :---: | :--- |
| `atlas_ch1_street` | `24` | 第 1 章随首包/按需加载 |
| `atlas_ch2_truck` | `32` | 第 2 章分包懒加载 |
| `atlas_ch3_pirate` | `32` | 第 3 章分包懒加载 |
| `atlas_ch4_volcano` | `32` | 第 4 章分包懒加载 |
| `atlas_characters_npcs` | `92` | 首包常驻 |
| `atlas_kitchen_common` | `125` | 首包常驻 |
| `atlas_ui_hud` | `95` | 首包常驻 |
| `atlas_vfx_props` | `59` | 首包常驻 |
| `atlas_workbench_food` | `112` | 首包常驻 |

### 字段口径说明
- **尺寸（@2x）**：画布宽高 `W×H` 像素；序列帧资产指单帧等宽画布尺寸。
- **锚点 Pivot**：归一化 `[px, py]`，`[0.5, 0.85]` 代表微缩物件贴地底面中心。
- **渲染层 & 堆叠组 / 角色 / 顺序 / Z偏移**：严格对应 [02-miniature-scene-stacking-spec.md](02-miniature-scene-stacking-spec.md) 的 `L00–L09` 全局层与微缩切片堆叠顺序（`stack_order`）及屏幕向上偏移像素（`z_offset_px`）。

---

## 一、 微缩场景底座、切面墙体、街景与地砖（4大章节全量）（共 76 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_ENV_TILT_SHIFT_VIGNETTE` | 移轴微距上下虚化暗角(@1x 2x拉伸) | `atlas_vfx_props` | `375×130` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_CAMERA_POST` / `vfx_add` / `90` / `+0px` | `1` | 顶部与底端微弱暖色暗角边缘(@1x平滑2x缩放增强移轴虚化) |
| `TEX_ENV_BOX_DROP_SHADOW` | 微缩箱庭桌面大投影(@1x 2x柔化) | `atlas_vfx_props` | `360×60` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_PLINTH_SHARED` / `static_bake` / `0` / `+0px` | `1` | 微缩箱庭投射在底层桌面上的柔软椭圆接触投影(@1x线性放大2x) |
| `TEX_ENV_TABLETOP_TRIM_WOOD` | 通用微缩模型盒木框边条 | `atlas_kitchen_common` | `128×36` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_PLINTH_SHARED` / `static_bake` / `5` / `+0px` | `1` | 圆角倒角胡桃木微缩框边条，带微弱手工漆面高光 |
| `TEX_DIORAMA_WALL_LUXURY` | 皇家巴扎精装鎏金墙面 | `atlas_ch1_street` | `720×136` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_WALL_UPGRADE` / `static_bake` / `25` / `+0px` | `1` | 购买UPG_DEC_01后覆盖在切面后墙的几何马赛克砖与鎏金灯带装饰 |
| `TEX_CH1_BACKDROP_TABLE` | 第1章暖咖啡微缩桌面背景(@1x景深) | `atlas_ch1_street` | `375×667` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH1_BG` / `static_bake` / `0` / `+0px` | `1` | 深暖咖啡色木桌纹理背景，@1x线性2x放大天然呈现移轴微距虚化 |
| `TEX_CH1_STREET_SKY_EXT` | 第1章街头窗外夜景街景 | `atlas_ch1_street` | `750×260` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CH1_STREET` / `static_bake` / `0` / `+0px` | `1` | 暖黄灯串点缀的中东石板夜市远景，顾客立于其前 |
| `TEX_CH1_PLINTH_FRONT` | 第1章红砖泥土底座前剖面 | `atlas_ch1_street` | `700×64` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH1_PLINTH` / `static_bake` / `2` / `+0px` | `1` | 44px厚切红砖地基、地下暖气管与夯土层微缩剖面 |
| `TEX_CH1_PLINTH_SIDE_L` | 第1章底座左侧红砖剖面 | `atlas_ch1_street` | `40×420` | `(1.0, 0.5)` | `L01_Diorama_Plinth` | `SG_CH1_PLINTH` / `static_bake` / `3` / `+0px` | `1` | 左侧微缩箱体厚切红砖包边，带1px深棕内描边 |
| `TEX_CH1_PLINTH_SIDE_R` | 第1章底座右侧红砖剖面 | `atlas_ch1_street` | `40×420` | `(0.0, 0.5)` | `L01_Diorama_Plinth` | `SG_CH1_PLINTH` / `static_bake` / `3` / `+0px` | `1` | 右侧微缩箱体厚切红砖受暗面包边 |
| `TEX_CH1_FLOOR_TILE_A` | 第1章米白棋盘格地砖A | `atlas_ch1_street` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH1_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 暖米白陶瓷方砖#E8D5B7，带微弱釉面高光与砖缝 |
| `TEX_CH1_FLOOR_TILE_B` | 第1章浅棕棋盘格地砖B | `atlas_ch1_street` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH1_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 暖浅驼陶瓷方砖#D6BE99，与A格交错拼铺 |
| `TEX_CH1_FLOOR_DECAL_OIL` | 第1章地面油渍烟火贴花 | `atlas_ch1_street` | `72×48` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH1_FLOOR` / `static_bake` / `4` / `+0px` | `1` | 烤肉柱与炸锅前方淡淡的暖琥珀油光与面粉脚印 |
| `TEX_CH1_FLOOR_MAT_ENTRY` | 第1章出餐区条纹防滑垫 | `atlas_ch1_street` | `168×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH1_FLOOR` / `static_bake` / `5` / `+0px` | `1` | 红白几何花纹厨房织布防滑垫 |
| `TEX_CH1_WALL_BACK_BASE` | 第1章陶土红砖切面后墙 | `atlas_ch1_street` | `700×108` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH1_WALL` / `static_bake` / `10` / `+0px` | `1` | 陶土红#C95B3B切面矮墙，带顶缘12px白灰厚度截面 |
| `TEX_CH1_WALL_SIDE_L` | 第1章左侧切面矮墙 | `atlas_ch1_street` | `32×396` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH1_WALL` / `static_bake` / `12` / `+0px` | `1` | 左边界微缩切面矮墙，清晰标定箱庭边界 |
| `TEX_CH1_WALL_SIDE_R` | 第1章右侧切面矮墙 | `atlas_ch1_street` | `32×396` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH1_WALL` / `static_bake` / `12` / `+0px` | `1` | 右边界受光面微缩切面矮墙 |
| `TEX_CH1_WALL_AWNING_TOP` | 第1章街角红白条纹遮阳棚 | `atlas_ch1_street` | `750×76` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH1_STREET` / `static_bake` / `30` / `+0px` | `1` | 上区顶部波浪下摆红白条纹帆布遮阳棚，带投射阴影 |
| `TEX_CH1_WALL_FAIRY_LIGHTS` | 第1章暖黄灯泡串装饰 | `atlas_ch1_street` | `680×48` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH1_STREET` / `dynamic_slice` / `32` / `+0px` | `2` | 2帧微闪暖黄复古小灯泡串，增强夜市温馨感 |
| `TEX_CH1_COUNTER_LEDGE` | 第1章街窗木质出餐柜台沿 | `atlas_ch1_street` | `750×74` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CH1_STREET` / `static_bake` / `20` / `+0px` | `1` | 顾客站立其后、实体金币堆放其上的宽厚胡桃木窗台沿 |
| `TEX_CH1_PROP_MENU_POSTER` | 第1章墙面手绘沙威玛海报 | `atlas_ch1_street` | `92×68` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH1_WALL` / `static_bake` / `16` / `+0px` | `1` | 张贴于后墙的复古中东卷饼价目表微缩海报 |
| `TEX_CH1_WALL_PAINT_LV1` | 第1章粉刷亮漆墙面贴图 | `atlas_ch1_street` | `700×108` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH1_WALL` / `static_bake` / `11` / `+0px` | `1` | 明亮奶油黄与土耳其蓝瓷砖腰线墙面 |
| `TEX_CH1_SIGN_GOLDEN` | 第1章沙威玛传奇金字霓虹招牌 | `atlas_ch1_street` | `260×56` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CH1_STREET` / `dynamic_slice` / `34` / `+0px` | `2` | 精装后点亮的暖金外发光店铺灯箱牌 |
| `TEX_CH2_BACKDROP_ROAD` | 第2章柏油高速路面背景(@1x景深) | `atlas_ch2_truck` | `375×667` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH2_BG` / `static_bake` / `0` / `+0px` | `1` | 深蓝灰柏油马路背景#2C3540，@1x平滑2x放大强化高速运动景深 |
| `TEX_CH2_ROAD_LANE_MARK` | 第2章高速流动白色虚线 | `atlas_ch2_truck` | `28×180` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH2_BG` / `dynamic_slice` / `2` / `+0px` | `2` | 纵向循环滚动的高速白虚线，强化双餐车飞驰错觉 |
| `TEX_CH2_STREET_CITY_EXT` | 第2章餐车窗外都市快餐街景 | `atlas_ch2_truck` | `750×260` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CH2_STREET` / `static_bake` / `0` / `+0px` | `1` | 路边棕榈树、路灯与彩色灯牌的黄昏街头餐车夜市背景 |
| `TEX_CH2_TRUCK_L_CHASSIS` | 第2章左餐车活力橙底盘剖面 | `atlas_ch2_truck` | `344×68` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH2_TRUCK_L` / `static_bake` / `2` / `+0px` | `1` | 活力橙#E67E22镀铬保险杠与钢架车底前剖面 |
| `TEX_CH2_TRUCK_R_CHASSIS` | 第2章右餐车海湾蓝底盘剖面 | `atlas_ch2_truck` | `344×68` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH2_TRUCK_R` / `static_bake` / `2` / `+0px` | `1` | 海湾蓝#2980B9车底钢架与排气管微缩前剖面 |
| `TEX_CH2_TRUCK_WHEEL_SPIN` | 第2章旋转橡胶车轮切片 | `atlas_ch2_truck` | `64×52` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_CH2_TRUCK_L` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧高速转动橡胶轮胎与亮银轮毂 |
| `TEX_CH2_FLOOR_STEEL_A` | 第2章防滑不锈钢花纹板A | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH2_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 亮银灰菱形防滑纹金属地板#CBD5E1 |
| `TEX_CH2_FLOOR_STEEL_B` | 第2章浅蓝灰金属地板B | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH2_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 略深一阶冷灰不锈钢板，与A格拼出科技节奏 |
| `TEX_CH2_FLOOR_EDGE_HAZARD` | 第2章车厢分裂黄黑警示边条 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH2_FLOOR` / `static_bake` / `5` / `+0px` | `1` | 醒目黄黑斜纹警示边缘，提示双车分离后会露出跌落缝隙 |
| `TEX_CH2_FLOOR_CROSSWALK` | 第2章人行横道白漆斑马砖 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH2_FLOOR` / `static_bake` / `3` / `+0px` | `1` | 贯穿厨房中央的宽白斑马线地砖，提示行人穿行路径 |
| `TEX_CH2_WALL_TRUCK_ORANGE` | 第2章橙色餐车金属切面后墙 | `atlas_ch2_truck` | `344×108` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH2_WALL` / `static_bake` / `10` / `+0px` | `1` | 带金属铆钉与圆角玻璃窗的左餐车切面矮墙 |
| `TEX_CH2_WALL_TRUCK_BLUE` | 第2章蓝色餐车金属切面后墙 | `atlas_ch2_truck` | `344×108` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH2_WALL` / `static_bake` / `10` / `+0px` | `1` | 海湾蓝配色带空调散热格栅的右餐车切面矮墙 |
| `TEX_CH2_WALL_SIDE_STEEL` | 第2章餐车左右侧金属薄壁 | `atlas_ch2_truck` | `28×396` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH2_WALL` / `static_bake` / `12` / `+0px` | `1` | 轻量化铝合金车厢侧壁剖面 |
| `TEX_CH2_AWNING_STRIPED` | 第2章餐车翻起式金属遮阳挡板 | `atlas_ch2_truck` | `750×72` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH2_STREET` / `static_bake` / `30` / `+0px` | `1` | 液压杆撑起的橙蓝撞色快餐车顶篷 |
| `TEX_CH2_COUNTER_STEEL` | 第2章不锈钢折叠外卖出餐台 | `atlas_ch2_truck` | `750×74` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CH2_STREET` / `static_bake` / `20` / `+0px` | `1` | 高光拉丝不锈钢折叠窗沿，专供放置餐品与金币堆 |
| `TEX_CH2_GAP_ABYSS_ROAD` | 第2章双车裂隙滚动深渊路面 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH2_FLOOR` / `dynamic_slice` / `0` / `+0px` | `4` | 车厢分离时暴露出的高速疾驰柏油裂隙（跌落区） |
| `TEX_CH2_EXHAUST_PIPE` | 第2章车尾排气管装饰件 | `atlas_ch2_truck` | `44×32` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_CH2_TRUCK_R` / `static_bake` / `7` / `+0px` | `1` | 镀铬弯头排气管，间歇冒出Q版卡通尾气圈 |
| `TEX_CH2_HEADLIGHT_BEAM` | 第2章餐车前照灯暖白光锥 | `atlas_ch2_truck` | `120×96` | `(0.5, 0.0)` | `L07_World_VFX_Lighting` | `SG_CH2_LIGHT` / `vfx_add` / `10` / `+0px` | `1` | 加法混合车灯光晕，增强夜街餐车疾驰速度感 |
| `TEX_CH3_BACKDROP_OCEAN` | 第3章深海波涛背景(@1x景深) | `atlas_ch3_pirate` | `375×667` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH3_BG` / `static_bake` / `0` / `+0px` | `1` | 深青蓝海洋背景#164E63，@1x平滑2x放大凸显微缩海盗船焦点 |
| `TEX_CH3_OCEAN_WAVE_ANIM` | 第3章海面卷浪动态泡沫 | `atlas_ch3_pirate` | `256×96` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH3_BG` / `dynamic_slice` / `2` / `+0px` | `4` | 4帧白色卡通海浪涟漪，环绕海盗船体缓慢起伏 |
| `TEX_CH3_STREET_HARBOR_EXT` | 第3章海盗船甲板外海港夜景 | `atlas_ch3_pirate` | `750×260` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CH3_STREET` / `static_bake` / `0` / `+0px` | `1` | 满月、海鸥剪影与帆索构成的冒险海港上区背景 |
| `TEX_CH3_PLINTH_HULL_FRONT` | 第3章橡木船体龙骨前剖面 | `atlas_ch3_pirate` | `700×72` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH3_PLINTH` / `static_bake` / `2` / `+0px` | `1` | 厚重弯曲橡木船板#5C3A21、黄铜炮口盖与浪花水线 |
| `TEX_CH3_PLINTH_HULL_SIDES` | 第3章船舷两侧弧形木板包边 | `atlas_ch3_pirate` | `44×420` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_CH3_PLINTH` / `static_bake` / `3` / `+0px` | `1` | 带粗麻缆绳与铜铆钉的弧形船舷侧边 |
| `TEX_CH3_FLOOR_DECK_A` | 第3章拼接橡木甲板砖A | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH3_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 暖赭橡木甲板条#A9744F，带木钉与拼接缝 |
| `TEX_CH3_FLOOR_DECK_B` | 第3章深纹橡木甲板砖B | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH3_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 略深木纹甲板，打破单调感 |
| `TEX_CH3_FLOOR_WET_PUDDLE` | 第3章甲板海水湿滑反光贴花 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH3_FLOOR` / `static_bake` / `4` / `+0px` | `1` | 带天蓝高光的微透明海水渍，提示湿滑区域 |
| `TEX_CH3_WALL_BULKHEAD_BACK` | 第3章红木舱壁切面后墙 | `atlas_ch3_pirate` | `700×112` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH3_WALL` / `static_bake` / `10` / `+0px` | `1` | 深红木#7C2D12船舱矮墙，镶嵌圆形黄铜舷窗与船舵浮雕 |
| `TEX_CH3_WALL_BULKHEAD_SIDE` | 第3章船舱侧舷木栏矮墙 | `atlas_ch3_pirate` | `34×396` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH3_WALL` / `static_bake` / `12` / `+0px` | `1` | 带粗绳缠绕的左右船舷保护栏 |
| `TEX_CH3_AWNING_SAIL` | 第3章海盗补丁帆布顶篷 | `atlas_ch3_pirate` | `750×78` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH3_STREET` / `static_bake` / `30` / `+0px` | `1` | 米黄做旧船帆与交叉烤肉串骷髅萌版徽记顶篷 |
| `TEX_CH3_COUNTER_OAK_BRASS` | 第3章黄铜包边橡木船吧台 | `atlas_ch3_pirate` | `750×74` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CH3_STREET` / `static_bake` / `20` / `+0px` | `1` | 镶嵌金色铆钉的海盗酒馆木吧台沿 |
| `TEX_CH3_PROP_SWING_LANTERN` | 第3章摇曳铜制船用马灯 | `atlas_ch3_pirate` | `56×76` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH3_STREET` / `dynamic_slice` / `33` / `+0px` | `4` | 随船体倾斜角度同步摆动的暖光油灯 |
| `TEX_CH3_PROP_BARREL_CORNER` | 第3章甲板装饰橡木酒桶 | `atlas_ch3_pirate` | `68×78` | `(0.5, 0.8)` | `L04_Diorama_Back_Walls` | `SG_CH3_WALL` / `static_bake` / `18` / `+0px` | `1` | 放置于舱壁角落的微缩铁箍木桶装饰 |
| `TEX_CH3_FLOOR_ABYSS_SEA` | 第3章船体缺口跌落深海格 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH3_FLOOR` / `dynamic_slice` / `0` / `+0px` | `4` | 翻涌海浪的船板缺口格，厨师坠落触发水花重生 |
| `TEX_CH3_WALL_PORTHOLE_GLOW` | 第3章舷窗月光透射层 | `atlas_ch3_pirate` | `52×52` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH3_WALL` / `dynamic_slice` / `14` / `+0px` | `2` | 黄铜舷窗玻璃内的淡淡月色水波反光 |
| `TEX_CH3_ROPE_BORDER_TRIM` | 第3章微缩麻绳边框饰条 | `atlas_ch3_pirate` | `128×24` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_CH3_PLINTH` / `static_bake` / `5` / `+0px` | `1` | 麻绳编织纹理的箱庭包边饰条 |
| `TEX_CH3_STORM_RAIN_OVERLAY` | 第3章Boss暴风雨斜雨幕 | `atlas_ch3_pirate` | `375×420` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_CH3_VFX` / `vfx_add` / `20` / `+0px` | `4` | 3-5大海怪风暴关专属半透明动态斜雨线层 |
| `TEX_CH4_BACKDROP_CAVERN` | 第4章暗紫火山岩窟背景(@1x景深) | `atlas_ch4_volcano` | `375×667` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH4_BG` / `static_bake` / `0` / `+0px` | `1` | 深紫黑火山秘境背景#1E1018，@1x平滑2x放大柔和烘托底部熔岩光 |
| `TEX_CH4_LAVA_ABYSS_ANIM` | 第4章底部流动炽热岩浆池 | `atlas_ch4_volcano` | `256×128` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_CH4_BG` / `dynamic_slice` / `2` / `+0px` | `4` | 4帧缓慢鼓泡翻涌的橙红金岩浆表面 |
| `TEX_CH4_STREET_PALACE_EXT` | 第4章苏丹皇宫穹顶夜市街景 | `atlas_ch4_volcano` | `750×260` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CH4_STREET` / `static_bake` / `0` / `+0px` | `1` | 紫色洋葱头穹顶、悬浮飞毯与璀璨星空的魔法巴扎上区街景 |
| `TEX_CH4_PLINTH_BASALT` | 第4章玄武岩熔岩裂隙底座剖面 | `atlas_ch4_volcano` | `700×74` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH4_PLINTH` / `static_bake` / `2` / `+0px` | `1` | 嶙峋黑曜玄武岩#3D2229剖面，嵌满发光熔岩脉络 |
| `TEX_CH4_PLINTH_MAGMA_VEIN` | 第4章底座呼吸发光岩浆脉 | `atlas_ch4_volcano` | `700×74` | `(0.5, 0.0)` | `L01_Diorama_Plinth` | `SG_CH4_PLINTH` / `dynamic_slice` / `4` / `+0px` | `4` | 4帧脉冲亮暗变化的底座岩浆缝隙光效 |
| `TEX_CH4_PLINTH_SIDE_ROCK` | 第4章玄武岩侧切面岩壁 | `atlas_ch4_volcano` | `44×432` | `(0.5, 0.5)` | `L01_Diorama_Plinth` | `SG_CH4_PLINTH` / `static_bake` / `3` / `+0px` | `1` | 左右粗犷玄武岩切面与镶金边角 |
| `TEX_CH4_FLOOR_OBSIDIAN_A` | 第4章黑曜石砖地板A | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH4_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 暗紫灰抛光黑曜石砖#4A3B47，带细微金粉星点 |
| `TEX_CH4_FLOOR_OBSIDIAN_B` | 第4章鎏金纹石砖地板B | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH4_FLOOR` / `static_bake` / `1` / `+0px` | `1` | 镶嵌八角星中东金丝暗纹的石板 |
| `TEX_CH4_FLOOR_LAVA_PIT` | 第4章火山岩浆深渊隔离格 | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH4_FLOOR` / `dynamic_slice` / `0` / `+0px` | `4` | 隔离双岛的炽热流动熔岩沟，需靠飞毯传送门跨越 |
| `TEX_CH4_WALL_PALACE_BACK` | 第4章皇室紫鎏金拱门后墙 | `atlas_ch4_volcano` | `700×114` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_CH4_WALL` / `static_bake` / `10` / `+0px` | `1` | 皇室紫#5B21B6与鎏金#F59E0B阿拉伯雕花矮墙 |
| `TEX_CH4_WALL_PALACE_SIDE` | 第4章火山宫殿侧壁围栏 | `atlas_ch4_volcano` | `34×412` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH4_WALL` / `static_bake` / `12` / `+0px` | `1` | 黑曜石柱与金丝链构成的魔法巴扎边界 |
| `TEX_CH4_AWNING_VELVET` | 第4章苏丹紫绒金穗华盖 | `atlas_ch4_volcano` | `750×80` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH4_STREET` / `static_bake` / `30` / `+0px` | `1` | 垂挂金色流苏的皇室紫天鹅绒奢华帐篷顶沿 |
| `TEX_CH4_COUNTER_MARBLE_GOLD` | 第4章黑金大理石御膳柜台沿 | `atlas_ch4_volcano` | `750×74` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CH4_STREET` / `static_bake` / `20` / `+0px` | `1` | 镶嵌金线的黑金大理石出餐柜台沿 |
| `TEX_CH4_PROP_INCENSE_LAMP` | 第4章镂空黄铜魔灯香炉 | `atlas_ch4_volcano` | `56×74` | `(0.5, 0.0)` | `L05_Street_Counter_And_Customers` | `SG_CH4_STREET` / `dynamic_slice` / `33` / `+0px` | `2` | 垂吊于巴扎两侧的镂空神灯吊饰 |
| `TEX_CH4_CARPET_RUNNER` | 第4章皇家红金织锦地毯 | `atlas_ch4_volcano` | `168×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CH4_FLOOR` / `static_bake` / `5` / `+0px` | `1` | 铺设于传菜台前的精织波斯地毯 |
| `TEX_CH4_EMBER_RIM_GLOW` | 第4章底部炽红岩浆反光晕 | `atlas_ch4_volcano` | `750×160` | `(0.5, 1.0)` | `L07_World_VFX_Lighting` | `SG_CH4_VFX` / `vfx_add` / `15` / `+0px` | `2` | 箱庭底缘缓慢呼吸的炽红环境反弹光 |
| `TEX_CH4_FLOATING_SPARKS` | 第4章上升火山火星粒子 | `atlas_ch4_volcano` | `180×180` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_CH4_VFX` / `vfx_add` / `22` / `+0px` | `4` | 4帧徐徐飘升的金橙火星粒子薄层(可平铺拉伸) |
| `TEX_CH4_SULTAN_BANNER` | 第4章苏丹御赐金星挂毯 | `atlas_ch4_volcano` | `84×72` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_CH4_WALL` / `static_bake` / `16` / `+0px` | `1` | 4-5终局大宴专属后墙金丝星月挂毯 |

## 二、 厨房工位、器具与 28 项升级立体切片（Volumetric Slices）（共 124 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_ST_COUNTER_AO` | 标准工位地面接触AO影 | `atlas_kitchen_common` | `112×80` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_COUNTER` / `static_bake` / `0` / `+0px` | `1` | 向右下偏4px的柔和暖黑接触阴影 |
| `TEX_ST_COUNTER_SKIRT` | 标准柜体踢脚线底裙切片 | `atlas_kitchen_common` | `96×36` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `5` / `+0px` | `1` | 内缩4px深色柜脚，制造模型微悬浮立体感 |
| `TEX_ST_COUNTER_BODY_WOOD` | 第1章原木微缩柜体主块 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 暖米木色#F4E4C1带抽屉把手立体柜身 |
| `TEX_ST_COUNTER_BODY_STEEL` | 第2章不锈钢餐车柜体主块 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 冷银拉丝金属带铆钉快餐车柜身 |
| `TEX_ST_COUNTER_BODY_PIRATE` | 第3章橡木铜扣海盗柜体主块 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 深橡木带黄铜包角的海盗厨房柜身 |
| `TEX_ST_COUNTER_BODY_VOLCANO` | 第4章黑曜石鎏金柜体主块 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 紫黑黑曜石雕金线皇家灶台柜身 |
| `TEX_ST_COUNTER_TOP_BEVEL` | 柜体圆角倒角顶面切片 | `atlas_kitchen_common` | `98×68` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `15` / `+36px` | `1` | 3px圆润倒角高光顶板，承托所有食材与小器具 |
| `TEX_ST_PASS_COUNTER_TOP` | 中央传菜补料台滑轨顶面 | `atlas_kitchen_common` | `180×74` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_PASS` / `static_bake` / `16` / `+36px` | `1` | 双格宽不锈钢传菜窗口顶面，连接中区厨房与下区前景案板 |
| `TEX_ST_PASS_ARROW_GLOW` | 传菜台向下供料脉冲光箭头 | `atlas_kitchen_common` | `140×48` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_PASS` / `dynamic_slice` / `22` / `+42px` | `4` | 4帧向下流动的暖金光带，视觉暗示原料送入下区案板 |
| `TEX_ST_TRASH_BIN_BODY` | 废料桶/老头零食桶柜身 | `atlas_kitchen_common` | `92×96` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_TRASH` / `static_bake` / `12` / `+0px` | `1` | 金属脚踏垃圾桶兼废饼投喂指示徽记 |
| `TEX_ST_TRASH_BIN_LID_OPEN` | 废料桶弹起顶盖切片 | `atlas_kitchen_common` | `86×48` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_TRASH` / `dynamic_slice` / `20` / `+48px` | `2` | 靠近丢弃焦炭或废料时弹开的2帧翻盖 |
| `TEX_ST_EXTINGUISHER_RACK` | 灭火器固定挂架底座 | `atlas_kitchen_common` | `88×96` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_EXTINGUISHER` / `static_bake` / `12` / `+0px` | `1` | 红白消防警示标识挂架，灭火器空位时留虚线轮廓 |
| `TEX_PROP_FIRE_EXTINGUISHER` | 手提红色泡沫灭火器道具 | `atlas_kitchen_common` | `56×76` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_EXTINGUISHER` / `dynamic_slice` / `30` / `+16px` | `1` | 圆润胖墩型正红#DC2626钢瓶+黑喇叭喷口，起火时高亮脉冲 |
| `TEX_CRATE_BASE_WOOD` | 通用原料箱木质箱体切片 | `atlas_kitchen_common` | `96×94` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `static_bake` / `10` / `+0px` | `1` | 厚木板条拼钉原料箱底壳，带正面图标插槽 |
| `TEX_CRATE_LID_CLOSED` | 原料箱闭合顶盖切片 | `atlas_kitchen_common` | `96×64` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `20` / `+38px` | `1` | 常态闭合的箱盖，印有高对比原料剪影 |
| `TEX_CRATE_LID_OPEN` | 原料箱掀开顶盖切片 | `atlas_kitchen_common` | `96×76` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `26` / `+46px` | `1` | 取料瞬间向后掀起的弹性箱盖 |
| `TEX_CRATE_TOP_TORTILLA` | 饼皮箱面饼叠堆顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 箱内整齐码放的雪白焦斑中东薄饼堆 |
| `TEX_CRATE_TOP_POTATO` | 土豆箱生马铃薯顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 满箱圆滚土黄带泥点的生土豆堆 |
| `TEX_CRATE_TOP_PICKLE` | 腌菜箱玻璃酸黄瓜罐顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 浸满翠绿酸黄瓜的透明大玻璃腌菜罐 |
| `TEX_CRATE_TOP_TOMATO_ONION` | 鲜蔬箱番茄洋葱顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 鲜红番茄与淡紫洋葱混装竹篮顶层 |
| `TEX_CRATE_TOP_CHEESE` | 冷藏箱切达芝士块顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 冰雾萦绕的亮黄多孔切达大芝士块 |
| `TEX_CRATE_TOP_SAUCE` | 酱料补给箱瓶组顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 白酱/石榴红/辣酱三色补充瓶整齐立于箱中 |
| `TEX_CRATE_TOP_MEAT_BLOCK` | 生烤肉补给冷冻箱顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 穿好腌制五花肉片的备用烤肉柱补充块 |
| `TEX_CRATE_TOP_SPICE_LENTIL` | 扁豆香料袋箱顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 敞口麻布袋内橙红色扁豆与藏红花香料 |
| `TEX_CRATE_TOP_KIBBEH` | 克比生肉丸冷藏箱顶层 | `atlas_kitchen_common` | `76×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `22` / `+40px` | `1` | 冷藏箱内整齐码放的橄榄形生克比碎麦肉丸坯顶层 |
| `TEX_CRATE_GLOW_NEEDED` | 原料箱缺料引导呼吸金框 | `atlas_kitchen_common` | `108×108` | `(0.5, 0.82)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `vfx_add` / `30` / `+12px` | `4` | 下区缺料时在该原料箱外围呼吸脉冲的暖金指引框 |
| `TEX_CRATE_FROST_COLD_BASE` | 冷藏食材箱蓝白冰柜底壳 | `atlas_kitchen_common` | `96×94` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `static_bake` / `10` / `+0px` | `1` | 芝士与冷饮专用白色保冷箱外壳，带冰花标牌 |
| `TEX_CRATE_RAT_NIBBLE_MARK` | 鼠窃警报箱盖咬痕贴花 | `atlas_kitchen_common` | `72×48` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CRATE` / `dynamic_slice` / `28` / `+42px` | `1` | 被老鼠盯上时箱沿闪现的爪印警示贴花 |
| `TEX_ST_SPIT_SLICE_00_AO` | 烤肉柱底部接触AO阴影 | `atlas_kitchen_common` | `128×86` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_SPIT` / `static_bake` / `0` / `+0px` | `1` | 烤肉立式机台地面椭圆形暖深阴影 |
| `TEX_ST_SPIT_SLICE_01_BASE` | 烤肉柱不锈钢底座柜体 | `atlas_kitchen_common` | `128×112` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `static_bake` / `10` / `+0px` | `1` | 厚重工业不锈钢烤肉机下柜，带旋钮与通风散热孔 |
| `TEX_ST_SPIT_SLICE_02_DRIP_EMPTY` | 烤肉柱接肉盘-空盘态 | `atlas_kitchen_common` | `98×52` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `20` / `+26px` | `1` | 不锈钢反光接油盘，底部残留微薄烤肉油光 |
| `TEX_ST_SPIT_SLICE_02_DRIP_HALF` | 烤肉柱接肉盘-半满态 | `atlas_kitchen_common` | `98×52` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `20` / `+26px` | `1` | 接油盘堆积半盘焦香烤肉片 |
| `TEX_ST_SPIT_SLICE_02_DRIP_FULL` | 烤肉柱接肉盘-满溢态 | `atlas_kitchen_common` | `98×56` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `20` / `+26px` | `1` | 满满一盘油润喷香的削好肉山，可直接端往传菜台 |
| `TEX_ST_SPIT_SLICE_03_BURNER_OFF` | 烤肉柱后置陶瓷发热背板-待机 | `atlas_kitchen_common` | `88×108` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `24` / `+32px` | `1` | 银灰金属罩与熄灭状态蜂窝陶瓷烤板 |
| `TEX_ST_SPIT_SLICE_03_BURNER_GLOW` | 烤肉柱后置发热背板-炙红加热 | `atlas_kitchen_common` | `88×108` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `24` / `+32px` | `2` | 2帧炙热橙红发光红外烤板，烘托烟火气 |
| `TEX_ST_SPIT_SLICE_04_MEAT_BOT` | 烤肉柱第1层肉环(底端窄锥) | `atlas_kitchen_common` | `72×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `30` / `+38px` | `4` | 4帧旋转焦褐肉层切片(底锥宽54px)，支持scaleX径向削瘦 |
| `TEX_ST_SPIT_SLICE_05_MEAT_L2` | 烤肉柱第2层肉环(中下层) | `atlas_kitchen_common` | `82×36` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `32` / `+48px` | `4` | 4帧旋转焦褐肉层切片(宽64px)，相位错开1帧呈螺旋质感 |
| `TEX_ST_SPIT_SLICE_06_MEAT_L3` | 烤肉柱第3层肉环(中腰层) | `atlas_kitchen_common` | `92×38` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `34` / `+58px` | `4` | 4帧旋转焦褐肥瘦相间肉环(宽74px)，边缘油光闪烁 |
| `TEX_ST_SPIT_SLICE_07_MEAT_L4` | 烤肉柱第4层肉环(中上饱满层) | `atlas_kitchen_common` | `100×40` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `36` / `+68px` | `4` | 4帧旋转外扩焦香烤肉环(宽84px) |
| `TEX_ST_SPIT_SLICE_08_MEAT_L5` | 烤肉柱第5层肉环(近顶厚层) | `atlas_kitchen_common` | `108×42` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `38` / `+78px` | `4` | 4帧旋转厚实焦脆肉环(宽92px) |
| `TEX_ST_SPIT_SLICE_09_MEAT_TOP` | 烤肉柱第6层肉环(顶部焦脆冠) | `atlas_kitchen_common` | `112×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `40` / `+88px` | `4` | 4帧最宽顶层烤肉冠(宽96px)，顶面带烤番茄洋葱点缀 |
| `TEX_ST_SPIT_SKEWER_BARE` | 烤肉柱耗尽裸露中心铁钎 | `atlas_kitchen_common` | `36×106` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `29` / `+34px` | `1` | 肉量切空后裸露的油亮不锈钢竖轴，提示换新肉柱 |
| `TEX_ST_SPIT_SLICE_10_CAP` | 烤肉柱顶帽与固定轴顶珠 | `atlas_kitchen_common` | `56×32` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `45` / `+98px` | `1` | 压在肉柱顶端的金属圆盘与球形转轴顶盖 |
| `TEX_SPIT_KNIFE_LV1` | 初始单刃手工烤肉长刀 | `atlas_kitchen_common` | `84×34` | `(0.2, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `52` / `+64px` | `1` | 木柄长刃烤肉刀，Lv1手工滑动切肉时贴肉柱上下飞舞 |
| `TEX_SPIT_CUTTER_DUAL` | 升级双刃高效烤肉刀(UPG_MEAT_01) | `atlas_kitchen_common` | `88×40` | `(0.2, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `52` / `+64px` | `2` | 闪烁寒光的双排锯齿长刀，1次削下大量肉片 |
| `TEX_SPIT_CUTTER_RAIL_LV2` | 升级电动切肉导轨臂(UPG_MEAT_02) | `atlas_kitchen_common` | `92×118` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `54` / `+48px` | `4` | 安装在烤肉柱前侧的圆形高速旋转电动刀头与竖向滑轨 |
| `TEX_SPIT_CUTTER_AUTO_LV3` | 满级全自动红外切肉机(UPG_MEAT_03) | `atlas_kitchen_common` | `116×132` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SPIT` / `dynamic_slice` / `55` / `+48px` | `4` | 鎏金红红外扫描双刀臂+微型自动送肉滑槽，全自动维持肉槽充足 |
| `TEX_SPIT_MEAT_SHAVE_FLY` | 飞溅烤肉薄片动态贴图 | `atlas_kitchen_common` | `48×48` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_SPIT` / `vfx_add` / `60` / `+56px` | `4` | 切肉瞬间从肉柱抛向接肉盘的4帧油亮薄肉片 |
| `TEX_ST_CUTBOARD_LV1` | 初始实木切菜板顶层 | `atlas_kitchen_common` | `88×60` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `static_bake` / `20` / `+38px` | `1` | 带刀痕的暖色厚橡木砧板 |
| `TEX_ST_CUTBOARD_LV2` | 升级不锈钢快切菜板(UPG_FRY_01) | `atlas_kitchen_common` | `92×62` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `static_bake` / `20` / `+38px` | `1` | 配定位切薯格栅与锋利菜刀架的不锈钢快切台 |
| `TEX_ST_CUT_KNIFE_REST` | 砧板静置宽背菜刀 | `atlas_kitchen_common` | `52×36` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `dynamic_slice` / `26` / `+44px` | `1` | 斜置于砧板右侧的亮银菜刀 |
| `TEX_ST_CUT_KNIFE_CHOP_ANIM` | 快速剁切动态刀影 | `atlas_kitchen_common` | `72×64` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `dynamic_slice` / `32` / `+46px` | `4` | 4帧残影高速上下剁切动画 |
| `TEX_ST_AUTOCUTTER_POTATO` | 自动切薯送料机(UPG_FRY_02) | `atlas_kitchen_common` | `104×112` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `dynamic_slice` / `25` / `+34px` | `4` | 带下压液压杆与不锈钢滑道的自动切条机，直连炸锅 |
| `TEX_ST_CUT_CRUMBS_VEG` | 切配残屑装饰贴图 | `atlas_kitchen_common` | `64×40` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `dynamic_slice` / `23` / `+40px` | `1` | 切菜后短暂留在板面的翠绿/橙红细碎汁水星点 |
| `TEX_ST_CUT_PROGRESS_HIGHLIGHT` | 切配工位选中高亮边 | `atlas_kitchen_common` | `96×68` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `vfx_add` / `21` / `+38px` | `1` | 厨师正在切菜或准备投放生料时的柔白高光框 |
| `TEX_ST_CUT_RAW_SLOT_SHADOW` | 待切食材案板底影 | `atlas_kitchen_common` | `56×32` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CUTBOARD` / `dynamic_slice` / `24` / `+42px` | `1` | 放于砧板中央的生土豆/番茄洋葱接触投影 |
| `TEX_ST_FRYER_AO` | 油炸锅接触阴影 | `atlas_kitchen_common` | `116×80` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_FRYER` / `static_bake` / `0` / `+0px` | `1` | 炸锅工位底部投影 |
| `TEX_ST_FRYER_BODY_LV1` | 初始单槽不锈钢油炸锅壳 | `atlas_kitchen_common` | `104×112` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `static_bake` / `10` / `+0px` | `1` | 基础单槽油炸柜，带温控旋钮与后部排气烟囱 |
| `TEX_ST_FRYER_BODY_LV2` | 升级高压双篮快炸锅壳(UPG_FRY_03) | `atlas_kitchen_common` | `112×116` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `static_bake` / `10` / `+0px` | `1` | 双油槽加宽镀铬商用快炸机，双表盘压力表 |
| `TEX_ST_FRYER_BODY_LV3` | 满级防爆燃弹跳炸锅壳(UPG_FRY_04) | `atlas_kitchen_common` | `116×122` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `static_bake` / `10` / `+0px` | `1` | 金边防爆透明防溅罩+弹簧自动提篮臂，永不起火 |
| `TEX_ST_FRYER_OIL_BACK` | 炸锅后油槽金黄热油底 | `atlas_kitchen_common` | `82×46` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_back` / `20` / `+34px` | `1` | 热油后景槽底，置于炸篮之后 |
| `TEX_ST_FRYER_BASKET_BACK` | 炸篮铁丝网后壁层 | `atlas_kitchen_common` | `72×54` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `dynamic_slice` / `25` / `+38px` | `1` | 金属网篮背面与后挂钩，随加热状态垂直升降 |
| `TEX_ST_FRYER_FILL_RAW_POTATO` | 炸篮内-生白薯条填充 | `atlas_kitchen_common` | `64×42` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_fill` / `30` / `+42px` | `1` | 淡黄未炸熟的生土豆条堆 |
| `TEX_ST_FRYER_FILL_GOLD_FRIES` | 炸篮内-金黄脆薯条填充 | `atlas_kitchen_common` | `64×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_fill` / `30` / `+42px` | `1` | 高饱和金黄酥脆熟薯条，闪耀油润高光 |
| `TEX_ST_FRYER_FILL_KIBBEH` | 炸篮内-焦香中东克比肉丸 | `atlas_kitchen_common` | `64×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_fill` / `30` / `+42px` | `1` | 4颗橄榄形棕褐香脆克比肉丸 |
| `TEX_ST_FRYER_FILL_BURNED` | 炸篮内-焦黑炭化废料 | `atlas_kitchen_common` | `64×42` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_fill` / `30` / `+42px` | `1` | 超时炸焦的炭黑冒烟薯条块 |
| `TEX_ST_FRYER_BASKET_FRONT` | 炸篮铁丝网前壁与红塑料柄 | `atlas_kitchen_common` | `76×62` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_front` / `35` / `+38px` | `1` | 半镂空金属网前壁与醒目红色防烫提手 |
| `TEX_ST_FRYER_OIL_BUBBLE_FRONT` | 炸锅前层半透沸腾油泡 | `atlas_kitchen_common` | `84×48` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `vfx_add` / `40` / `+36px` | `4` | 4帧滋滋沸腾的半透明金黄油泡，遮挡浸入油面的炸篮下半部 |
| `TEX_ST_FRYER_FRONT_LIP` | 炸锅机身最前侧不锈钢挡油沿 | `atlas_kitchen_common` | `104×40` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `sandwich_front` / `45` / `+28px` | `1` | 遮挡油槽底边缘的前挡板，完成完美立体嵌套 |
| `TEX_ST_FRYER_LED_STATUS` | 炸锅温控灯(绿就绪/红警报) | `atlas_kitchen_common` | `32×32` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `dynamic_slice` / `50` / `+22px` | `2` | 第1帧翠绿就绪灯，第2帧刺眼红光爆闪焦糊预警 |
| `TEX_ST_GRILL_AO` | 压烤盘地面接触阴影 | `atlas_kitchen_common` | `112×80` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_GRILL` / `static_bake` / `0` / `+0px` | `1` | 压烤台底部投影 |
| `TEX_ST_GRILL_BODY_LV1` | 初始铸铁压烤盘底座(UPG_GRILL_01) | `atlas_kitchen_common` | `102×102` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `static_bake` / `10` / `+0px` | `1` | 深灰铸铁单槽帕尼尼压烤机底壳 |
| `TEX_ST_GRILL_BODY_LV2` | 双工位定时压烤盘底座(UPG_GRILL_02) | `atlas_kitchen_common` | `116×106` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `static_bake` / `10` / `+0px` | `1` | 加宽双槽不锈钢机身，附绿色安全倒计时表盘 |
| `TEX_ST_GRILL_BODY_LV3` | 全自动弹出压烤盘(UPG_GRILL_03) | `atlas_kitchen_common` | `118×112` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `static_bake` / `10` / `+0px` | `1` | 鎏金装饰自动吐司式弹跳压烤机，永不烤焦 |
| `TEX_ST_GRILL_PLATE_COLD` | 压烤盘下铁板-冷态条纹 | `atlas_kitchen_common` | `86×50` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `dynamic_slice` / `20` / `+38px` | `1` | 深炭黑条纹坑槽下烤板 |
| `TEX_ST_GRILL_PLATE_HOT` | 压烤盘下铁板-炙热红光 | `atlas_kitchen_common` | `86×50` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `dynamic_slice` / `20` / `+38px` | `2` | 加热时槽缝泛起炽热橘红余辉 |
| `TEX_ST_GRILL_WRAP_RAW` | 烤盘内-待烤白皮卷饼 | `atlas_kitchen_common` | `72×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `sandwich_fill` / `28` / `+42px` | `1` | 横卧在烤板上的未压烤米白圆柱卷饼 |
| `TEX_ST_GRILL_WRAP_SEARED` | 烤盘内-焦香条纹熟卷饼 | `atlas_kitchen_common` | `72×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `sandwich_fill` / `28` / `+42px` | `1` | 烙出4道深棕诱人焦脆烤纹的压烤卷饼 |
| `TEX_ST_GRILL_WRAP_BURNED` | 烤盘内-焦黑冒烟废卷饼 | `atlas_kitchen_common` | `72×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `sandwich_fill` / `28` / `+42px` | `1` | 烤焦发黑并出现裂缝的废弃卷饼 |
| `TEX_ST_GRILL_LID_OPEN` | 压烤盘铰链上盖-敞开态 | `atlas_kitchen_common` | `96×72` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `dynamic_slice` / `18` / `+48px` | `1` | 向后75°翻开的上盖与隔热黑手柄，位于卷饼后侧 |
| `TEX_ST_GRILL_LID_CLOSED` | 压烤盘铰链上盖-压合态 | `atlas_kitchen_common` | `96×58` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `sandwich_front` / `38` / `+46px` | `1` | 紧紧压在卷饼上方的厚重上盖，边缘微露热气 |
| `TEX_ST_GRILL_TIMER_DIAL` | 压烤盘前置定时指示灯 | `atlas_kitchen_common` | `34×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `dynamic_slice` / `45` / `+24px` | `3` | 3帧：灭/烤制黄灯/焦糊爆闪红灯 |
| `TEX_ST_DRINK_ORANGE_RACK` | 冰镇盒装橙汁架(UPG_DRK_01) | `atlas_kitchen_common` | `98×108` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `static_bake` / `12` / `+0px` | `1` | 带鲜橙切片招牌的透明门小型桌面冷饮架 |
| `TEX_ST_DRINK_ORANGE_STOCK_FULL` | 橙汁架满仓鲜橙盒层 | `atlas_kitchen_common` | `76×58` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `dynamic_slice` / `20` / `+42px` | `1` | 整齐排满亮橙色带吸管果汁盒 |
| `TEX_ST_DRINK_ORANGE_STOCK_LOW` | 橙汁架余量不足层 | `atlas_kitchen_common` | `76×58` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `dynamic_slice` / `20` / `+42px` | `1` | 仅剩1盒倾斜橙汁，提示补货 |
| `TEX_ST_DRINK_FOUNTAIN_LV1` | 现打碳酸饮料机Lv1(UPG_DRK_02) | `atlas_kitchen_common` | `104×126` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `static_bake` / `12` / `+0px` | `1` | 红银经典单口汽水机机身，带金属滴水格栅 |
| `TEX_ST_DRINK_FOUNTAIN_LV3` | 双口自动落杯饮料机Lv3(UPG_DRK_03) | `atlas_kitchen_common` | `116×134` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `static_bake` / `12` / `+0px` | `1` | 双喷嘴豪华自动落杯汽水站，顶部带霓虹可乐杯灯箱 |
| `TEX_ST_DRINK_STREAM_COLA` | 饮料机喷嘴可乐液柱流 | `atlas_kitchen_common` | `24×52` | `(0.5, 0.0)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `dynamic_slice` / `32` / `+68px` | `4` | 4帧高速下泄起泡的焦糖褐汽水流 |
| `TEX_ST_DRINK_CUP_STACK_TUBE` | 饮料机侧挂空纸杯筒 | `atlas_kitchen_common` | `38×72` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `dynamic_slice` / `22` / `+48px` | `1` | 叠放整齐的白色可乐杯自动落杯筒 |
| `TEX_ST_SNACK_WARMER` | 克比与巴斯布萨保温展示台(UPG_SNACK_01) | `atlas_kitchen_common` | `110×114` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `static_bake` / `12` / `+0px` | `1` | 暖黄灯光斜坡玻璃保温橱柜，可同时陈列两款中东点心 |
| `TEX_ST_SNACK_KIBBEH_TRAY_FULL` | 保温台克比满盘层 | `atlas_kitchen_common` | `68×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `dynamic_slice` / `22` / `+44px` | `1` | 金棕橄榄形油炸克比肉丸整齐码盘 |
| `TEX_ST_SNACK_KIBBEH_TRAY_LOW` | 保温台克比少料层 | `atlas_kitchen_common` | `68×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `dynamic_slice` / `22` / `+44px` | `1` | 仅剩1颗克比，提示去炸锅补充 |
| `TEX_ST_SNACK_BASBOUSA_TRAY_FULL` | 保温台巴斯布萨满盘层 | `atlas_kitchen_common` | `68×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `dynamic_slice` / `24` / `+54px` | `1` | 菱形切块金黄蜂蜜蛋糕，每块顶嵌1颗烤杏仁 |
| `TEX_ST_SNACK_BASBOUSA_TRAY_LOW` | 保温台巴斯布萨少料层 | `atlas_kitchen_common` | `68×44` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `dynamic_slice` / `24` / `+54px` | `1` | 托盘见底留蜂蜜光泽，余1块甜点 |
| `TEX_ST_SNACK_GLASS_FRONT` | 保温台前层反光玻璃斜罩 | `atlas_kitchen_common` | `104×72` | `(0.5, 0.7)` | `L06_Kitchen_YSorted_Entities` | `SG_SNACK` / `sandwich_front` / `38` / `+48px` | `1` | 带斜向白色反光条的半透明展示柜前玻璃 |
| `TEX_ST_SOUP_STOVE_BASE` | 燃气炉灶底座柜体 | `atlas_kitchen_common` | `98×96` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `static_bake` / `10` / `+0px` | `1` | 黑铸铁四爪炉架与蓝色燃气火圈底座 |
| `TEX_ST_SOUP_FLAME_BLUE` | 燃气灶底座蓝火圈动画 | `atlas_kitchen_common` | `66×36` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `vfx_add` / `18` / `+40px` | `4` | 4帧跳动湛蓝燃气火苗，锅具上架加热时亮起 |
| `TEX_ST_SOUP_POT_LV1` | 初始黄铜大汤锅外身 | `atlas_kitchen_common` | `84×72` | `(0.5, 0.75)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `dynamic_slice` / `24` / `+44px` | `1` | 双耳厚底中东锤纹黄铜汤锅 |
| `TEX_ST_SOUP_TURBO` | 涡轮高压快煮汤锅(UPG_SOUP_01) | `atlas_kitchen_common` | `90×78` | `(0.5, 0.75)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `dynamic_slice` / `24` / `+44px` | `1` | 带蒸汽泄压阀与红铜聚热底的高压快煮神锅 |
| `TEX_ST_SOUP_SURFACE_SIMMER` | 锅内沸腾香料扁豆汤面 | `atlas_kitchen_common` | `68×40` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `sandwich_fill` / `30` / `+62px` | `4` | 4帧咕嘟冒泡的浓郁姜黄金色扁豆浓汤 |
| `TEX_ST_SOUP_SURFACE_BURNED` | 锅内熬干焦黑炭化糊底 | `atlas_kitchen_common` | `68×40` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `sandwich_fill` / `30` / `+62px` | `1` | 黑紫起泡的烧糊锅底 |
| `TEX_ST_SOUP_LADLE` | 挂于锅沿的长柄铜汤勺 | `atlas_kitchen_common` | `44×52` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP` / `dynamic_slice` / `36` / `+66px` | `1` | 勺柄微斜探出锅口的抛光铜勺 |
| `TEX_ST_SINK_CABINET` | 洗碗水槽不锈钢柜体 | `atlas_kitchen_common` | `104×102` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `static_bake` / `10` / `+0px` | `1` | 带双折龙头与下水管道细节的微缩水槽台 |
| `TEX_ST_SINK_WATER_BASIN` | 水槽池内湛蓝清水层 | `atlas_kitchen_common` | `78×46` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `sandwich_back` / `20` / `+38px` | `2` | 清澈浅蓝水面，随洗碗微微荡漾 |
| `TEX_ST_SINK_SUDS_ANIM` | 洗碗雪白洗洁精泡沫层 | `atlas_kitchen_common` | `82×54` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `dynamic_slice` / `32` / `+44px` | `4` | 4帧翻涌七彩高光肥皂泡，厨师洗碗时显示 |
| `TEX_ST_SINK_FAUCET_STREAM` | 水龙头高压冲水水柱 | `atlas_kitchen_common` | `28×46` | `(0.5, 0.0)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `dynamic_slice` / `36` / `+66px` | `4` | 4帧清透流动水柱 |
| `TEX_ST_SINK_TURBO_NOZZLE` | 升级高压涡轮喷淋头 | `atlas_kitchen_common` | `56×68` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `dynamic_slice` / `38` / `+68px` | `1` | 弹簧拉丝商用高压花洒龙头，搭配UPG_SOUP_01洗碗提速 |
| `TEX_ST_BOWL_RETURN_SLOT` | 脏碗自动回流口槽台 | `atlas_kitchen_common` | `96×94` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `static_bake` / `12` / `+0px` | `1` | 带回收循环箭头标志的脏碗滑道口 |
| `TEX_ST_DIRTY_BOWL_STACK` | 回流口叠放油污脏碗堆 | `atlas_kitchen_common` | `64×58` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `dynamic_slice` / `26` / `+42px` | `3` | 3帧对应1/2/3只脏碗叠加高度 |
| `TEX_ST_CLEAN_BOWL_STACK` | 沥水架洁净发光汤碗堆 | `atlas_kitchen_common` | `64×58` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `dynamic_slice` / `26` / `+42px` | `3` | 3帧对应1/2/3只洁净瓷碗叠加高度，闪着洁净星光 |
| `TEX_ST_COUNTER_CORNER_WOOD` | 第1章L形转角原木柜体切片 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 无接缝包角圆润原木转角柜，消除L形拼缝生硬感 |
| `TEX_ST_COUNTER_CORNER_STEEL` | 第2章L形转角不锈钢柜体切片 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 圆弧防撞不锈钢餐车转角柜 |
| `TEX_ST_COUNTER_CORNER_PIRATE` | 第3章L形转角海盗木柜切片 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 镶铜包角海盗船转角柜 |
| `TEX_ST_COUNTER_CORNER_VOLCANO` | 第4章L形转角黑曜石柜切片 | `atlas_kitchen_common` | `96×92` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_COUNTER` / `static_bake` / `10` / `+8px` | `1` | 雕金巴扎转角灶台柜 |
| `TEX_ST_PASS_WALL_HOLE` | 后墙通往顾客区的传菜拱门框 | `atlas_kitchen_common` | `186×102` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_PASS` / `static_bake` / `18` / `+0px` | `1` | 镶嵌在切面后墙的半圆拱形出餐窗洞 |
| `TEX_ST_SPIT_RESTOCK_PROMPT` | 烤肉柱肉量告急更换气泡图标 | `atlas_kitchen_common` | `60×60` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_SPIT` / `ui_icon` / `28` / `+108px` | `2` | 铁钎裸露时弹出的肉块替换提示标 |
| `TEX_ST_WALL_SHELF_SPICES` | 切面后墙微缩香料罐置物架 | `atlas_kitchen_common` | `92×48` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_WALL_PROP` / `static_bake` / `17` / `+0px` | `1` | 摆满红黄绿玻璃香料瓶的迷你吊架，增强箱庭细节密度 |
| `TEX_ST_WALL_CLOCK_PROP` | 切面后墙微缩复古厨房挂钟 | `atlas_kitchen_common` | `46×46` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_WALL_PROP` / `static_bake` / `17` / `+0px` | `1` | 指针随剩余时间同步转动的微型木框挂钟 |
| `TEX_ST_WALL_PAN_RACK` | 切面后墙微缩铜锅挂钩排 | `atlas_kitchen_common` | `86×44` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_WALL_PROP` / `static_bake` / `17` / `+0px` | `1` | 悬挂三只大小铜煎锅的墙面挂钩 |
| `TEX_ST_GRILL_AUTOPOP_SPRING` | 满级压烤盘弹出弹簧托架 | `atlas_kitchen_common` | `86×46` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_GRILL` / `dynamic_slice` / `32` / `+40px` | `2` | Lv3烤熟瞬间向上弹起推送卷饼的镀铬弹簧架 |
| `TEX_ST_FRYER_AUTOPOP_ARM` | 满级炸锅自动提篮机械臂 | `atlas_kitchen_common` | `48×86` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_FRYER` / `dynamic_slice` / `42` / `+40px` | `3` | Lv3熟透自动升篮沥油倾倒入传菜槽的液压臂 |
| `TEX_ST_DRINK_AUTOCUP_ARM` | 满级饮料机自动抓杯滑臂 | `atlas_kitchen_common` | `52×68` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_DRINK` / `dynamic_slice` / `34` / `+48px` | `3` | Lv3自动从杯筒拉出空杯置入喷嘴下的机械夹 |
| `TEX_ST_SINK_SOAP_BOTTLE` | 水槽边卡通洗洁精与海绵装饰 | `atlas_kitchen_common` | `44×48` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_SINK` / `static_bake` / `24` / `+42px` | `1` | 柠檬黄海绵块与绿色洗洁精小瓶微缩细节 |
| `TEX_ST_COUNTER_FIRE_RING` | 着火工位地面炽红火光漫反射 | `atlas_kitchen_common` | `124×92` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_VFX_FIRE` / `vfx_add` / `15` / `+0px` | `2` | 起火柜体四周地砖上跳动的温暖橘红环境映光 |

## 三、 4 大主题动态机关、安保与环境交互贴图（共 48 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_PROP_ALARM_SIREN_LV1` | 柜台防盗警报器与击打棒(UPG_SEC_01) | `atlas_ch1_street` | `64×72` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_SECURITY` / `dynamic_slice` / `24` / `+10px` | `1` | 装在柜台左角的红色圆顶警报灯与卡通海绵警棍 |
| `TEX_PROP_ALARM_FLASH_RED` | 防盗警报爆闪红光环 | `atlas_ch1_street` | `96×96` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_SECURITY` / `vfx_add` / `26` / `+20px` | `4` | 小偷或逃单乞丐触发时的4帧红光旋转闪烁 |
| `TEX_PROP_LASER_EMITTER` | 激光驱贼发射柱(UPG_SEC_02) | `atlas_ch1_street` | `48×72` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_SECURITY` / `dynamic_slice` / `25` / `+10px` | `1` | 蓝紫科技感微型自动电击防盗塔，令小偷不敢靠近 |
| `TEX_PROP_AUTOCASH_VACUUM` | 磁吸自动收银机(UPG_SEC_02) | `atlas_ch1_street` | `84×76` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_SECURITY` / `dynamic_slice` / `25` / `+10px` | `2` | 复古黄铜收银机改装磁力漏斗，2帧欢快吞币动画 |
| `TEX_PROP_AUTOCASH_BEAM` | 自动收银金色磁吸光束 | `atlas_vfx_props` | `160×64` | `(0.0, 0.5)` | `L07_World_VFX_Lighting` | `SG_SECURITY` / `vfx_add` / `28` / `+12px` | `4` | 吸附柜台金币飞入收银机的4帧金光气流 |
| `TEX_PROP_CLOSING_SHUTTER` | 打烊金属卷帘门闸板 | `atlas_ch1_street` | `750×250` | `(0.5, 0.0)` | `L09_Diegetic_UI_And_HUD` | `SG_SHUTTER` / `dynamic_slice` / `10` / `+0px` | `1` | 倒计时00:00从上区窗沿轰然降下的波纹铁卷帘门 |
| `TEX_GIM_CONVEYOR_STRAIGHT_H` | 水平直线传送带履带 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧连续平滑滚动的深灰橡胶条纹传送带 |
| `TEX_GIM_CONVEYOR_STRAIGHT_V` | 纵向直线传送带履带 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧纵向滚动传送带，带两侧亮银导轨 |
| `TEX_GIM_CONVEYOR_CORNER_NE` | 传送带转角-东北弯轨 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧90°弧形滚轮转向传送带 |
| `TEX_GIM_CONVEYOR_CORNER_NW` | 传送带转角-西北弯轨 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧90°西北向弧形传送带 |
| `TEX_GIM_CONVEYOR_CORNER_SE` | 传送带转角-东南弯轨 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧90°东南向弧形传送带 |
| `TEX_GIM_CONVEYOR_CORNER_SW` | 传送带转角-西南弯轨 | `atlas_ch2_truck` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `6` / `+0px` | `4` | 4帧90°西南向弧形传送带 |
| `TEX_GIM_CONVEYOR_ARROW_FWD` | 传送带顺行荧光绿方向标 | `atlas_ch2_truck` | `48×36` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `8` / `+2px` | `2` | 清晰指示物品移动方向的明亮箭头 |
| `TEX_GIM_CONVEYOR_ARROW_REV` | 传送带反转亮橙方向标 | `atlas_ch2_truck` | `48×36` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `8` / `+2px` | `2` | 按下反转开关后变色为亮橙色的逆行箭头 |
| `TEX_GIM_SWITCH_FLOOR_UP` | 传送带反转脚踏开关-弹起 | `atlas_ch2_truck` | `68×52` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `9` / `+4px` | `1` | 高耸鲜红圆形大脚踏按钮，印有双向循环图标 |
| `TEX_GIM_SWITCH_FLOOR_DOWN` | 传送带反转脚踏开关-踩下 | `atlas_ch2_truck` | `68×52` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_CONVEYOR` / `dynamic_slice` / `9` / `+2px` | `1` | 踩踏压平变绿并发光的开关状态 |
| `TEX_GIM_TRUCK_SPLIT_WARN` | 餐车即将分离红黄警示灯柱 | `atlas_ch2_truck` | `44×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_TRUCK_WARN` / `dynamic_slice` / `30` / `+0px` | `2` | 分离前3秒滴答旋转闪烁的车厢警示柱 |
| `TEX_GIM_PEDESTRIAN_A` | 横穿马路路人甲(推挤障碍) | `atlas_ch2_truck` | `76×108` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_PEDESTRIAN` / `paper_doll` / `35` / `+0px` | `4` | 戴耳机低头看手机的Q版行人，碰撞会推开厨师 |
| `TEX_GIM_PEDESTRIAN_B` | 横穿马路滑板少年乙 | `atlas_ch2_truck` | `78×110` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_PEDESTRIAN` / `paper_doll` / `35` / `+0px` | `4` | 踩滑板快速穿过斑马线的快节奏干扰行人 |
| `TEX_GIM_TRAFFIC_CONE` | 路障反光雪糕筒 | `atlas_ch2_truck` | `48×60` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_TRUCK_WARN` / `static_bake` / `15` / `+0px` | `1` | 橙白相间交通锥，用于清晰围合道路危险边缘 |
| `TEX_GIM_SLIDE_RAIL_H` | 海盗船横向柜台滑轨凹槽 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SLIDE` / `static_bake` / `5` / `+0px` | `1` | 嵌入木甲板的黄铜金属滑槽，预告灶台左右滑动轨迹 |
| `TEX_GIM_SLIDE_RAIL_V` | 海盗船纵向柜台滑轨凹槽 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SLIDE` / `static_bake` / `5` / `+0px` | `1` | 嵌入橡木甲板的纵向黄铜金属滑槽与双排铆钉 |
| `TEX_GIM_SLIDE_WHEEL_BASE` | 可滑动灶台底部万向铜轮 | `atlas_ch3_pirate` | `96×36` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_SLIDE` / `dynamic_slice` / `6` / `+0px` | `2` | 装在可移动海盗灶台底部的2帧滚动黄铜轮 |
| `TEX_GIM_TILT_WARN_ARROW` | 甲板即将倾斜波浪预警标 | `atlas_ch3_pirate` | `120×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_SLIDE` / `ui_icon` / `30` / `+0px` | `2` | 倾斜前3秒在箱庭左右边缘闪现的大号船舵摇摆箭头 |
| `TEX_GIM_ICE_TILE_OVERLAY` | 湿滑寒冰覆盖地砖层 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_ICE` / `static_bake` / `7` / `+0px` | `1` | 晶莹天蓝#93C5FD带斜向反光裂纹的打滑冰面贴图 |
| `TEX_GIM_ICE_FROST_CORNER` | 冰面边缘霜花装饰角 | `atlas_ch3_pirate` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_ICE` / `static_bake` / `8` / `+0px` | `1` | 柔化冰砖与木甲板交界处的白色冰霜边缘 |
| `TEX_GIM_RAT_HOLE_WALL` | 船舱墙根偷菜鼠洞口 | `atlas_ch3_pirate` | `56×52` | `(0.5, 1.0)` | `L04_Diorama_Back_Walls` | `SG_RAT` / `static_bake` / `20` / `+0px` | `1` | 经典拱形黑漆老鼠洞，刷新前洞内亮起两只小黄眼 |
| `TEX_GIM_RAT_HOLE_EYES` | 鼠洞刷新前狡黠发光鼠眼 | `atlas_ch3_pirate` | `36×20` | `(0.5, 0.5)` | `L04_Diorama_Back_Walls` | `SG_RAT` / `dynamic_slice` / `22` / `+8px` | `2` | 2帧眨眼预警动画，提示2秒后老鼠出洞 |
| `TEX_GIM_TURNTABLE_RING` | 中央指南针大转盘底环(2x2) | `atlas_ch3_pirate` | `176×136` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_TURNTABLE` / `dynamic_slice` / `7` / `+0px` | `4` | 黄铜镶边海图罗盘圆形机械转盘，每15s旋转90° |
| `TEX_GIM_TURNTABLE_NEEDLE` | 罗盘转盘中心红金指针 | `atlas_ch3_pirate` | `96×74` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_TURNTABLE` / `dynamic_slice` / `9` / `+2px` | `1` | 清晰标示当前旋转方向的红金星芒指针 |
| `TEX_GIM_TURNTABLE_GEAR` | 转盘咬合黄铜齿轮边 | `atlas_ch3_pirate` | `44×44` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_TURNTABLE` / `dynamic_slice` / `6` / `+0px` | `4` | 转盘四角裸露咬合旋转的微型机械齿轮 |
| `TEX_GIM_WAVE_SPLASH_WARN` | 海怪巨浪拍船红边预警 | `atlas_ch3_pirate` | `168×84` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_KRAKEN` / `vfx_add` / `16` / `+0px` | `4` | 3-5关巨浪拍打前在侧舷泛起的白浪预警带 |
| `TEX_GIM_KRAKEN_TENTACLE` | 海怪紫红触手拍击障碍 | `atlas_ch3_pirate` | `112×148` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_KRAKEN` / `dynamic_slice` / `40` / `+0px` | `4` | 3-5 Boss关探出船舷短暂封锁1格通道的滑稽卡通章鱼触手 |
| `TEX_GIM_ANCHOR_DECAL` | 铁锚禁停标志地花 | `atlas_ch3_pirate` | `64×48` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SLIDE` / `static_bake` / `4` / `+0px` | `1` | 标识滑动柜台止停位的深色铁锚印记 |
| `TEX_GIM_PORTAL_A_BASE` | 青色飞毯传送门A地基魔阵 | `atlas_ch4_volcano` | `84×68` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_PORTAL` / `dynamic_slice` / `8` / `+0px` | `4` | 4帧旋转青蓝符文星阵，连接左右孤岛A对传送点 |
| `TEX_GIM_PORTAL_A_SWIRL` | 青色传送门A悬浮能量旋涡 | `atlas_ch4_volcano` | `88×96` | `(0.5, 0.8)` | `L07_World_VFX_Lighting` | `SG_PORTAL` / `vfx_add` / `20` / `+12px` | `4` | 4帧青色螺旋魔法光幕，人或抛投生料穿过瞬移 |
| `TEX_GIM_PORTAL_B_BASE` | 紫红飞毯传送门B地基魔阵 | `atlas_ch4_volcano` | `84×68` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_PORTAL` / `dynamic_slice` / `8` / `+0px` | `4` | 4帧旋转品红符文星阵，双门配对清晰区分A/B通道 |
| `TEX_GIM_PORTAL_B_SWIRL` | 紫红传送门B悬浮能量旋涡 | `atlas_ch4_volcano` | `88×96` | `(0.5, 0.8)` | `L07_World_VFX_Lighting` | `SG_PORTAL` / `vfx_add` / `20` / `+12px` | `4` | 4帧品红能量漩涡，与青门高对比防误走 |
| `TEX_GIM_PORTAL_CARPET_EDGE` | 传送门四角流苏魔毯框 | `atlas_ch4_volcano` | `88×70` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_PORTAL` / `static_bake` / `7` / `+0px` | `1` | 金色飞毯织边装饰，贴合中东魔法主题 |
| `TEX_GIM_LAVA_GRATE_IDLE` | 火山熔岩喷口格栅-休眠态 | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_LAVA_GRATE` / `dynamic_slice` / `7` / `+0px` | `1` | 厚黑铁网地格，底部隐约透出暗红微光，此时可安全通行 |
| `TEX_GIM_LAVA_GRATE_WARN` | 熔岩喷口格栅-喷发前2s红热预警 | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_LAVA_GRATE` / `dynamic_slice` / `8` / `+0px` | `4` | 4帧铁网急速烧红并冒出橙黄火星，警告厨师立即撤离 |
| `TEX_GIM_LAVA_GRATE_ERUPT` | 熔岩喷口格栅-烈焰岩浆柱喷发 | `atlas_ch4_volcano` | `92×132` | `(0.5, 0.85)` | `L07_World_VFX_Lighting` | `SG_LAVA_GRATE` / `vfx_add` / `30` / `+0px` | `4` | 4帧冲天炽热熔岩火柱，喷发4s期间封锁该格并烧毁滞留物 |
| `TEX_GIM_SINK_TILE_INTACT` | 沉降玄武岩浮桥砖-稳固态 | `atlas_ch4_volcano` | `84×68` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SINK_TILE` / `dynamic_slice` / `6` / `+4px` | `1` | 浮于岩浆池上的完整菱纹玄武岩石板 |
| `TEX_GIM_SINK_TILE_CRACK` | 沉降玄武岩浮桥砖-踩踏龟裂颤动 | `atlas_ch4_volcano` | `84×68` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SINK_TILE` / `dynamic_slice` / `6` / `+2px` | `2` | 厨师踏上1.5s后裂出熔岩红缝并剧烈抖动预警 |
| `TEX_GIM_SINK_TILE_SUBMERGED` | 沉降玄武岩砖-没入岩浆气泡态 | `atlas_ch4_volcano` | `84×64` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_SINK_TILE` / `dynamic_slice` / `4` / `+0px` | `4` | 沉没4s期间仅剩冒泡熔岩圈，随后重新升起复位 |
| `TEX_GIM_PORTAL_SHIFT_RING` | 传送门配对切换金色沙漏环 | `atlas_ch4_volcano` | `96×96` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_PORTAL` / `vfx_add` / `24` / `+14px` | `4` | 4-3关传送门位置互换前的3秒金色光圈预告 |
| `TEX_GIM_MAGIC_CARPET_BRIDGE` | 定时往返悬浮魔毯桥 | `atlas_ch4_volcano` | `92×72` | `(0.5, 0.5)` | `L02_Floor_Grid_And_Decals` | `SG_PORTAL` / `dynamic_slice` / `9` / `+8px` | `2` | 飘浮在岩浆深渊上周期往返的紫金流苏飞毯 |
| `TEX_GIM_VOLCANO_HEAT_SHIMMER` | 火山高温热浪折射微纹 | `atlas_ch4_volcano` | `128×96` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_LAVA_GRATE` / `vfx_add` / `12` / `+0px` | `4` | 极微透明上升热浪弧线，烘托终章炙热氛围 |

## 四、 食材多态、14 层卷饼堆叠、容器三明治与前景案板（共 112 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_WB_SLAB_WOOD_BASE` | 下区前景胡桃木质案板底板 | `atlas_workbench_food` | `750×394` | `(0.5, 0.0)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `static_bake` / `0` / `+0px` | `1` | 温润手绘橡木纹前景操作台板，顶边带立体木沿与阴影接缝 |
| `TEX_WB_BOTTOM_SAFE_SKIRT` | 底部Home条防误触装饰木裙边 | `atlas_workbench_food` | `750×48` | `(0.5, 1.0)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `static_bake` / `2` / `+0px` | `1` | 贴合全面屏底部的34px+深色雕花木裙，视觉隔离系统手势区 |
| `TEX_WB_ROLLING_MAT` | 中央卷饼硅胶木质主操作垫 | `atlas_workbench_food` | `252×212` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `static_bake` / `5` / `+0px` | `1` | 浅米色带微缩网格刻线的240x200核心叠料卷饼工作垫 |
| `TEX_WB_WRAP_STAGING_SLOT` | 下区卷饼压烤回流与待套袋双暂存槽 | `atlas_workbench_food` | `148×164` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `static_bake` / `6` / `+0px` | `1` | 卷饼垫与纸袋堆之间的双工位待套袋/压烤回流暂存槽，防止覆盖正在铺料的饼皮 |
| `TEX_WB_BIN_STD` | 标准不锈钢案板配料槽 | `atlas_workbench_food` | `104×104` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `static_bake` / `8` / `+0px` | `1` | 圆角不锈钢凹槽容器，用于盛放烤肉/黄瓜/番茄/芝士/薯条 |
| `TEX_WB_BIN_UPGRADED_LV1` | 顺手快加配料槽Lv1(UPG_TOP_01) | `atlas_workbench_food` | `108×108` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `static_bake` / `8` / `+0px` | `1` | 加宽倾角铜边配料槽，自带快抓勺视觉提示 |
| `TEX_WB_BIN_UPGRADED_LV2` | 磁悬浮极速配料槽Lv2(UPG_TOP_02) | `atlas_workbench_food` | `112×112` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `static_bake` / `8` / `+0px` | `1` | 发光蓝金科技边大容量极速料槽，点击零延迟喷料 |
| `TEX_WB_TORTILLA_STACK` | 案板左侧面饼皮叠堆 | `atlas_workbench_food` | `108×108` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `10` / `+0px` | `3` | 3帧对应满/半/空饼皮叠高度，点击即向中央铺出新饼 |
| `TEX_WB_TORTILLA_DISPENSER` | 自动发饼机滑轨(UPG_WRAP_01) | `atlas_workbench_food` | `120×118` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `12` / `+0px` | `2` | 不锈钢恒温饼盒与自动推进机械拨片 |
| `TEX_WB_ROLLER_ARM` | 一键卷饼折叠机械臂(UPG_WRAP_02) | `atlas_workbench_food` | `260×44` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `dynamic_slice` / `14` / `+0px` | `3` | 置于卷饼垫下缘的镀铬快捷翻折滚轴，单击瞬间卷成圆筒 |
| `TEX_WB_SLEEVE_STACK` | 红白条纹包装纸袋堆 | `atlas_workbench_food` | `104×104` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `static_bake` / `10` / `+0px` | `1` | 案板右下角整齐码放的经典中东沙威玛纸袋叠 |
| `TEX_WB_PACKER_SEMI` | 半自动纸袋套袋器(UPG_WRAP_03) | `atlas_workbench_food` | `112×112` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `12` / `+0px` | `2` | 带弹簧弹射口的风动开袋器，单击即飞套卷饼 |
| `TEX_WB_PACKER_AUTO` | 全自动打包出餐滑轨(UPG_WRAP_04) | `atlas_workbench_food` | `136×124` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `4` | 金边全自动封袋滑道，卷好自动套袋并送入右上快取出餐位 |
| `TEX_WB_CUSTOM_SCANNER` | 自选口味防错扫描灯带(UPG_TOP_05) | `atlas_workbench_food` | `252×24` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `dynamic_slice` / `15` / `+0px` | `2` | 装在案板顶沿的智能灯条，实时锁红当前焦点顾客的忌口料槽 |
| `TEX_WB_SIDE_SLOT_MAT` | 案板右侧副食与饮品成品位垫 | `atlas_workbench_food` | `184×248` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `static_bake` / `5` / `+0px` | `1` | 分格陈列薯条/橙汁/可乐/克比/巴斯布萨/扁豆汤的防滑保温垫 |
| `TEX_WB_BIN_EMPTY_PULSE` | 空料槽红框缺货警示脉动 | `atlas_workbench_food` | `108×108` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `vfx_add` / `25` / `+0px` | `2` | 料槽归零时闪烁的柔和红边与向上指往中区补货小箭头 |
| `TEX_WB_FEED_OLDMAN_SLOT` | 右下角废饼喂老头快捷投喂框 | `atlas_workbench_food` | `88×88` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `16` / `+0px` | `2` | 绘有老头张大嘴的趣味图标，拖入错料废饼触发8s加速 |
| `TEX_WB_SAUCE_MAYO_IDLE` | 蒜香白酱挤酱瓶-静置 | `atlas_workbench_food` | `64×112` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `18` / `+0px` | `1` | 奶白透明软塑尖嘴挤酱瓶，瓶身印蒜头萌图 |
| `TEX_WB_SAUCE_MAYO_SQUEEZE` | 蒜香白酱挤酱瓶-倒置挤压态 | `atlas_workbench_food` | `76×104` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `60` / `+0px` | `2` | 瓶身向内凹陷挤压并喷出白色酱线的手势跟随图 |
| `TEX_WB_SAUCE_POMEGRANATE` | 石榴糖浆精选瓶-静置(UPG_TOP_03) | `atlas_workbench_food` | `64×116` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `18` / `+0px` | `1` | 红宝石玻璃质地石榴糖浆长颈瓶，金色腰标 |
| `TEX_WB_SAUCE_POM_SQUEEZE` | 石榴糖浆瓶-倾倒淋酱态 | `atlas_workbench_food` | `76×108` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `60` / `+0px` | `2` | 瓶身倾斜45°流出晶莹深红石榴糖浆细丝 |
| `TEX_WB_SAUCE_POM_NOZZLE` | 智能石榴酱一键喷嘴(UPG_TOP_04) | `atlas_workbench_food` | `74×122` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `18` / `+0px` | `2` | 镀金自动泵压定量喷头，单击即可瞬喷均匀Z字石榴酱 |
| `TEX_WB_SAUCE_HARISSA_IDLE` | 火山哈里萨辣酱瓶-静置 | `atlas_workbench_food` | `64×112` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `18` / `+0px` | `1` | 炽红火焰标签辣酱挤瓶，瓶口微冒热辣红气 |
| `TEX_WB_SAUCE_HARISSA_SQUEEZE` | 火山辣酱瓶-挤压态 | `atlas_workbench_food` | `76×104` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `60` / `+0px` | `2` | 倒置喷出烈焰橙红辣酱的挤压手势态 |
| `TEX_WB_SAUCE_KETCHUP_IDLE` | 番茄酱挤瓶-薯条专用静置 | `atlas_workbench_food` | `58×102` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `18` / `+0px` | `1` | 鲜红番茄酱小挤瓶，置于副食薯条槽旁 |
| `TEX_WB_SAUCE_KETCHUP_SQUEEZE` | 番茄酱挤瓶-挤压态 | `atlas_workbench_food` | `70×96` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `dynamic_slice` / `60` / `+0px` | `2` | 向薯条盒顶挤出鲜红番茄酱漩涡的手势态 |
| `TEX_WRAP_L00_SHADOW` | 卷饼堆叠L00-饼皮案板投影 | `atlas_workbench_food` | `210×186` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `30` / `+0px` | `1` | 圆形薄饼在木垫上的暖棕柔焦投影 |
| `TEX_WRAP_L01_TORTILLA_OPEN` | 卷饼堆叠L01-平铺中东薄饼皮 | `atlas_workbench_food` | `204×188` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `31` / `+0px` | `1` | 直径186px微焦麦香米白圆饼，带手工烘烤气泡斑点 |
| `TEX_WRAP_L02_MAYO_SMEAR` | 卷饼堆叠L02-蒜香白酱底抹层 | `atlas_workbench_food` | `164×132` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `32` / `+2px` | `1` | 浓稠奶白色S形厚抹蒜香白酱，带柔和暖白高光 |
| `TEX_WRAP_L03_MEAT_1X` | 卷饼堆叠L03-标准单份沙威玛烤肉堆 | `atlas_workbench_food` | `168×126` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `33` / `+4px` | `1` | 交错叠放的焦褐油亮烤肉条，纹理清晰诱人 |
| `TEX_WRAP_L03_MEAT_2X` | 卷饼堆叠L03-双倍爆满烤肉山(MOD_DOUBLE_MEAT) | `atlas_workbench_food` | `184×144` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `33` / `+6px` | `1` | 高耸外溢的超丰盛双份烤肉堆，一眼辨别双倍肉订单 |
| `TEX_WRAP_L04_FRIES_FILL` | 卷饼堆叠L04-卷内金黄脆薯条层 | `atlas_workbench_food` | `156×114` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `34` / `+8px` | `1` | 5根斜排铺在烤肉上的酥脆金黄薯条 |
| `TEX_WRAP_L05_PICKLES` | 卷饼堆叠L05-翠绿酸黄瓜切片层 | `atlas_workbench_food` | `156×112` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `35` / `+10px` | `1` | 4片锯齿波浪边鲜绿酸黄瓜圆片，带来极佳色彩点缀 |
| `TEX_WRAP_L06_TOMATO_ONION` | 卷饼堆叠L06-鲜切番茄丁与紫洋葱圈 | `atlas_workbench_food` | `158×114` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `36` / `+12px` | `1` | 红润多汁番茄丁搭配脆爽紫洋葱环 |
| `TEX_WRAP_L07_CHEESE_SLICE` | 卷饼堆叠L07-金黄微融切达芝士片 | `atlas_workbench_food` | `152×108` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `37` / `+14px` | `1` | 两片半融下拉丝的亮橙黄三角芝士覆层 |
| `TEX_WRAP_L08_POMEGRANATE` | 卷饼堆叠L08-宝石红石榴糖浆Z字淋酱 | `atlas_workbench_food` | `160×116` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `38` / `+16px` | `1` | 极具光泽感的暗红石榴糖浆Z形细流，带亮白反光点 |
| `TEX_WRAP_L09_HARISSA_SPICY` | 卷饼堆叠L09-火山哈里萨爆辣淋酱 | `atlas_workbench_food` | `160×116` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `39` / `+18px` | `1` | 火红带辣椒籽的浓郁辣酱涂纹 |
| `TEX_WRAP_L10_FOLD_ANIM` | 卷饼堆叠L10-向上卷折过渡帧 | `atlas_workbench_food` | `204×188` | `(0.5, 0.55)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `40` / `+10px` | `2` | 2帧饼皮左右与下缘向上收拢包住内馅的流畅卷曲动画 |
| `TEX_WRAP_L11_ROLLED_PLAIN` | 卷饼堆叠L11-常规成型圆柱卷饼 | `atlas_workbench_food` | `116×178` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `41` / `+10px` | `1` | 紧实饱满的原味圆柱卷饼，顶口微露诱人烤肉与翠绿黄瓜 |
| `TEX_WRAP_L11_ROLLED_GRILLED` | 卷饼堆叠L11-焦香压烤烙纹卷饼 | `atlas_workbench_food` | `116×178` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `41` / `+10px` | `1` | 表面烙出4道深褐金脆帕尼尼烤痕的压烤卷饼 |
| `TEX_WRAP_L11_ROLLED_BURNED` | 卷饼堆叠L11-烤焦炭黑废卷饼 | `atlas_workbench_food` | `116×178` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `41` / `+10px` | `1` | 通体焦黑龟裂冒黑烟的废卷饼，不可交付顾客 |
| `TEX_WRAP_L12_SLEEVE_BACK` | 卷饼堆叠L12-红白纸袋后侧内壁(三明治底层) | `atlas_workbench_food` | `126×148` | `(0.5, 0.68)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `sandwich_back` / `40` / `+8px` | `1` | 置于L11卷饼本体之后的纸袋后壁与内衬阴影 |
| `TEX_WRAP_L13_SLEEVE_FRONT` | 卷饼堆叠L13-红白纸袋前外袋身(三明治顶层) | `atlas_workbench_food` | `126×148` | `(0.5, 0.68)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `sandwich_front` / `43` / `+12px` | `1` | 覆盖卷饼下半70%的经典红白斜条纹纸袋前片，带沙威玛圆标，完美露出卷饼顶口 |
| `TEX_WRAP_MINI_ICON_PACKAGED` | 成品卷饼中区便携缩略图 | `atlas_workbench_food` | `64×72` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_WRAP_STACK` / `dynamic_slice` / `45` / `+20px` | `1` | 厨师在中区手持或放置在压烤盘/传菜台上的微缩比例成品卷饼 |
| `TEX_ING_RAW_MEAT_BLOCK` | 生腌烤肉补充肉柱块 | `atlas_workbench_food` | `64×74` | `(0.5, 0.7)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 中区搬运的层叠生腌肉柱，用于换空烤肉架 |
| `TEX_ING_SHAVED_MEAT_BOWL` | 现削烤肉中区传菜盆 | `atlas_workbench_food` | `68×52` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 装满热腾腾烤肉片的银盆，送往传菜台补给下区 |
| `TEX_ING_RAW_TORTILLA_PACK` | 面饼皮原料整包 | `atlas_workbench_food` | `64×52` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 牛皮纸捆扎的5张叠装面饼皮，支持中区抛投 |
| `TEX_ING_RAW_POTATO` | 生马铃薯(可抛投) | `atlas_workbench_food` | `52×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 圆胖土黄带泥点的整颗生土豆，高对比易追踪抛物线 |
| `TEX_ING_CHOPPED_POTATO` | 切条生薯条堆(可抛投) | `atlas_workbench_food` | `60×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 切好的浅鹅黄生薯条，可直接抛入油炸锅 |
| `TEX_ING_COOKED_FRIES_PILE` | 炸熟金黄脆薯条堆 | `atlas_workbench_food` | `62×50` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 刚出锅滴油的金黄酥脆薯条 |
| `TEX_ING_BURNED_FRIES` | 炸焦炭黑薯条废料 | `atlas_workbench_food` | `60×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 焦黑冒烟废薯条，需扔入废料桶 |
| `TEX_ING_RAW_TOMATO_ONION` | 整颗生番茄与紫洋葱(可抛投) | `atlas_workbench_food` | `62×52` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 鲜红番茄配半颗亮紫洋葱组合生料 |
| `TEX_ING_CHOPPED_TOMATO_ONION` | 鲜切番茄洋葱丁碗 | `atlas_workbench_food` | `64×50` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 红紫交错的新鲜切丁，供卷饼与扁豆汤两用 |
| `TEX_ING_RAW_CHEESE_BLOCK` | 整块生切达芝士(可抛投) | `atlas_workbench_food` | `56×50` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 经典卡通多孔金黄三角芝士块 |
| `TEX_ING_SLICED_CHEESE` | 切好芝士片叠 | `atlas_workbench_food` | `58×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 4片薄切亮黄芝士叠 |
| `TEX_ING_PICKLE_JAR` | 酸黄瓜补给大罐 | `atlas_workbench_food` | `54×64` | `(0.5, 0.75)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 透明玻璃罐装满翠绿酸黄瓜 |
| `TEX_ING_PICKLE_SLICED` | 切片酸黄瓜小碗 | `atlas_workbench_food` | `60×46` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 波浪绿瓜片补料碗 |
| `TEX_ING_RAW_KIBBEH` | 生克比肉丸坯 | `atlas_workbench_food` | `58×46` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 浅米棕待炸中东碎麦肉丸坯 |
| `TEX_ING_COOKED_KIBBEH` | 香脆炸克比成品 | `atlas_workbench_food` | `60×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 外皮金棕香脆的3颗克比肉丸 |
| `TEX_ING_BURNED_KIBBEH` | 炸糊黑炭克比 | `atlas_workbench_food` | `58×46` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 炭黑冒烟焦克比 |
| `TEX_ING_BASBOUSA_PIECE` | 蜜糖巴斯布萨甜点单块 | `atlas_workbench_food` | `64×56` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_SNACK_ITEM` / `dynamic_slice` / `50` / `+0px` | `1` | 菱形浇蜜蛋糕配中央整颗白杏仁，闪烁治愈微光，拖喂急躁顾客 |
| `TEX_ING_ORANGE_JUICE_BOX` | 冰镇盒装橙汁单盒 | `atlas_workbench_food` | `60×88` | `(0.5, 0.75)` | `L08_Foreground_Workbench_Tray` | `SG_DRINK_ITEM` / `dynamic_slice` / `45` / `+0px` | `1` | 鲜橙色纸盒配白色弯吸管与水珠凝露，直接拖给顾客 |
| `TEX_ING_ORANGE_JUICE_PACK4` | 中区搬运4联装橙汁提盒 | `atlas_workbench_food` | `68×62` | `(0.5, 0.7)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 塑料提手捆装的4盒橙汁补给件 |
| `TEX_ING_EMPTY_SODA_CUP` | 空透明汽水杯 | `atlas_workbench_food` | `48×64` | `(0.5, 0.75)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 待接汽水的透明塑料杯 |
| `TEX_ING_LENTIL_SPICE_BAG` | 香料扁豆生料包(可抛投) | `atlas_workbench_food` | `56×56` | `(0.5, 0.7)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 系红绳的小麻袋，袋口露出红扁豆 |
| `TEX_ING_BURNED_SLOP` | 通用焦黑未知废渣 | `atlas_workbench_food` | `60×48` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_ITEM` / `dynamic_slice` / `40` / `+20px` | `1` | 冒紫绿诡异黑烟的炭化餐厨废料 |
| `TEX_ING_PLATE_CLEAN` | 洁净白瓷餐盘 | `atlas_workbench_food` | `68×44` | `(0.5, 0.6)` | `L06_Kitchen_YSorted_Entities` | `SG_PLATE` / `sandwich_back` / `35` / `+20px` | `1` | 闪亮釉面圆形白瓷盘 |
| `TEX_ING_PLATE_DIRTY` | 油渍残渣脏餐盘 | `atlas_workbench_food` | `68×44` | `(0.5, 0.6)` | `L06_Kitchen_YSorted_Entities` | `SG_PLATE` / `sandwich_back` / `35` / `+20px` | `1` | 沾染褐酱渍的待洗脏盘 |
| `TEX_ING_BOWL_CLEAN` | 洁净巴扎几何瓷汤碗 | `atlas_workbench_food` | `64×52` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP_BOWL` / `sandwich_back` / `35` / `+20px` | `1` | 蓝金纹干净深汤碗，可从汤锅盛取扁豆汤 |
| `TEX_ING_BOWL_DIRTY` | 油污脏汤碗(需水槽洗净) | `atlas_workbench_food` | `64×52` | `(0.5, 0.65)` | `L06_Kitchen_YSorted_Entities` | `SG_SOUP_BOWL` / `sandwich_back` / `35` / `+20px` | `1` | 碗壁糊着干涸汤渍与苍蝇纹的脏碗 |
| `TEX_CONT_FRYBOX_SHADOW` | 薯条盒案板投影 | `atlas_workbench_food` | `92×54` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `food_stack` / `30` / `+0px` | `1` | 红薯条盒落于台面的柔影 |
| `TEX_CONT_FRYBOX_BACK` | 红色薯条盒后背高壁 | `atlas_workbench_food` | `88×108` | `(0.5, 0.75)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `sandwich_back` / `32` / `+0px` | `1` | 经典麦当劳式弧形高背红盒内衬，置于薯条之后 |
| `TEX_CONT_FRYBOX_FILL_GOLD` | 盒内炸熟金黄薯条扇形堆 | `atlas_workbench_food` | `84×88` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `sandwich_fill` / `35` / `+18px` | `1` | 10余根高低错落的金黄香脆薯条 |
| `TEX_CONT_FRYBOX_KETCHUP` | 薯条盒顶番茄酱漩涡(MOD_KETCHUP) | `atlas_workbench_food` | `64×42` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `food_stack` / `38` / `+36px` | `1` | 挤在薯条顶端的亮红反光番茄酱波浪 |
| `TEX_CONT_FRYBOX_FRONT` | 红色薯条盒前弧口袋身 | `atlas_workbench_food` | `88×76` | `(0.5, 0.8)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `sandwich_front` / `42` / `+0px` | `1` | 前侧低弧口红盒身配金色卷饼笑脸Logo，夹住薯条下半部 |
| `TEX_CONT_CUP_SHADOW` | 饮料杯投影 | `atlas_workbench_food` | `76×44` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `food_stack` / `30` / `+0px` | `1` | 圆形杯底阴影 |
| `TEX_CONT_CUP_BACK` | 透明饮料杯后壁 | `atlas_workbench_food` | `76×114` | `(0.5, 0.8)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_back` / `32` / `+0px` | `1` | 淡蓝灰半透明塑料杯后壁轮廓 |
| `TEX_CONT_CUP_LIQUID_COLA` | 杯内焦糖气泡可乐液柱(遮罩填充) | `atlas_workbench_food` | `64×88` | `(0.5, 1.0)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_fill` / `35` / `+8px` | `2` | 按接水进度0%-100%向上裁剪露出的气泡焦糖褐可乐液 |
| `TEX_CONT_CUP_LIQUID_ORANGE` | 杯内鲜橙汽水液柱(备用扩展) | `atlas_workbench_food` | `64×88` | `(0.5, 1.0)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_fill` / `35` / `+8px` | `2` | 明亮橘红汽水遮罩液柱 |
| `TEX_CONT_CUP_ICE_CUBES` | 液面漂浮半透冰块群 | `atlas_workbench_food` | `58×32` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_fill` / `37` / `+62px` | `1` | 随液面高度同步上浮的3颗晶莹方冰块 |
| `TEX_CONT_CUP_FRONT_GLOSS` | 饮料杯前壁高光反光层 | `atlas_workbench_food` | `76×114` | `(0.5, 0.8)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_front` / `40` / `+0px` | `1` | 覆盖在液柱前方的纯白玻璃高光弧与冷凝水珠 |
| `TEX_CONT_CUP_LID_STRAW` | 穹顶杯盖与红白斜条纹吸管 | `atlas_workbench_food` | `80×74` | `(0.5, 0.85)` | `L08_Foreground_Workbench_Tray` | `SG_COLA_CUP` / `sandwich_front` / `44` / `+78px` | `1` | 接满瞬间扣合的透明穹顶盖与俏皮斜插吸管 |
| `TEX_CONT_SOUP_SHADOW` | 热汤碗投影 | `atlas_workbench_food` | `94×52` | `(0.5, 0.65)` | `L08_Foreground_Workbench_Tray` | `SG_SOUP_BOWL` / `food_stack` / `30` / `+0px` | `1` | 巴扎青花瓷汤碗在前景木案板上的椭圆形暖棕柔影 |
| `TEX_CONT_SOUP_BOWL_BACK` | 巴扎瓷汤碗后沿与碗内壁 | `atlas_workbench_food` | `92×74` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_SOUP_BOWL` / `sandwich_back` / `32` / `+0px` | `1` | 深口陶碗后缘内壁，置于汤面之后 |
| `TEX_CONT_SOUP_FILL_LENTIL` | 碗内姜黄扁豆浓汤与香菜顶饰 | `atlas_workbench_food` | `80×44` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_SOUP_BOWL` / `sandwich_fill` / `36` / `+22px` | `2` | 2帧微微晃动的金黄扁豆汤面，中央点缀两片翠绿香菜与柠檬角 |
| `TEX_CONT_SOUP_BOWL_FRONT` | 巴扎瓷汤碗前外壁几何青花纹 | `atlas_workbench_food` | `92×54` | `(0.5, 0.78)` | `L08_Foreground_Workbench_Tray` | `SG_SOUP_BOWL` / `sandwich_front` / `42` / `+0px` | `1` | 遮盖汤面下弧的土耳其蓝金纹瓷碗前腹 |
| `TEX_CONT_SOUP_STEAM_TOP` | 热汤碗口袅袅白汽 | `atlas_workbench_food` | `76×68` | `(0.5, 1.0)` | `L08_Foreground_Workbench_Tray` | `SG_SOUP_BOWL` / `vfx_add` / `46` / `+36px` | `4` | 4帧轻柔盘旋上升的暖白蒸汽 |
| `TEX_CONT_MINI_PLATE` | 中东副食铜纹小圆碟 | `atlas_workbench_food` | `88×60` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_SNACK_PLATE` / `sandwich_back` / `32` / `+0px` | `1` | 金色滚边小点心碟 |
| `TEX_CONT_KIBBEH_PLATED` | 装碟香脆3连克比(带柠檬角) | `atlas_workbench_food` | `84×62` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_SNACK_PLATE` / `food_stack` / `36` / `+8px` | `1` | 3颗油亮克比搭配鲜黄柠檬角，直接拖给顾客 |
| `TEX_CONT_BASBOUSA_PLATED` | 装碟蜜糖巴斯布萨双块 | `atlas_workbench_food` | `84×62` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_SNACK_PLATE` / `food_stack` / `36` / `+8px` | `1` | 两块浇满金蜜的菱形糕点，配开心果碎点缀 |
| `TEX_WB_FILL_MEAT_FULL` | 案板烤肉槽-满槽肉片 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 堆满槽口的滋滋焦褐沙威玛肉片 |
| `TEX_WB_FILL_MEAT_LOW` | 案板烤肉槽-见底少量 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 仅剩槽底少许肉片，提示去中区切肉 |
| `TEX_WB_FILL_PICKLE_FULL` | 案板酸黄瓜槽-满槽 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 满槽脆嫩翠绿酸黄瓜圆片 |
| `TEX_WB_FILL_PICKLE_LOW` | 案板酸黄瓜槽-见底 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 剩余最后2片酸黄瓜 |
| `TEX_WB_FILL_TOMATO_FULL` | 案板番茄洋葱槽-满槽 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 红紫鲜艳的满槽鲜切番茄洋葱丁 |
| `TEX_WB_FILL_TOMATO_LOW` | 案板番茄洋葱槽-见底 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 槽底零星番茄碎丁 |
| `TEX_WB_FILL_CHEESE_FULL` | 案板芝士槽-满槽 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 整齐叠放的厚叠金黄切达芝士片 |
| `TEX_WB_FILL_CHEESE_LOW` | 案板芝士槽-见底 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 仅余1片斜放芝士 |
| `TEX_WB_FILL_FRIES_FULL` | 案板热薯条保温桶-满槽 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 冒着微热气满桶金黄炸薯条 |
| `TEX_WB_FILL_FRIES_LOW` | 案板热薯条保温桶-见底 | `atlas_workbench_food` | `86×82` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 桶底仅剩几根零散薯条 |
| `TEX_WB_FILL_KIBBEH_FULL` | 案板克比保温格-满格 | `atlas_workbench_food` | `82×76` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 整齐码满香脆炸克比肉丸 |
| `TEX_WB_FILL_KIBBEH_LOW` | 案板克比保温格-余1 | `atlas_workbench_food` | `82×76` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 仅剩1颗待售克比 |
| `TEX_WB_FILL_BASBOUSA_FULL` | 案板巴斯布萨甜点格-满格 | `atlas_workbench_food` | `82×76` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 晶莹蜂蜜菱形糕点满盘 |
| `TEX_WB_FILL_BASBOUSA_LOW` | 案板巴斯布萨甜点格-余1 | `atlas_workbench_food` | `82×76` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `dynamic_slice` / `14` / `+0px` | `1` | 最后1块急救甜点 |
| `TEX_WB_SAUCE_LEVEL_BAR` | 酱瓶剩余刻度液位条 | `atlas_workbench_food` | `14×54` | `(0.5, 1.0)` | `L08_Foreground_Workbench_Tray` | `SG_WB_SAUCE` / `ui_icon` / `22` / `+0px` | `1` | 贴于挤酱瓶身侧边的迷你液位指示条 |
| `TEX_WB_BIN_RED_LOCK` | 自选口味防错红叉禁点锁 | `atlas_workbench_food` | `92×92` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `ui_icon` / `28` / `+0px` | `1` | 开启UPG_TOP_05后在当前顾客忌口料槽上方半透覆盖的防误触红叉 |
| `TEX_WB_DRAG_WRAP_SHADOW` | 拖拽成品悬浮在手指下方的放大影 | `atlas_workbench_food` | `124×68` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WRAP_STACK` / `food_stack` / `58` / `+0px` | `1` | 成品被抓起离开案板时呈现浮空高度感的偏置柔影 |
| `TEX_WB_GRILL_SHORTCUT_BTN` | 下区卷饼旁压烤盘快捷发送徽标 | `atlas_workbench_food` | `74×74` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BASE` / `ui_icon` / `52` / `+0px` | `2` | 卷起后自动浮现于饼旁，单击免拖拽直接送入中区压烤盘 |
| `TEX_WB_TRASH_WARNING_RING` | 错料卷饼提示拖给老头黄绿光圈 | `atlas_workbench_food` | `112×112` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_WB_BIN` / `vfx_add` / `26` / `+0px` | `2` | 包裹错误时引导玩家拖给老头吃掉变废为宝的柔和光圈 |
| `TEX_CONT_FRYBOX_FILL_RAW` | 薯条盒异常状态-误装生白土豆 | `atlas_workbench_food` | `84×84` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `sandwich_fill` / `35` / `+18px` | `1` | 视觉容错表现，提示未炸熟不可装盒 |
| `TEX_CONT_FRYBOX_FILL_BURNED` | 薯条盒异常状态-焦黑废薯条 | `atlas_workbench_food` | `84×84` | `(0.5, 0.7)` | `L08_Foreground_Workbench_Tray` | `SG_FRYBOX` / `sandwich_fill` / `35` / `+18px` | `1` | 误装焦黑薯条态，需喂老头或丢垃圾桶 |
| `TEX_CONT_PLATE_WRAP_SERVE` | 堂食托盘装沙威玛套餐垫纸 | `atlas_workbench_food` | `120×82` | `(0.5, 0.6)` | `L08_Foreground_Workbench_Tray` | `SG_PLATE` / `sandwich_back` / `31` / `+0px` | `1` | 格子牛皮防油纸铺底木托盘，多件组合拖送特效装饰 |

## 五、 主副厨、老头帮工、偷菜鼠与 8 类顾客模块化纸娃娃（共 92 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_CHAR_SHADOW` | 中区角色通用椭圆脚底投影 | `atlas_characters_npcs` | `74×42` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_CHAR_SHARED` / `paper_doll` / `0` / `+0px` | `1` | 半透明暖黑柔和脚影 |
| `TEX_CHAR_FOOT_DUST` | 小碎步奔跑脚底扬尘 | `atlas_characters_npcs` | `48×32` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHAR_SHARED` / `paper_doll` / `5` / `+0px` | `4` | 4帧卡通小白尘团 |
| `TEX_CHAR_HANDS_CARRY` | 厨师双圆手托举食材覆层 | `atlas_characters_npcs` | `68×36` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHAR_SHARED` / `paper_doll` / `50` / `+24px` | `1` | Q版圆润小手，朝北时Z值翻至身体后层(order=18) |
| `TEX_CHAR_EMOTE_SWEAT` | 角色忙碌头顶汗滴 | `atlas_characters_npcs` | `34×34` | `(0.5, 1.0)` | `L06_Kitchen_YSorted_Entities` | `SG_CHAR_SHARED` / `paper_doll` / `62` / `+82px` | `2` | 厨房着火或订单爆满时厨师太阳穴飞出的2帧蓝色大汗珠 |
| `TEX_CHAR_EMOTE_STUN_STARS` | 撞晕头顶旋转金星圈 | `atlas_characters_npcs` | `76×36` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHAR_SHARED` / `paper_doll` / `64` / `+88px` | `4` | 4帧绕头旋转的3颗黄星，眩晕1.0s期间显示 |
| `TEX_CHAR_BUFF_SPEED_AURA` | 老头吃废饼饱餐加速绿光环 | `atlas_characters_npcs` | `92×54` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHAR_SHARED` / `vfx_add` / `4` / `+2px` | `4` | 脚下4帧疾风青绿光环，标识+25%移速8秒生效中 |
| `TEX_CHAR_SWAP_MARKER` | 当前受控厨师头顶黄三角标 | `atlas_characters_npcs` | `40×36` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_CHAR_SHARED` / `ui_icon` / `68` / `+96px` | `2` | 上下轻盈弹跳的亮黄选中指示箭头 |
| `TEX_CHAR_TAG_P1_P2` | 2P联机头顶P1蓝/P2橙徽章 | `atlas_characters_npcs` | `52×34` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_CHAR_SHARED` / `ui_icon` / `70` / `+98px` | `2` | 第1帧蓝底P1，第2帧橙底P2 |
| `TEX_CHEF_MAIN_BODY_S` | 主角厨师-朝南红围裙身躯 | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `25` / `+0px` | `4` | 4帧2头身胖嘟嘟红围裙白厨服正面小碎步 |
| `TEX_CHEF_MAIN_BODY_N` | 主角厨师-朝北背面系带身躯 | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `25` / `+0px` | `4` | 4帧背面蝴蝶结围裙带步态 |
| `TEX_CHEF_MAIN_BODY_E` | 主角厨师-朝东侧面身躯(西向镜像) | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `25` / `+0px` | `4` | 4帧侧面迈步摇摆动画 |
| `TEX_CHEF_MAIN_DASH_BLUR` | 主角冲刺残影身躯 | `atlas_characters_npcs` | `92×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `vfx_add` / `22` / `+0px` | `2` | 半透明暖白前倾冲刺拉伸剪影 |
| `TEX_CHEF_MAIN_HEAD_S` | 主角厨师-正面头型与高白厨帽 | `atlas_characters_npcs` | `82×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `35` / `+36px` | `1` | 标志性浓密小胡子+蓬松高白厨师帽 |
| `TEX_CHEF_MAIN_HEAD_N` | 主角厨师-背面头型与高白厨帽 | `atlas_characters_npcs` | `82×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `35` / `+36px` | `1` | 饱满高白厨帽背面与黑发鬓角 |
| `TEX_CHEF_MAIN_HEAD_E` | 主角厨师-侧面头型与高白厨帽 | `atlas_characters_npcs` | `82×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `35` / `+36px` | `1` | 侧面卷翘俏皮小胡子与厨帽 |
| `TEX_CHEF_MAIN_FACE_NORMAL` | 主角厨师-元气专注表情层 | `atlas_characters_npcs` | `52×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `40` / `+52px` | `1` | 亮晶晶豆豆眼与自信微笑 |
| `TEX_CHEF_MAIN_FACE_PANIC` | 主角厨师-失火慌乱大叫表情层 | `atlas_characters_npcs` | `52×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `40` / `+52px` | `1` | O型惊恐大嘴与瞪圆白眼 |
| `TEX_CHEF_MAIN_FACE_CHEER` | 主角厨师-三星连击欢呼表情层 | `atlas_characters_npcs` | `52×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_MAIN` / `paper_doll` / `40` / `+52px` | `1` | 眯成月牙的开心大笑表情 |
| `TEX_CHEF_COOP_BODY_S` | 2P联机副厨-朝南蓝条纹围裙身躯 | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `25` / `+0px` | `4` | 4帧海湾蓝条纹围裙正面走动，与1P红围裙高区分 |
| `TEX_CHEF_COOP_BODY_N` | 2P联机副厨-朝北背面身躯 | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `25` / `+0px` | `4` | 4帧背面步态 |
| `TEX_CHEF_COOP_BODY_E` | 2P联机副厨-朝东侧面身躯 | `atlas_characters_npcs` | `76×72` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `25` / `+0px` | `4` | 4帧侧面步态 |
| `TEX_CHEF_COOP_HEAD_S` | 2P联机副厨-正面头型与蓝贝雷厨帽 | `atlas_characters_npcs` | `80×78` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `35` / `+36px` | `1` | 活力扎马尾副厨与斜戴蓝厨帽 |
| `TEX_CHEF_COOP_HEAD_N` | 2P联机副厨-背面头型与马尾 | `atlas_characters_npcs` | `80×78` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `35` / `+36px` | `1` | 摆动小马尾背面头型 |
| `TEX_CHEF_COOP_HEAD_E` | 2P联机副厨-侧面头型 | `atlas_characters_npcs` | `80×78` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `35` / `+36px` | `1` | 蓝贝雷厨帽与俏皮跃动高马尾的侧面Q版头型 |
| `TEX_CHEF_COOP_FACE_NORMAL` | 2P副厨-元气笑容表情层 | `atlas_characters_npcs` | `52×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `40` / `+52px` | `1` | 俏皮吐舌元气表情 |
| `TEX_CHEF_COOP_FACE_PANIC` | 2P副厨-手忙脚乱表情层 | `atlas_characters_npcs` | `52×34` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_CHEF_COOP` / `paper_doll` / `40` / `+52px` | `1` | 螺旋眼冒汗表情 |
| `TEX_NPC_OLDMAN_BODY_S` | 老头帮工-朝南棕色马甲身躯 | `atlas_characters_npcs` | `74×70` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `25` / `+0px` | `4` | 4帧微驼背勤恳小跑的经典沙威玛老头身躯 |
| `TEX_NPC_OLDMAN_BODY_N` | 老头帮工-朝北背面身躯 | `atlas_characters_npcs` | `74×70` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `25` / `+0px` | `4` | 4帧背面马甲小跑 |
| `TEX_NPC_OLDMAN_BODY_E` | 老头帮工-朝东侧面身躯 | `atlas_characters_npcs` | `74×70` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `25` / `+0px` | `4` | 4帧侧面小跑 |
| `TEX_NPC_OLDMAN_HEAD_S` | 老头帮工-正面花白大胡子头 | `atlas_characters_npcs` | `78×76` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `35` / `+34px` | `1` | 戴暗红传统毡帽+浓密花白大胡子的慈祥搞笑老头 |
| `TEX_NPC_OLDMAN_HEAD_N` | 老头帮工-背面毡帽头 | `atlas_characters_npcs` | `78×76` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `35` / `+34px` | `1` | 带黑穗子的红毡帽背面 |
| `TEX_NPC_OLDMAN_HEAD_E` | 老头帮工-侧面毡帽大胡子头 | `atlas_characters_npcs` | `78×76` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `35` / `+34px` | `1` | 突出大蒜鼻与飘动白胡子侧面 |
| `TEX_NPC_OLDMAN_HAT_GOLD` | 老头培训满级金穗大师帽(UPG_STF_01) | `atlas_characters_npcs` | `64×44` | `(0.5, 0.9)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `42` / `+66px` | `1` | 戴在头顶的鎏金滚边大师毡帽，彰显全能AI身份 |
| `TEX_NPC_OLDMAN_EAT_ANIM` | 老头大口吞吃废饼鼓腮动画 | `atlas_characters_npcs` | `84×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `45` / `+24px` | `4` | 4帧两腮鼓鼓开心咀嚼错料卷饼动画，吃完发绿光 |
| `TEX_NPC_OLDMAN_COUGH_ANIM` | 老头误吃焦炭饼呛烟咳嗽动画 | `atlas_characters_npcs` | `84×84` | `(0.5, 0.85)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `45` / `+24px` | `2` | 2帧吐黑烟圈翻白眼喜剧表情 |
| `TEX_NPC_OLDMAN_RESTOCK_BAG` | 老头专属自动补料百宝袋 | `atlas_characters_npcs` | `54×54` | `(0.5, 0.7)` | `L06_Kitchen_YSorted_Entities` | `SG_OLDMAN` / `paper_doll` / `48` / `+22px` | `1` | 装满酸黄瓜与白酱的鼓囊帆布补货兜 |
| `TEX_NPC_GUARDBOT_BODY` | 安保清洁迷你黄铜悬浮机器人 | `atlas_characters_npcs` | `64×72` | `(0.5, 0.75)` | `L05_Street_Counter_And_Customers` | `SG_GUARDBOT` / `paper_doll` / `26` / `+8px` | `2` | 蒸汽中东风小铜球安保机，巡航于柜台沿 |
| `TEX_NPC_GUARDBOT_EYE` | 安保机器人扫描蓝光单眼 | `atlas_characters_npcs` | `28×24` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_GUARDBOT` / `paper_doll` / `30` / `+32px` | `2` | 常规青蓝光，发现小偷切换暴怒红眼 |
| `TEX_NPC_GUARDBOT_ZAP` | 安保机器人防盗电弧击退光束 | `atlas_characters_npcs` | `120×48` | `(0.0, 0.5)` | `L07_World_VFX_Lighting` | `SG_GUARDBOT` / `vfx_add` / `32` / `+28px` | `4` | 4帧电击小偷屁股的卡通锯齿闪电 |
| `TEX_NPC_GUARDBOT_CHIME` | 机器人收钱满足爱心音符 | `atlas_characters_npcs` | `42×42` | `(0.5, 1.0)` | `L07_World_VFX_Lighting` | `SG_GUARDBOT` / `vfx_add` / `34` / `+62px` | `2` | 吸满金币后冒出的金色音符 |
| `TEX_NPC_RAT_SHADOW` | 偷菜鼠迷你投影 | `atlas_characters_npcs` | `52×28` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_RAT` / `paper_doll` / `0` / `+0px` | `1` | 老鼠贴地小椭影 |
| `TEX_NPC_RAT_RUN_E` | 码头偷菜鼠侧面疾窜动画 | `atlas_characters_npcs` | `68×48` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_RAT` / `paper_doll` / `28` / `+0px` | `4` | 4帧戴迷你海盗眼罩的灰胖老鼠飞奔盗菜 |
| `TEX_NPC_RAT_RUN_S` | 码头偷菜鼠正面疾窜动画 | `atlas_characters_npcs` | `54×52` | `(0.5, 0.8)` | `L06_Kitchen_YSorted_Entities` | `SG_RAT` / `paper_doll` / `28` / `+0px` | `4` | 4帧正面摇摆冲刺 |
| `TEX_NPC_RAT_CARRY_HEAD` | 老鼠嘴叼赃物得意头像 | `atlas_characters_npcs` | `44×38` | `(0.5, 0.6)` | `L06_Kitchen_YSorted_Entities` | `SG_RAT` / `paper_doll` / `34` / `+18px` | `1` | 偷到生土豆或肉块后贼笑溜回鼠洞的头部覆层 |
| `TEX_NPC_RAT_BONKED` | 老鼠被踢飞眩晕翻滚帧 | `atlas_characters_npcs` | `64×58` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_RAT` / `paper_doll` / `40` / `+16px` | `2` | 2帧四脚朝天旋飞出屏幕的喜剧击退帧 |
| `TEX_CUST_EX_NEUTRAL` | 顾客通用表情-平静期待微笑 | `atlas_characters_npcs` | `72×46` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `1` | 睁大圆眼微微抿笑的等待表情 |
| `TEX_CUST_EX_IMPATIENT_SWEAT` | 顾客通用表情-焦躁流汗撇嘴 | `atlas_characters_npcs` | `76×48` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `2` | 皱眉斜眼+2帧太阳穴滴落大冷汗 |
| `TEX_CUST_EX_ANGRY_VEIN` | 顾客通用表情-暴怒青筋喷火 | `atlas_characters_npcs` | `80×52` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `2` | 额头跳动大红十字青筋+咧牙咆哮 |
| `TEX_CUST_EX_DELIGHTED_CHEW` | 顾客通用表情-美味陶醉咀嚼 | `atlas_characters_npcs` | `76×48` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `2` | 两颊泛红眯眼咀嚼、幸福感爆棚 |
| `TEX_CUST_EX_HEART_EYES` | 顾客通用表情-吃甜点桃心眼 | `atlas_characters_npcs` | `78×50` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `2` | 喂食巴斯布萨后的粉色大桃心双眼 |
| `TEX_CUST_EX_SHOCKED_BONK` | 顾客通用表情-乞丐小偷被敲晕 | `atlas_characters_npcs` | `80×52` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `2` | 蚊香眩晕眼+肿起大包喜剧挨打表情 |
| `TEX_CUST_EX_SNEAKY_GRIN` | 顾客通用表情-逃单窃贼贼笑 | `atlas_characters_npcs` | `76×48` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST_EX` / `paper_doll` / `16` / `+78px` | `1` | 眯缝眼配锯齿狡黠坏笑，预告逃单或偷币 |
| `TEX_CUST_REG1_BODY` | 街坊常客大叔-格子衫半身躯 | `atlas_characters_npcs` | `128×118` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 2帧轻呼吸微晃的亲切中年大叔半身像 |
| `TEX_CUST_REG1_HEAD` | 街坊常客大叔-圆润基础头型 | `atlas_characters_npcs` | `96×94` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+62px` | `1` | 暖麦肤色浓眉圆脸基础头 |
| `TEX_CUST_REG1_HAIR` | 街坊常客大叔-卷发八字胡装饰 | `atlas_characters_npcs` | `98×72` | `(0.5, 0.7)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+74px` | `1` | 复古黑卷发与浓密胡须叠加层 |
| `TEX_CUST_REG1_HAND` | 街坊常客大叔-举手点单/递币手 | `atlas_characters_npcs` | `68×56` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 第1帧招手待餐，第2帧啪嗒放金币 |
| `TEX_CUST_REG2_BODY` | 街坊常客大学生-卫衣背包半身 | `atlas_characters_npcs` | `124×116` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 明黄连帽卫衣配双肩包带2帧呼吸 |
| `TEX_CUST_REG2_HEAD` | 街坊常客大学生-清秀基础头型 | `atlas_characters_npcs` | `92×90` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+62px` | `1` | 明朗年轻基础头 |
| `TEX_CUST_REG2_HAIR` | 街坊常客大学生-反戴棒球帽 | `atlas_characters_npcs` | `98×74` | `(0.5, 0.7)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+78px` | `1` | 红色反戴鸭舌帽与俏皮刘海 |
| `TEX_CUST_REG2_HAND` | 街坊常客大学生-竖大拇指手 | `atlas_characters_npcs` | `64×54` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 期待招手与点赞递币 |
| `TEX_CUST_REG3_BODY` | 街坊常客热心阿姨-碎花披肩半身 | `atlas_characters_npcs` | `128×118` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 紫红刺绣披肩2帧微晃 |
| `TEX_CUST_REG3_HEAD` | 街坊常客热心阿姨-慈祥基础头型 | `atlas_characters_npcs` | `94×90` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+62px` | `1` | 温润圆脸带耳环 |
| `TEX_CUST_REG3_HAIR` | 街坊常客热心阿姨-彩色丝巾头饰 | `atlas_characters_npcs` | `104×86` | `(0.5, 0.72)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+76px` | `1` | 飘逸宝蓝花纹头巾 |
| `TEX_CUST_REG3_HAND` | 街坊常客热心阿姨-拎菜篮递币手 | `atlas_characters_npcs` | `68×56` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 热情挥手与爽快付钱 |
| `TEX_CUST_OFFICE_BODY` | 赶时间上班族-西装领带半身 | `atlas_characters_npcs` | `124×118` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 深灰西服与微松红领带，快速颤抖表现赶时间 |
| `TEX_CUST_OFFICE_HEAD` | 赶时间上班族-方脸基础头 | `atlas_characters_npcs` | `92×92` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+62px` | `1` | 微带黑眼圈的焦急职场人 |
| `TEX_CUST_OFFICE_HAIR` | 赶时间上班族-油头金丝眼镜 | `atlas_characters_npcs` | `94×70` | `(0.5, 0.7)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+76px` | `1` | 精致侧分油头与闪光镜片 |
| `TEX_CUST_OFFICE_HAND` | 赶时间上班族-频繁看表手 | `atlas_characters_npcs` | `72×58` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 抬腕焦急点表盘催餐手势 |
| `TEX_CUST_VIP_BODY` | 豪爽大胃王VIP-金边白袍半身 | `atlas_characters_npcs` | `142×124` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 宽大富态镶金丝长袍，胸挂大金链 |
| `TEX_CUST_VIP_HEAD` | 豪爽大胃王VIP-福相圆头 | `atlas_characters_npcs` | `102×96` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+64px` | `1` | 笑口常开丰满大脸 |
| `TEX_CUST_VIP_HAIR` | 豪爽大胃王VIP-红宝石头箍白头巾 | `atlas_characters_npcs` | `112×96` | `(0.5, 0.72)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+82px` | `1` | 正中镶硕大红宝石的中东富豪头巾 |
| `TEX_CUST_VIP_HAND` | 豪爽大胃王VIP-洒金币豪爽双手 | `atlas_characters_npcs` | `84×62` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+26px` | `2` | 戴满金戒指双手点赞抛撒金币 |
| `TEX_CUST_CRITIC_BODY` | 毒舌美食评论家-卡其风衣围巾 | `atlas_characters_npcs` | `124×120` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 高领竖起风衣配酒红丝巾，气场挑剔 |
| `TEX_CUST_CRITIC_HEAD` | 毒舌美食评论家-消瘦冷峻头 | `atlas_characters_npcs` | `88×96` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+64px` | `1` | 高颧骨傲娇长脸 |
| `TEX_CUST_CRITIC_HAIR` | 毒舌美食评论家-紫贝雷帽单片镜 | `atlas_characters_npcs` | `96×76` | `(0.5, 0.7)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+78px` | `1` | 艺术范黑贝雷帽+反光金链单片眼镜 |
| `TEX_CUST_CRITIC_HAND` | 毒舌美食评论家-评分笔记本与钢笔 | `atlas_characters_npcs` | `76×62` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 手举星级评分本审视餐品，完美出餐盖金章 |
| `TEX_CUST_BEGGAR_BODY` | 逃单乞丐-补丁灰斗篷半身 | `atlas_characters_npcs` | `124×116` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 缝满彩色补丁的宽松旧斗篷 |
| `TEX_CUST_BEGGAR_HEAD` | 逃单乞丐-胡茬鬼机灵头 | `atlas_characters_npcs` | `92×92` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+62px` | `1` | 满脸胡茬带讨好又狡猾神态的脸 |
| `TEX_CUST_BEGGAR_HAIR` | 逃单乞丐-破旧歪檐报童帽 | `atlas_characters_npcs` | `96×68` | `(0.5, 0.72)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+78px` | `1` | 露出一撮翘呆毛的破旧棕帽 |
| `TEX_CUST_BEGGAR_HAND` | 逃单乞丐-抱卷饼假笑手 | `atlas_characters_npcs` | `72×58` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+24px` | `2` | 接过卷饼瞬间死死抱紧准备开溜 |
| `TEX_CUST_BEGGAR_FLEE` | 逃单乞丐-转身狂奔背影动画 | `atlas_characters_npcs` | `128×132` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `25` / `+0px` | `4` | 4帧撒腿狂奔逃离屏幕的滑稽动作，点击敲头逼其吐钱 |
| `TEX_HAZARD_THIEF_BODY` | 柜台惯偷-黑白条纹潜行衫 | `atlas_characters_npcs` | `126×118` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_THIEF` / `paper_doll` / `12` / `+0px` | `2` | 经典卡通黑白横条窃贼服+斜挎空钱袋 |
| `TEX_HAZARD_THIEF_HEAD` | 柜台惯偷-蒙眼黑罩头 | `atlas_characters_npcs` | `92×90` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_THIEF` / `paper_doll` / `14` / `+62px` | `1` | 戴黑色佐罗眼罩的滑稽小偷脸 |
| `TEX_HAZARD_THIEF_HAIR` | 柜台惯偷-黑针织毛线帽 | `atlas_characters_npcs` | `92×68` | `(0.5, 0.72)` | `L05_Street_Counter_And_Customers` | `SG_THIEF` / `paper_doll` / `18` / `+78px` | `1` | 紧贴头顶的黑色贼帽 |
| `TEX_HAZARD_THIEF_SNATCH_HAND` | 柜台惯偷-伸向金币堆的鬼祟黑手套 | `atlas_characters_npcs` | `88×64` | `(0.2, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_THIEF` / `paper_doll` / `28` / `+18px` | `4` | 4帧缓慢探过窗沿抓向柜台金币的鬼祟黑手 |
| `TEX_HAZARD_THIEF_BONK_FLY` | 柜台惯偷-挨揍飞天喜剧帧 | `atlas_characters_npcs` | `136×136` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_THIEF` / `paper_doll` / `45` / `+36px` | `2` | 2帧被击倒吐出金币旋转飞出画面 |
| `TEX_CUST_SULTAN_BODY` | 苏丹皇家特使-紫绒金绣斗篷半身 | `atlas_characters_npcs` | `148×128` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `10` / `+0px` | `2` | 终章皇室紫天鹅绒斗篷+白貂领边，气派非凡 |
| `TEX_CUST_SULTAN_HEAD` | 苏丹皇家特使-威严美髯头 | `atlas_characters_npcs` | `100×98` | `(0.5, 0.85)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `13` / `+66px` | `1` | 修剪精致的黑色卷曲帝王须脸庞 |
| `TEX_CUST_SULTAN_CROWN` | 苏丹皇家特使-翡翠翎羽宝石高冠 | `atlas_characters_npcs` | `114×108` | `(0.5, 0.78)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `18` / `+86px` | `1` | 顶插洁白孔雀羽与硕大祖母绿宝石的苏丹高头巾冠 |
| `TEX_CUST_SULTAN_HAND` | 苏丹皇家特使-黄金权杖与御赐锦囊 | `atlas_characters_npcs` | `86×68` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `paper_doll` / `22` / `+26px` | `2` | 敲击权杖点满汉全席，满意后抛出御赐大金袋 |
| `TEX_CUST_SULTAN_FEVER_HORN` | 苏丹狂热时间金号角光环 | `atlas_characters_npcs` | `140×96` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_CUST` / `vfx_add` / `30` / `+82px` | `4` | 满意交付后触发6s全员冻结耐心狂热时刻的金光号角特效 |
| `TEX_CUST_COUNTER_SHADOW` | 柜台窗内顾客半身压暗底部投影 | `atlas_characters_npcs` | `140×42` | `(0.5, 1.0)` | `L05_Street_Counter_And_Customers` | `SG_CUST` / `static_bake` / `21` / `+0px` | `1` | 柔和压在顾客胸腹下方与窗台沿交界处的过渡阴影 |

## 六、 金币堆、纸币、小费连击与经济结算道具（共 18 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_COIN_BRONZE_SPIN` | 铜币旋转序列帧 | `atlas_vfx_props` | `42×42` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `26` / `+0px` | `4` | 4帧古铜色浮雕硬币自转 |
| `TEX_COIN_SILVER_SPIN` | 银币旋转序列帧 | `atlas_vfx_props` | `44×44` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `26` / `+0px` | `4` | 4帧亮银星芒硬币自转 |
| `TEX_COIN_GOLD_SPIN` | 沙威玛金币旋转序列帧 | `atlas_vfx_props` | `48×48` | `(0.5, 0.5)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `26` / `+0px` | `4` | 4帧高饱和金黄#FDE047卷饼浮雕主金币 |
| `TEX_COIN_BANKNOTE_STACK` | 高额绿色纸币捆 | `atlas_vfx_props` | `68×48` | `(0.5, 0.6)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `26` / `+0px` | `1` | VIP或大额连击掉落的扎带绿钞堆 |
| `TEX_COIN_TIP_STAR_TOKEN` | 速度小费闪耀金星币 | `atlas_vfx_props` | `48×48` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_COIN` / `vfx_add` / `28` / `+8px` | `4` | 高耐心完美出餐额外弹出的五角星小费币 |
| `TEX_COIN_PILE_T1` | 柜台实体金币堆-小堆(1~40币) | `atlas_vfx_props` | `72×48` | `(0.5, 0.75)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `25` / `+0px` | `1` | 散落柜台窗沿的3-5枚立体叠金币 |
| `TEX_COIN_PILE_T2` | 柜台实体金币堆-中堆(41~100币) | `atlas_vfx_props` | `84×56` | `(0.5, 0.75)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `25` / `+0px` | `1` | 两摞码高并散落周围的丰厚金币堆 |
| `TEX_COIN_PILE_T3` | 柜台实体金币堆-大堆(101~200币) | `atlas_vfx_props` | `96×64` | `(0.5, 0.75)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `25` / `+0px` | `1` | 金币混合绿钞的诱人财宝小山 |
| `TEX_COIN_PILE_T4_JACKPOT` | 柜台实体金币堆-满溢爆仓堆(200+) | `atlas_vfx_props` | `110×74` | `(0.5, 0.75)` | `L05_Street_Counter_And_Customers` | `SG_COIN` / `dynamic_slice` / `25` / `+0px` | `2` | 闪耀星芒溢满窗台的巨额财富堆，极易吸引小偷！ |
| `TEX_COIN_URGENT_HALO` | 最后10秒未收金币紧急闪光环 | `atlas_vfx_props` | `116×84` | `(0.5, 0.65)` | `L07_World_VFX_Lighting` | `SG_COIN` / `vfx_add` / `29` / `+4px` | `4` | 打烊前10秒在未收金币堆上高频爆闪的金红提醒环 |
| `TEX_COIN_SWEEP_TRAIL` | 手指划收金币金色星尘拖尾 | `atlas_vfx_props` | `128×44` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_COIN` / `vfx_add` / `60` / `+0px` | `4` | 横划扫币瞬间绽放的丝滑金光轨迹 |
| `TEX_COIN_FLYING_ARC` | 飞向顶部钱包的高速残影金币 | `atlas_vfx_props` | `56×56` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_COIN` / `dynamic_slice` / `40` / `+0px` | `2` | 收币后呈贝塞尔弧线飞向HUD金币栏的动态币 |
| `TEX_COIN_FORFEIT_GHOST` | 打烊漏收金币化烟消失特效 | `atlas_vfx_props` | `72×72` | `(0.5, 0.7)` | `L09_Diegetic_UI_And_HUD` | `SG_COIN` / `vfx_add` / `42` / `+0px` | `4` | 卷帘门落下时未收金币长出小翅膀飘走的幽默提示特效 |
| `TEX_COMBO_BADGE_X115` | 连击倍率微章-x1.15温热 | `atlas_vfx_props` | `92×48` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_COMBO` / `ui_icon` / `50` / `+0px` | `1` | 2连击暖黄描边角标 |
| `TEX_COMBO_BADGE_X130` | 连击倍率微章-x1.30炽热 | `atlas_vfx_props` | `96×52` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_COMBO` / `ui_icon` / `50` / `+0px` | `2` | 3连击烈橙带跳动火苗角标 |
| `TEX_COMBO_BADGE_X150` | 连击倍率微章-x1.50巅峰烈焰 | `atlas_vfx_props` | `108×60` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_COMBO` / `ui_icon` / `50` / `+0px` | `4` | 4+连击顶格金红喷火狂热角标 |
| `TEX_COIN_JACKPOT_CHEST` | 三星大师金币宝箱 | `atlas_vfx_props` | `124×112` | `(0.5, 0.75)` | `L09_Diegetic_UI_And_HUD` | `SG_REWARD` / `ui_icon` / `60` / `+0px` | `2` | 第1帧闭合镶金木箱，第2帧大开喷涌金币 |
| `TEX_COIN_HUD_POUCH` | 顶部HUD钱袋主图标 | `atlas_vfx_props` | `54×54` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `20` / `+0px` | `1` | 鼓鼓囊囊的皮革金袋，收币入账时弹性鼓胀 |

## 七、 烹饪、起火灭火、抛投瞄准与环境氛围特效（VFX）（共 38 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_VFX_MEAT_SIZZLE_SPARK` | 烤肉柱滋滋热油星点 | `atlas_vfx_props` | `64×64` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_COOK` / `vfx_add` / `30` / `+0px` | `4` | 4帧四散微亮金黄油星 |
| `TEX_VFX_KNIFE_SLASH_ARC` | 切肉与切菜银白新月刀光 | `atlas_vfx_props` | `96×76` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_COOK` / `vfx_add` / `32` / `+0px` | `3` | 3帧利落清脆的月牙斩击光弧 |
| `TEX_VFX_OIL_SPLATTER` | 热油飞溅水滴粒子 | `atlas_vfx_props` | `56×56` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_COOK` / `vfx_add` / `31` / `+0px` | `4` | 生土豆入炸锅瞬间蹦出的卡通金黄油花 |
| `TEX_VFX_GRILL_STEAM_PUFF` | 压烤盘压合喷射白蒸汽 | `atlas_vfx_props` | `112×72` | `(0.5, 0.7)` | `L07_World_VFX_Lighting` | `SG_VFX_COOK` / `vfx_add` / `33` / `+0px` | `4` | 4帧从烤盘两侧横喷而出的洁白蒸汽团 |
| `TEX_VFX_SMOKE_WARN_GREY` | 器具过熟预警浅灰浓烟 | `atlas_vfx_props` | `84×104` | `(0.5, 0.9)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `dynamic_slice` / `40` / `+0px` | `4` | 4帧翻滚上升的灰白警示烟，伴随嘀嘀报警音 |
| `TEX_VFX_SMOKE_CRIT_BLACK` | 起火前临界浓黑焦烟 | `atlas_vfx_props` | `96×120` | `(0.5, 0.9)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `dynamic_slice` / `42` / `+0px` | `4` | 4帧厚重滚滚黑烟夹杂火星，倒数即将爆燃 |
| `TEX_VFX_FIRE_SMALL_LOOP` | 初起厨房小火苗动画 | `atlas_vfx_props` | `88×108` | `(0.5, 0.85)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `vfx_add` / `48` / `+0px` | `6` | 6帧高饱和#FEF08A->#FB923C->#DC2626卡通明火 |
| `TEX_VFX_FIRE_ROARING_SPREAD` | 失控蔓延熊熊烈焰动画 | `atlas_vfx_props` | `118×144` | `(0.5, 0.85)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `vfx_add` / `50` / `+0px` | `6` | 6帧狂暴翻卷高火柱，照亮周围台面红光 |
| `TEX_VFX_CHAR_SCORCH_DECAL` | 灭火后残留焦黑碳迹贴花 | `atlas_vfx_props` | `92×68` | `(0.5, 0.5)` | `L06_Kitchen_YSorted_Entities` | `SG_VFX_FIRE` / `dynamic_slice` / `42` / `+38px` | `1` | 扑灭后覆于工位顶面的放射状烟熏焦痕，清理后消失 |
| `TEX_VFX_FOAM_JET_SPRAY` | 灭火器高压雪白泡沫喷流 | `atlas_vfx_props` | `132×74` | `(0.0, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `dynamic_slice` / `54` / `+0px` | `4` | 4帧蓬松圆润#F8FAFC带浅蓝#BAE6FD描边的高压灭火泡 |
| `TEX_VFX_FOAM_PUDDLE_FADE` | 灭火后消散白泡沫残片 | `atlas_vfx_props` | `84×56` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FIRE` / `dynamic_slice` / `44` / `+0px` | `3` | 扑灭火点后1.2s内咕嘟破灭消退的泡沫 |
| `TEX_VFX_SAUCE_SPLASH_MAYO` | 蒜香白酱落饼飞溅星点 | `atlas_vfx_props` | `72×72` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_VFX_WB` / `dynamic_slice` / `55` / `+0px` | `3` | 奶白水滴状欢快飞溅 |
| `TEX_VFX_SAUCE_SPLASH_POM` | 石榴糖浆红宝石水花 | `atlas_vfx_props` | `72×72` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_VFX_WB` / `dynamic_slice` / `55` / `+0px` | `3` | 深红晶莹酱汁飞溅 |
| `TEX_VFX_SAUCE_SPLASH_SPICY` | 火山辣酱火辣爆星花 | `atlas_vfx_props` | `76×76` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_VFX_WB` / `vfx_add` / `56` / `+0px` | `3` | 烈焰橙红辣滴与迷你火苗 |
| `TEX_VFX_WRAP_ROLL_LINES` | 上滑卷饼速度线动效 | `atlas_vfx_props` | `180×140` | `(0.5, 0.5)` | `L08_Foreground_Workbench_Tray` | `SG_VFX_WB` / `vfx_add` / `58` / `+0px` | `3` | 3帧自下而上疾驰的动漫白速线，强化卷饼爽感 |
| `TEX_VFX_PERFECT_STAR_BURST` | 完美交付金星大爆裂 | `atlas_vfx_props` | `148×148` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `vfx_add` / `62` / `+0px` | `4` | 4帧放射状亮金四角星与彩带绽放 |
| `TEX_VFX_BONK_COMIC_BAM` | 敲乞丐/打小偷美漫撞击星爆 | `atlas_vfx_props` | `128×112` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `65` / `+0px` | `3` | 红黄锯齿漫画打击星框，喜剧打击感拉满 |
| `TEX_VFX_BASBOUSA_HEARTS` | 投喂甜点飘升粉红爱心群 | `atlas_vfx_props` | `112×118` | `(0.5, 0.8)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `64` / `+0px` | `4` | 4帧轻盈上升的大小粉红高光爱心 |
| `TEX_VFX_OLDMAN_EAT_CRUMBS` | 老头吃废饼飞溅饼屑 | `atlas_vfx_props` | `76×64` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `52` / `+0px` | `3` | 欢乐咀嚼四溅的脆饼屑颗粒 |
| `TEX_VFX_DASH_WIND_RING` | 厨师冲刺气浪圆环 | `atlas_vfx_props` | `88×64` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_ACT` / `vfx_add` / `24` / `+0px` | `3` | 冲刺起步瞬间留在原地的白色破风气圈 |
| `TEX_VFX_PIT_WATER_SPLASH` | 跌落海面白色大水花 | `atlas_vfx_props` | `116×108` | `(0.5, 0.85)` | `L07_World_VFX_Lighting` | `SG_VFX_ACT` / `dynamic_slice` / `56` / `+0px` | `4` | 4帧海盗关坠海或生料落水喷起的卡通水柱 |
| `TEX_VFX_PIT_LAVA_ASH` | 跌落岩浆炽红爆火花灰 | `atlas_vfx_props` | `116×108` | `(0.5, 0.85)` | `L07_World_VFX_Lighting` | `SG_VFX_ACT` / `vfx_add` / `56` / `+0px` | `4` | 4帧火山关坠落或烧毁原料的炽热火星爆发 |
| `TEX_VFX_PORTAL_TELEPORT_FLASH` | 传送门瞬移青紫星光闪爆 | `atlas_vfx_props` | `112×124` | `(0.5, 0.7)` | `L07_World_VFX_Lighting` | `SG_VFX_ACT` / `vfx_add` / `58` / `+0px` | `4` | 进出飞毯传送门瞬间的璀璨星芒收缩/扩张 |
| `TEX_VFX_KITCHEN_SPOTLIGHT` | 厨房顶部暖阳光柱光锥(@1x柔光) | `atlas_vfx_props` | `180×210` | `(0.5, 0.0)` | `L07_World_VFX_Lighting` | `SG_VFX_LIGHT` / `vfx_add` / `5` / `+0px` | `1` | 极轻柔12%透明左上45°暖日光束(@1x线性放大2x) |
| `TEX_VFX_RUSH_SUNSET_VIGNETTE` | 最后30秒高峰红金紧张边缘光(九宫格) | `atlas_vfx_props` | `256×256` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_LIGHT` / `ui_9slice` / `88` / `+0px` | `2` | 尾声倒计时脉冲呼吸的微红紧张屏幕边框，九宫格[80,80,80,80]全屏无损拉伸 |
| `TEX_VFX_FEVER_CONFETTI` | 苏丹狂热/通关庆祝彩纸雨 | `atlas_vfx_props` | `192×192` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_VFX_LIGHT` / `dynamic_slice` / `85` / `+0px` | `4` | 4帧飘落金红紫绿五彩庆典纸屑(可平铺) |
| `TEX_VFX_ANGRY_STEAM_PUFF` | 顾客暴怒气走鼻孔喷白气 | `atlas_vfx_props` | `84×68` | `(0.5, 0.7)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `62` / `+0px` | `3` | 3帧气呼呼左右喷出的卡通愤怒蒸汽 |
| `TEX_VFX_DIRTY_STINK_LINES` | 脏碗油污绿黄波浪气味线 | `atlas_vfx_props` | `56×56` | `(0.5, 1.0)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `36` / `+0px` | `3` | 缓慢扭动上升的2条提示洗碗波纹 |
| `TEX_VFX_CLEAN_SPARKLE` | 洗净瓷碗闪耀四芒洁净星 | `atlas_vfx_props` | `56×56` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `vfx_add` / `38` / `+0px` | `4` | 4帧纯白清脆闪烁洁净光芒 |
| `TEX_VFX_THROW_ARC_DOT` | 抛投预瞄虚线荧光圆点 | `atlas_vfx_props` | `20×20` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_THROW_UI` / `ui_icon` / `15` / `+0px` | `1` | 绿色高对比圆点，动态排列成抛物线轨迹 |
| `TEX_VFX_THROW_TARGET_VALID` | 抛投落点有效绿圈靶标 | `atlas_vfx_props` | `76×58` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_THROW_UI` / `ui_icon` / `16` / `+0px` | `2` | 吸附目标工位或队友时脉冲缩放的亮绿圆环 |
| `TEX_VFX_THROW_TARGET_INVALID` | 抛投落点危险红叉靶标 | `atlas_vfx_props` | `76×58` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_THROW_UI` / `ui_icon` / `16` / `+0px` | `1` | 瞄准深渊岩浆或禁止抛投熟食时的红叉警告环 |
| `TEX_VFX_STATION_FOCUS_RING` | 点击寻路目标工位落地脉冲圈 | `atlas_vfx_props` | `92×70` | `(0.5, 0.5)` | `L03_Floor_Shadows_AO` | `SG_THROW_UI` / `vfx_add` / `12` / `+0px` | `3` | 点击工位后在地面绽放的柔白确认光环 |
| `TEX_VFX_COIN_PICKUP_SHIMMER` | 收币入袋星芒微闪 | `atlas_vfx_props` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_VFX_FB` / `vfx_add` / `45` / `+0px` | `3` | 金币撞入顶部钱包瞬间的清脆金光闪烁 |
| `TEX_VFX_FLOATING_GOLD_PLUS` | 飘字背景暖光爆星底衬 | `atlas_vfx_props` | `110×56` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_VFX_FB` / `vfx_add` / `48` / `+0px` | `1` | 收币与小费飘字背后的短促金光横条 |
| `TEX_VFX_CHEF_RESPAWN_BEAM` | 坠落深渊3秒后复活圣光柱 | `atlas_vfx_props` | `96×156` | `(0.5, 0.9)` | `L07_World_VFX_Lighting` | `SG_VFX_ACT` / `vfx_add` / `55` / `+0px` | `4` | 厨师于安全点重生时的4帧温柔天蓝光柱与短暂无敌闪烁 |
| `TEX_VFX_CRITIC_GOLD_STAMP` | 美食评论家满分金章盖印特效 | `atlas_vfx_props` | `128×128` | `(0.5, 0.5)` | `L07_World_VFX_Lighting` | `SG_VFX_FB` / `dynamic_slice` / `66` / `+0px` | `3` | 完美满足挑剔美食家时爆出的金色S+米其林笑脸章 |
| `TEX_VFX_LEVEL_START_GO` | 开局3-2-1开灶营业横幅特效 | `atlas_vfx_props` | `420×140` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_VFX_FB` / `ui_icon` / `86` / `+0px` | `1` | 火焰镶边立体艺术字“开灶营业!”弹性缩放入场 |

## 八、 悬浮气泡、15 道菜谱图标、双操控按钮、工坊与地图 UI（共 95 项）

| 贴图 ID | 中文名称 | 所属图集 | 尺寸(@2x) | 锚点 | 渲染层 | 堆叠组 / 角色 / 序 / Z偏 | 帧数 | 美术绘制与堆叠细节要求 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `TEX_UI_BUBBLE_FRAME_9S` | 顾客订单气泡九宫格白底框 | `atlas_ui_hud` | `96×96` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_9slice` / `10` / `+0px` | `1` | 圆角奶油白气泡+3px暖深棕描边，九宫格[24,24,24,24] |
| `TEX_UI_BUBBLE_TAIL` | 订单气泡底部指向小三角 | `atlas_ui_hud` | `28×22` | `(0.5, 0.0)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `11` / `+0px` | `1` | 衔接气泡下沿指向对应顾客头部的小尖角 |
| `TEX_UI_HEART_BORDER` | 顾客耐心爱心外框底座 | `atlas_ui_hud` | `48×46` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `14` / `+0px` | `1` | 粗棕描边镂空心形槽，底部附带耐心高度裁剪槽 |
| `TEX_UI_HEART_FILL_GREEN` | 耐心爱心填充-充裕绿(>50%) | `atlas_ui_hud` | `40×38` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `15` / `+0px` | `1` | 鲜亮翠绿心形液位填充 |
| `TEX_UI_HEART_FILL_YELLOW` | 耐心爱心填充-焦躁黄(20-50%) | `atlas_ui_hud` | `40×38` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `15` / `+0px` | `1` | 暖橙黄色警觉填充 |
| `TEX_UI_HEART_FILL_RED` | 耐心爱心填充-危急红(<20%) | `atlas_ui_hud` | `40×38` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `15` / `+0px` | `2` | 2帧高频跳动正红心形，提示喂巴斯布萨 |
| `TEX_UI_ORDER_CHECK_OK` | 多件套订单已交付绿勾徽章 | `atlas_ui_hud` | `36×36` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `22` / `+0px` | `1` | 已交付单品上弹出的圆润翠绿对勾 |
| `TEX_UI_MOD_NO_SLASH` | 定制修饰符-忌口红叉斜杠(NO) | `atlas_ui_hud` | `40×40` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `24` / `+0px` | `1` | 带3px白边的醒目禁止红圈斜杠，盖在酸黄瓜/白酱图标上 |
| `TEX_UI_MOD_DOUBLE_X2` | 定制修饰符-双倍烤肉x2角标 | `atlas_ui_hud` | `38×32` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `24` / `+0px` | `1` | 红底金字粗体×2徽章 |
| `TEX_UI_MOD_GRILLED_MARK` | 定制修饰符-焦香压烤火纹标 | `atlas_ui_hud` | `36×36` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `24` / `+0px` | `1` | 焦褐烤纹配橙色小火苗徽标 |
| `TEX_UI_MOD_SPICY_CHILI` | 定制修饰符-爆辣辣椒徽标 | `atlas_ui_hud` | `36×36` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `24` / `+0px` | `1` | 亮红翘尾小辣椒图标 |
| `TEX_UI_MOD_KETCHUP_DROP` | 定制修饰符-薯条加番茄酱滴标 | `atlas_ui_hud` | `34×34` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `24` / `+0px` | `1` | 鲜红反光番茄酱水滴图标 |
| `TEX_UI_PROG_RING_BG` | 工位悬浮环形进度底轨 | `atlas_ui_hud` | `68×68` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_PROG` / `ui_icon` / `18` / `+0px` | `1` | 深棕半透明粗圆环底槽，悬浮于切菜板/炸锅/水槽上方 |
| `TEX_UI_PROG_RING_FILL` | 工位悬浮环形进度亮绿/金填充 | `atlas_ui_hud` | `68×68` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_PROG` / `ui_icon` / `19` / `+0px` | `1` | 配合扇形遮罩平滑旋转填充的高对比进度环 |
| `TEX_UI_ALERT_BURN_TRIANGLE` | 焦糊起火警报红黄感叹号三角 | `atlas_ui_hud` | `64×60` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_ALERT` / `ui_icon` / `30` / `+0px` | `2` | 2帧黄红反色剧烈抖动的高危警报标 |
| `TEX_UI_SUPPLY_GUIDE_ARROW` | 缺料引导跳动金色箭头 | `atlas_ui_hud` | `48×56` | `(0.5, 1.0)` | `L09_Diegetic_UI_And_HUD` | `SG_ALERT` / `ui_icon` / `28` / `+0px` | `2` | 上下弹跳指向缺料工位或灭火器的醒目金箭头 |
| `TEX_ICON_R01_CLASSIC` | 订单图标-R01经典纯肉沙威玛 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 红白纸袋露焦褐烤肉卷饼，简洁高辨识 |
| `TEX_ICON_R02_TRADITIONAL` | 订单图标-R02传统黄瓜白酱卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 顶口清晰露出烤肉+绿黄瓜片+白酱高光 |
| `TEX_ICON_R03_FRIES_WRAP` | 订单图标-R03薯条满载卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 顶口斜插3根金黄薯条的饱满卷饼 |
| `TEX_ICON_R04_POMEGRANATE` | 订单图标-R04石榴糖浆风味卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 顶口淋满宝石红石榴糖浆并旁带石榴小标 |
| `TEX_ICON_R05_GRILLED_WRAP` | 订单图标-R05焦香压烤沙威玛 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 烙印清晰焦脆斜烤纹并冒热气的压烤卷 |
| `TEX_ICON_R06_TOMATO_ONION` | 订单图标-R06鲜切番茄洋葱卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 顶口红番茄丁与紫洋葱圈鲜艳分明 |
| `TEX_ICON_R07_CHEESE_DELUXE` | 订单图标-R07熔岩拉丝芝士卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 金黄融化芝士自饼口拉丝垂落的豪华卷 |
| `TEX_ICON_R08_VOLCANO_SPICY` | 订单图标-R08火山哈里萨爆辣卷 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 焦烤卷配烈焰红辣酱与小火苗徽记 |
| `TEX_ICON_R09_CUSTOM_WRAP` | 订单图标-R09自选定制沙威玛底标 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 带星芒问号彩带的自定义口味综合图标 |
| `TEX_ICON_R10_FRENCH_FRIES` | 订单图标-R10黄金脆薯条盒 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 鲜红盒装满金黄脆薯条 |
| `TEX_ICON_R11_ORANGE_JUICE` | 订单图标-R11冰镇盒装橙汁 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 亮橙利乐盒配白弯吸管与小橙子图 |
| `TEX_ICON_R12_FOUNTAIN_COLA` | 订单图标-R12现打冰爽可乐 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 透明穹顶杯装焦糖冰可乐与红白吸管 |
| `TEX_ICON_R13_CRISPY_KIBBEH` | 订单图标-R13中东香脆克比 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 金碟盛3颗棕褐橄榄形克比配柠檬 |
| `TEX_ICON_R14_SWEET_BASBOUSA` | 订单图标-R14蜜糖巴斯布萨甜点 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 菱形蜂蜜糕点嵌杏仁配粉色治愈小心心 |
| `TEX_ICON_R15_LENTIL_SOUP` | 订单图标-R15皇家香料扁豆热汤 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_BUBBLE` / `ui_icon` / `16` / `+0px` | `1` | 青花瓷碗盛金黄冒热气扁豆汤配香菜叶 |
| `TEX_UI_HUD_TOP_BAR_9S` | 顶部HUD木纹黄铜底栏九宫格 | `atlas_ui_hud` | `128×88` | `(0.5, 0.0)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_9slice` / `5` / `+0px` | `1` | 半圆弧边胡桃木嵌金边信息底框 |
| `TEX_UI_HUD_CLOCK_NORMAL` | 倒计时沙漏/时钟图标 | `atlas_ui_hud` | `48×48` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `15` / `+0px` | `1` | 金色边框白表盘厨房定时钟 |
| `TEX_UI_HUD_CLOCK_URGENT` | 倒计时最后15s抖动红闹钟 | `atlas_ui_hud` | `52×52` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `15` / `+0px` | `2` | 2帧左右剧烈震响的火红闹钟 |
| `TEX_UI_HUD_STAR_BAR_BG` | 星级进度条深棕槽底 | `atlas_ui_hud` | `180×28` | `(0.0, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_9slice` / `12` / `+0px` | `1` | 圆角凹槽进度条背景 |
| `TEX_UI_HUD_STAR_BAR_FILL` | 星级进度条渐变亮金填充 | `atlas_ui_hud` | `172×20` | `(0.0, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_9slice` / `13` / `+0px` | `1` | 光泽金黄渐进条 |
| `TEX_UI_STAR_EMPTY` | 未点亮暗灰五星图标 | `atlas_ui_hud` | `44×44` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `18` / `+0px` | `1` | 内凹深灰棕未达成星槽 |
| `TEX_UI_STAR_FILLED` | 已点亮鎏金饱满五星图标 | `atlas_ui_hud` | `48×48` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `19` / `+0px` | `1` | 高饱和金黄立体五角星 |
| `TEX_UI_BTN_PAUSE` | 顶部暂停圆形按钮 | `atlas_ui_hud` | `72×72` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `20` / `+0px` | `1` | 木纹圆钮白双竖暂停图标 |
| `TEX_UI_BTN_RECIPE_BOOK` | 局内菜谱速查小本按钮 | `atlas_ui_hud` | `72×72` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `20` / `+0px` | `1` | 打开式复古皮革食谱书按钮 |
| `TEX_UI_BTN_CTRL_TOGGLE` | 点击寻路/摇杆模式切换钮 | `atlas_ui_hud` | `76×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `25` / `+0px` | `2` | 第1帧手指点触图标，第2帧摇杆手柄图标 |
| `TEX_UI_BTN_CHEF_SWAP` | 分裂地图主厨/老头一键切换钮 | `atlas_ui_hud` | `88×88` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `25` / `+0px` | `1` | 双头像循环切换箭头亮金大圆钮 |
| `TEX_UI_JOYSTICK_BASE` | 模式B浮动虚拟摇杆底盘环 | `atlas_ui_hud` | `156×156` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `20` / `+0px` | `1` | 35%半透磨砂白外环配四向微刻度 |
| `TEX_UI_JOYSTICK_KNOB` | 模式B浮动虚拟摇杆中心滑钮 | `atlas_ui_hud` | `76×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `22` / `+0px` | `1` | 75%半透暖白圆球，带轻微立体投影 |
| `TEX_UI_BTN_PRO_ACTION` | 模式B右侧交互/加工主钮 | `atlas_ui_hud` | `96×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `22` / `+0px` | `1` | 翠绿圆钮配抓取/菜刀双义图标 |
| `TEX_UI_BTN_PRO_DASH` | 模式B右侧冲刺(Dash)副钮 | `atlas_ui_hud` | `88×88` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `22` / `+0px` | `1` | 天蓝圆钮配疾风翼鞋图标，附带冷却扇形遮罩 |
| `TEX_UI_BTN_PRO_THROW` | 模式B右侧生料抛投(Throw)副钮 | `atlas_ui_hud` | `88×88` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `22` / `+0px` | `1` | 明橙圆钮配抛物线箭头，手持生料时亮起 |
| `TEX_UI_COOP_PING_WHEEL` | 2P联机快捷呼喊轮盘底盘 | `atlas_ui_hud` | `180×180` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `30` / `+0px` | `1` | 四象限半透明呼喊转盘底框 |
| `TEX_UI_COOP_PING_ICONS` | 2P快捷喊话4图标(缺肉/着火/扔菜/洗碗) | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_CTRL` / `ui_icon` / `32` / `+0px` | `4` | 4帧高辨识表情喊话弹幕气泡图标 |
| `TEX_UI_PANEL_PARCHMENT_9S` | 通用羊皮纸木框弹窗九宫格 | `atlas_ui_hud` | `128×128` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `40` / `+0px` | `1` | 暖米色手绘羊皮纸配圆角深木外框 |
| `TEX_UI_TITLE_RIBBON` | 弹窗顶部红金丝带标题横幅 | `atlas_ui_hud` | `360×84` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `44` / `+0px` | `1` | 翘尾中东红金卷轴横幅 |
| `TEX_UI_BTN_GREEN_9S` | 主确认翠绿立体按钮九宫格 | `atlas_ui_hud` | `120×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `45` / `+0px` | `1` | 带底部6px厚度的弹性果冻绿按钮 |
| `TEX_UI_BTN_AMBER_9S` | 辅助金橙立体按钮九宫格 | `atlas_ui_hud` | `120×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `45` / `+0px` | `1` | 用于升级购买与重玩挑战的亮金按钮 |
| `TEX_UI_BTN_RED_9S` | 危险/关闭珊瑚红按钮九宫格 | `atlas_ui_hud` | `120×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `45` / `+0px` | `1` | 用于退出关卡或清空确认 |
| `TEX_UI_BTN_DISABLED_9S` | 置灰不可用按钮九宫格 | `atlas_ui_hud` | `120×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `45` / `+0px` | `1` | 金币不足或前置未达时的暖灰石质按钮 |
| `TEX_UI_UPG_CARD_LOCKED` | 升级工坊卡牌-未解锁态 | `atlas_ui_hud` | `210×248` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_9slice` / `46` / `+0px` | `1` | 暗褐压低对比度锁链卡框 |
| `TEX_UI_UPG_CARD_BUYABLE` | 升级工坊卡牌-可购买高亮态 | `atlas_ui_hud` | `210×248` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_9slice` / `46` / `+0px` | `1` | 奶油亮底配翡翠金描边卡框 |
| `TEX_UI_UPG_CARD_MAXED` | 升级工坊卡牌-已满级盖章态 | `atlas_ui_hud` | `210×248` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_9slice` / `46` / `+0px` | `1` | 鎏金卡框叠加红底MAX勋章 |
| `TEX_UI_WORKLOAD_BOLT` | 升级操作复杂度闪电评级标(⚡) | `atlas_ui_hud` | `32×36` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `50` / `+0px` | `2` | 第1帧高负载预警橙电，第2帧减负绿盾 |
| `TEX_UI_MENU_TOGGLE_SWITCH` | 高风险菜品局前开关滑块 | `atlas_ui_hud` | `84×44` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `50` / `+0px` | `2` | 开(绿)/关(灰)两态拨动开关，防止误买烤盘毁档 |
| `TEX_UI_TAB_MEAT` | 工坊页签图标-1肉类切割 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 烤肉柱与双刀简约彩标 |
| `TEX_UI_TAB_WRAP` | 工坊页签图标-2饼皮包装 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 红白纸袋沙威玛彩标 |
| `TEX_UI_TAB_TOPPING` | 工坊页签图标-3酱料口味 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 石榴酱瓶与黄瓜彩标 |
| `TEX_UI_TAB_GRILL` | 工坊页签图标-4压烤副食 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 压烤盘与甜点彩标 |
| `TEX_UI_TAB_FRYER` | 工坊页签图标-5土豆炸锅 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 炸篮与金黄薯条彩标 |
| `TEX_UI_TAB_DRINK` | 工坊页签图标-6饮品热汤 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 可乐杯与香料汤碗彩标 |
| `TEX_UI_TAB_STAFF` | 工坊页签图标-7帮工安保装修 | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_WORKSHOP` / `ui_icon` / `48` / `+0px` | `1` | 老头红毡帽与警报徽章彩标 |
| `TEX_UI_MAP_ISLAND_CH1` | 章节地图微缩岛-Ch1街角店 | `atlas_ui_hud` | `220×168` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `42` / `+0px` | `1` | 漂浮红白棚微缩街角沙威玛小店缩略模型 |
| `TEX_UI_MAP_ISLAND_CH2` | 章节地图微缩岛-Ch2疾驰餐车 | `atlas_ui_hud` | `220×168` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `42` / `+0px` | `1` | 橙蓝双拼快餐车微缩公路缩略模型 |
| `TEX_UI_MAP_ISLAND_CH3` | 章节地图微缩岛-Ch3摇摆海盗船 | `atlas_ui_hud` | `220×168` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `42` / `+0px` | `1` | 扬帆破浪的微缩海盗厨房战船模型 |
| `TEX_UI_MAP_ISLAND_CH4` | 章节地图微缩岛-Ch4熔岩巴扎 | `atlas_ui_hud` | `220×168` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `42` / `+0px` | `1` | 紫穹顶火山浮岛与飞毯传送门微缩模型 |
| `TEX_UI_MAP_NODE_LOCKED` | 关卡地图节点-未解锁灰锁 | `atlas_ui_hud` | `76×76` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `46` / `+0px` | `1` | 深灰圆盘配黄铜小锁 |
| `TEX_UI_MAP_NODE_OPEN` | 关卡地图节点-当前可挑战高亮 | `atlas_ui_hud` | `84×84` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `46` / `+0px` | `2` | 2帧外圈金光呼吸脉动圆钮 |
| `TEX_UI_MAP_NODE_CLEARED` | 关卡地图节点-已通关底座(配1-3小星) | `atlas_ui_hud` | `80×80` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `46` / `+0px` | `1` | 翡翠绿镶金边圆钮，下方托载3枚迷你星位 |
| `TEX_UI_MAP_NODE_BOSS` | 关卡地图节点-章节Boss皇冠辣椒标 | `atlas_ui_hud` | `96×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `48` / `+0px` | `2` | 红金皇冠边框，专标1-5/2-5/3-5/4-5高难守关Boss |
| `TEX_UI_ENDLESS_BANNER` | 无尽巴扎冲刺入口皇冠横幅 | `atlas_ui_hud` | `320×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `50` / `+0px` | `1` | 紫金烈焰横幅配5颗口碑心徽记 |
| `TEX_UI_COOP_ROOM_CARD` | 2P房号联机入口卡片底框 | `atlas_ui_hud` | `320×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MAP` / `ui_icon` / `50` / `+0px` | `1` | 红蓝双厨击掌彩绘入口卡片 |
| `TEX_UI_STAMP_VICTORY` | 结算印章-沙威玛传奇金印 | `atlas_ui_hud` | `196×136` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_SETTLE` / `ui_icon` / `62` / `+0px` | `1` | 达成3星或通关4-5盖下的华丽红金火漆印章 |
| `TEX_UI_STAMP_TIMEUP` | 结算印章-打烊休业木印 | `atlas_ui_hud` | `196×136` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_SETTLE` / `ui_icon` / `62` / `+0px` | `1` | 未达1星时的诙谐斜盖关店木牌印章 |
| `TEX_UI_SETTINGS_ICONS` | 设置开关图标组(音效/音乐/震动) | `atlas_ui_hud` | `64×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_icon` / `52` / `+0px` | `6` | 6帧分别对应音效开关、BGM开关、触感震动开关 |
| `TEX_UI_TUTORIAL_HAND_TAP` | 新手引导-白手套点击手指 | `atlas_ui_hud` | `88×96` | `(0.2, 0.15)` | `L09_Diegetic_UI_And_HUD` | `SG_TUTORIAL` / `ui_icon` / `80` / `+0px` | `2` | 2帧向下轻点带水波涟漪的卡通白手套 |
| `TEX_UI_TUTORIAL_HAND_SWIPE` | 新手引导-白手套滑动箭头 | `atlas_ui_hud` | `128×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_TUTORIAL` / `ui_icon` / `80` / `+0px` | `2` | 引导上滑卷饼与横划扫币的轨迹手势图 |
| `TEX_UI_TUTORIAL_HAND_DRAG` | 新手引导-白手套拖拽出餐 | `atlas_ui_hud` | `96×112` | `(0.3, 0.2)` | `L09_Diegetic_UI_And_HUD` | `SG_TUTORIAL` / `ui_icon` / `80` / `+0px` | `2` | 捏住卷饼拖向顾客槽的教学手势图 |
| `TEX_UI_LOADING_WRAP_SPIN` | 加载界面旋转微缩烤肉卷徽标 | `atlas_ui_hud` | `128×128` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_LOADING` / `ui_icon` / `90` / `+0px` | `4` | 4帧轻快自转的沙威玛徽标，搭配分包加载进度条 |
| `TEX_UI_BMFONT_DIGITS_GOLD` | 位图大数字集-金币与连击(0-9/+x:) | `atlas_ui_hud` | `512×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `26` / `+0px` | `1` | 高42px粗圆描边金黄数字位图集，专供金币/飘字/连击 |
| `TEX_UI_BMFONT_DIGITS_WHITE` | 位图大数字集-倒计时与库存(0-9/:) | `atlas_ui_hud` | `512×64` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `26` / `+0px` | `1` | 高38px纯白深棕描边位图数字集，清晰标注料槽余量与倒计时 |
| `TEX_UI_HEART_LIFE_ENDLESS` | 无尽模式店铺口碑红心(满/碎) | `atlas_ui_hud` | `52×48` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_icon` / `21` / `+0px` | `2` | 第1帧红润完整口碑心，第2帧裂开灰心 |
| `TEX_UI_FEVER_BAR_FRAME` | 苏丹狂热6s倒计时金光条 | `atlas_ui_hud` | `280×32` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_HUD` / `ui_9slice` / `24` / `+0px` | `1` | 皇室紫金流光进度条，狂热冻结期间置顶闪烁 |
| `TEX_UI_RESULT_STAR_BIG` | 结算弹窗超大3D质感金星 | `atlas_ui_hud` | `136×136` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_SETTLE` / `ui_icon` / `60` / `+0px` | `2` | 第1帧凹槽暗星，第2帧轰然砸落带震屏的璀璨金星 |
| `TEX_UI_LOGO_TITLE_CN` | 主界面毛毡缝线招牌Logo《老板来一卷》 | `atlas_ui_hud` | `620×220` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_icon` / `55` / `+0px` | `1` | 原木双柱+红虚线缝边粗亚麻招牌+咖啡色毛毡剪字《老板来一卷》主标题Logo |
| `TEX_UI_SPLASH_BG_DIORAMA` | 主菜单定格毛毡黏土微缩烤肉摊全景主视觉(@1x) | `atlas_ui_hud` | `375×667` | `(0.5, 0.5)` | `L00_Backdrop` | `SG_MENU` / `static_bake` / `0` / `+0px` | `1` | 胡桃木桌面+针刺羊毛毡主厨与红毡帽老头+素烧陶砖与红白亚麻棚微缩木盒主视觉(@1x 2x铺满屏) |
| `TEX_UI_RECIPE_CARD_ROW_9S` | 菜谱图鉴步骤行底框九宫格 | `atlas_ui_hud` | `120×96` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_MENU` / `ui_9slice` / `46` / `+0px` | `1` | 浅米色带虚线分隔符的食谱公式展示条 |
| `TEX_UI_CH2_TRUCK_HUD_WARN` | 餐车分离倒计时小图标 | `atlas_ui_hud` | `56×56` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_ALERT` / `ui_icon` / `29` / `+0px` | `2` | 两辆小餐车向左右分开的警示图标 |
| `TEX_UI_CH3_TILT_HUD_WARN` | 海盗船倾斜倒计时船舵图标 | `atlas_ui_hud` | `56×56` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_ALERT` / `ui_icon` / `29` / `+0px` | `2` | 左右摇晃的木质船舵预警图标 |
| `TEX_UI_CH4_LAVA_HUD_WARN` | 火山喷发倒计时火球图标 | `atlas_ui_hud` | `56×56` | `(0.5, 0.5)` | `L09_Diegetic_UI_And_HUD` | `SG_ALERT` / `ui_icon` / `29` / `+0px` | `2` | 即将喷发的火山口警示图标 |

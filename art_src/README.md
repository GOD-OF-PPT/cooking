# `art_src/` — 定格毛毡黏土微缩手工素材热替换目录

本目录为 [scripts/build_art_assets.py](../scripts/build_art_assets.py) 的高优先级手工资产覆写入口，实现**游戏代码零改动热替换**。

## 使用规则
1. 查找目标资产 ID（见 [data/textures.json](../data/textures.json) 与 [docs/art/03-full-texture-enumeration.md](../docs/art/03-full-texture-enumeration.md)）。
2. 将实拍抠图或手绘定格 PNG（透明底 RGBA、`@2x` 分辨率、全哑光零塑料高光）按以下命名放入本目录：
   - 单帧资产：`art_src/<TEX_ID>.png`（如 `art_src/TEX_CHEF_MAIN_HEAD_S.png`）
   - 多帧动画：`art_src/<TEX_ID>_f00.png`、`art_src/<TEX_ID>_f01.png` ...
3. 运行：
   ```bash
   python3 scripts/build_art_assets.py && python3 scripts/verify_specs.py
   ```
   打包器将自动优先载入 `art_src/` 中的手工 PNG、按 `data/textures.json` 规范尺寸缩放并添加 `2px` 防渗边后重新装入对应 `assets/atlases/atlas_*.webp`。

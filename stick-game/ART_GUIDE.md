# Art guide (for the art team)

Every image in the game is a **placeholder JPG**. Replace any file with final art
of the **same file name and pixel size** and the game picks it up, with no code changes.

## Rules

* **Transparency:** JPG has no alpha. Paint the background of sprites in pure
  magenta **#FF00FF**; the game keys it out when loading (with a soft edge, so slight
  JPG fringes are fine). Files marked *opaque* below (screens, tiles) are drawn as they are.
* **Want real alpha?** Save a PNG instead and change the extension for that entry in
  `src/game/assets.js`. Keying is skipped automatically for PNGs.
* **Spritesheets** are a single horizontal strip with frame 1 on the left. Frame counts
  follow the design doc (e.g. Termite Move = 4, Beaver Run = 6, Queen Ant Lay eggs = 6).
* **Facing:** Zhizhi's sheets (`characters/小木偶_*.png`, 96×96 frames, shown at 0.75×) have
  one row per facing: row 1 = facing **down** (front), row 2 = **up** (back), row 3 =
  **right** (side); the game mirrors the sprite for left. Monsters
  (`monsters/<monster>/*.png`) are top-down and face **down** the screen; the game rotates
  them towards where they are going. Each action is one horizontal strip of square frames
  (64, 96 or 128 px); the frame count is the strip width ÷ height.
* **Branches** (`branches/樹枝_<shape>_NN.png`, 128×128, transparent PNG) are final art,
  drawn at **16 px per board unit** with the branch centred. The image *is* the geometry: the
  crafting board and the AI recogniser use its alpha channel. After changing one, run
  `npm run masks` (or `npm run dataset` to also preview the training data), then retrain.
* **Weapons** (`weapons/*.jpg`, 128×128) point **right** with the handle on the left. They are
  used for icons, the held weapon and pedestal turrets.
* `npm run placeholders` recreates any missing placeholder. It never overwrites existing
  files unless you run the Python script with `--force`.

## File list (180 files)

| File | Size | Background |
|---|---|---|
| public/assets/ui/背景/主選單背景.png | 960×540 | opaque |
| public/assets/ui/背景/工作臺背景.png | 960×540 | opaque |
| public/assets/ui/背景/過關背景.png | 960×540 | opaque |
| public/assets/ui/背景/失敗背景_營地失守.png | 960×540 | opaque |
| public/assets/ui/背景/失敗背景_散架.png | 960×540 | opaque |
| public/assets/ui/面板/大型面板.png | 912×512 | alpha (pixel art) |
| public/assets/ui/面板/暫停面板.png | 360×330 | alpha (pixel art) |
| public/assets/ui/面板/結算面板.png | 480×320 | alpha (pixel art) |
| public/assets/ui/面板/辨識結果框.png | 264×300 | alpha (pixel art) |
| public/assets/ui/面板/物品詳情框.png | 272×368 | alpha (pixel art) |
| public/assets/ui/面板/對話框.png | 640×160 | alpha (pixel art) |
| public/assets/ui/面板/標題牌.png | 480×128 | alpha (pixel art) |
| public/assets/ui/按鈕/按鈕底圖_一般.png | 192×64 | alpha (pixel art) |
| public/assets/ui/按鈕/按鈕底圖_滑過.png | 192×64 | alpha (pixel art) |
| public/assets/ui/按鈕/按鈕底圖_按下.png | 192×64 | alpha (pixel art) |
| public/assets/ui/按鈕/分頁標籤_一般.png | 144×48 | alpha (pixel art) |
| public/assets/ui/按鈕/分頁標籤_選取.png | 144×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_左轉.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_右轉.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_暫停.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_清空.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_移除.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_翻轉.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_背包.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_返回.png | 48×48 | alpha (pixel art) |
| public/assets/ui/按鈕/圖示_關閉.png | 48×48 | alpha (pixel art) |
| public/assets/ui/合成/材料格.png | 64×64 | alpha (pixel art) |
| public/assets/ui/合成/材料格_選取.png | 64×64 | alpha (pixel art) |
| public/assets/ui/合成/寶石鑲嵌格.png | 48×48 | alpha (pixel art) |
| public/assets/ui/合成/材料欄面板.png | 200×430 | alpha (pixel art) |
| public/assets/ui/合成/組裝台底圖.png | 440×300 | alpha (pixel art) |
| public/assets/ui/寶石能量條/寶石能量條_框.png | 160×20 | alpha (pixel art) |
| public/assets/ui/寶石能量條/寶石能量條_填充.png | 160×20 | alpha (pixel art) |
| public/assets/ui/操作說明/鍵帽.png | 48×48 | alpha (pixel art) |
| public/assets/ui/操作說明/鍵帽_寬.png | 96×48 | alpha (pixel art) |
| public/assets/ui/操作說明/滑鼠_左鍵.png | 48×64 | alpha (pixel art) |
| public/assets/ui/操作說明/滑鼠_右鍵.png | 48×64 | alpha (pixel art) |
| public/assets/ui/血條/主角血條_框.png | 200×24 | alpha (pixel art) |
| public/assets/ui/血條/主角血條_填充.png | 168×12 | alpha (pixel art) |
| public/assets/ui/血條/營地血條_框.png | 200×24 | alpha (pixel art) |
| public/assets/ui/血條/營地血條_填充.png | 168×12 | alpha (pixel art) |
| public/assets/ui/血條/Boss血條_框.png | 480×24 | alpha (pixel art) |
| public/assets/ui/血條/Boss血條_填充.png | 448×12 | alpha (pixel art) |
| public/assets/ui/選關/第1章縮圖.png | 192×108 | alpha (pixel art) |
| public/assets/ui/選關/第2章縮圖.png | 192×108 | alpha (pixel art) |
| public/assets/ui/選關/第3章縮圖.png | 192×108 | alpha (pixel art) |
| public/assets/ui/選關/第4章縮圖.png | 192×108 | alpha (pixel art) |
| public/assets/ui/選關/鎖頭.png | 64×64 | alpha (pixel art) |
| public/assets/ui/選關/關卡卡片框.png | 212×184 | alpha (pixel art) |
| public/assets/ui/選關/關卡卡片框_選取.png | 212×184 | alpha (pixel art) |
| public/assets/tiles/dirt.png | 32×32 | opaque |
| public/assets/tiles/forest_A.png | 32×32 | opaque |
| public/assets/tiles/forest_B.png | 32×32 | opaque |
| public/assets/tiles/forest_C.png | 32×32 | opaque |
| public/assets/tiles/ground_with_stone.png | 32×32 | opaque |
| public/assets/tiles/water.png | 32×32 | opaque |
| public/assets/tiles/white_flower.png | 32×32 | opaque |
| public/assets/tiles/yellow_flower.png | 32×32 | opaque |
| public/assets/world/carpenter_house.jpg | 220×180 | magenta keyed |
| public/assets/world/campfire.jpg (a PNG file despite the name) | 384×96 (4 frames of 96×96) | real alpha, no keying |
| public/assets/world/crafting_bench.jpg | 96×64 | magenta keyed |
| public/assets/world/tree_dead.png | 128×160 | magenta keyed |
| public/assets/world/tree_oak.png | 128×160 | magenta keyed |
| public/assets/world/tree_pine.png | 128×160 | magenta keyed |
| public/assets/world/tree_willow.png | 128×160 | magenta keyed |
| public/assets/world/tree_cherry.png | 128×160 | magenta keyed |
| public/assets/world/pebble.jpg | 24×24 | magenta keyed |
| public/assets/world/pedestal.jpg | 64×64 | magenta keyed |
| public/assets/world/cheval_de_frise.jpg | 128×56 | magenta keyed |
| public/assets/fx/eyes_in_dark.jpg | 32×16 | magenta keyed |
| public/assets/characters/小木偶_待機.png (idle) | 192×288 (2 frames × 3 facings, 96×96) | PNG alpha |
| public/assets/characters/小木偶_走路.png (walk) | 384×288 (4 frames × 3 facings, 96×96) | PNG alpha |
| public/assets/characters/小木偶_揮砍.png (slash: swords, axes, hammers...) | 384×288 (4 × 3, 96×96) | PNG alpha |
| public/assets/characters/小木偶_突刺.png (thrust: spear, trident, shield bash) | 288×288 (3 × 3, 96×96) | PNG alpha |
| public/assets/characters/小木偶_射擊.png (shoot: bows, slingshot, guns) | 384×288 (4 × 3, 96×96) | PNG alpha |
| public/assets/characters/小木偶_修補回血.png (repair / heal at the bench) | 384×288 (4 × 3, 96×96) | PNG alpha |
| public/assets/characters/小木偶_撿取建造.png (shake trees, build, mount weapons) | 384×288 (4 × 3, 96×96) | PNG alpha |
| public/assets/characters/小木偶_散架死亡.png (falls apart; played backwards to reassemble) | 480×96 (5 frames of 96×96, facing right) | PNG alpha |
| public/assets/monsters/termite/白蟻_移動.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/termite/白蟻_啃咬.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/termite/白蟻_死亡.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/ant_soldier/蟻兵_移動.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/ant_soldier/蟻兵_啃咬.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/ant_soldier/蟻兵_死亡.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/ant_soldier/蟻兵_孵化.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/woodpecker/啄木鳥_飛行.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/woodpecker/啄木鳥_啄擊.png | 320×64 (5 frames of 64×64) | magenta keyed |
| public/assets/monsters/woodpecker/啄木鳥_死亡.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/beaver/河狸_奔跑.png | 576×96 (6 frames of 96×96) | magenta keyed |
| public/assets/monsters/beaver/河狸_啃樹枝.png | 480×96 (5 frames of 96×96) | magenta keyed |
| public/assets/monsters/beaver/河狸_死亡.png | 384×96 (4 frames of 96×96) | magenta keyed |
| public/assets/monsters/lizard/噴火蜥蜴_爬行.png | 768×128 (6 frames of 128×128) | magenta keyed |
| public/assets/monsters/lizard/噴火蜥蜴_蓄力.png | 512×128 (4 frames of 128×128) | magenta keyed |
| public/assets/monsters/lizard/噴火蜥蜴_噴火.png | 512×128 (4 frames of 128×128) | magenta keyed |
| public/assets/monsters/lizard/噴火蜥蜴_死亡.png | 640×128 (5 frames of 128×128) | magenta keyed |
| public/assets/monsters/queen_ant/蟻后_待機移動.png | 512×128 (4 frames of 128×128) | magenta keyed |
| public/assets/monsters/queen_ant/蟻后_產卵.png | 768×128 (6 frames of 128×128) | magenta keyed |
| public/assets/monsters/queen_ant/蟻后_死亡.png | 768×128 (6 frames of 128×128) | magenta keyed |
| public/assets/monsters/effects/噴火火焰.png | 512×128 (4 frames of 128×128) | magenta keyed |
| public/assets/monsters/effects/建築燃燒.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/effects/木屑飛散.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/effects/死亡煙霧.png | 256×64 (4 frames of 64×64) | magenta keyed |
| public/assets/monsters/effects/蟻卵.png | 64×64 | magenta keyed |
| public/assets/projectiles/arrow.jpg | 32×8 | magenta keyed |
| public/assets/projectiles/pebble.jpg | 12×12 | magenta keyed |
| public/assets/projectiles/bullet.jpg | 12×6 | magenta keyed |
| public/assets/projectiles/orb.jpg | 20×20 | magenta keyed |
| public/assets/branches/樹枝_分叉_01.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_分叉_02.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_分叉_03.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_分叉_04.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_分叉_05.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_弧形_01.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_弧形_02.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_弧形_03.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_弧形_04.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_弧形_05.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_直_01.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_直_02.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_直_03.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_直_04.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_直_05.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_短粗_01.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_短粗_02.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_短粗_03.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_短粗_04.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_短粗_05.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_轉角_01.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_轉角_02.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_轉角_03.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_轉角_04.png | 128×128 | magenta keyed |
| public/assets/branches/樹枝_轉角_05.png | 128×128 | magenta keyed |
| public/assets/branches/small_icon/樹枝_分叉_01.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_分叉_02.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_分叉_03.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_分叉_04.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_分叉_05.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_弧形_01.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_弧形_02.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_弧形_03.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_弧形_04.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_弧形_05.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_直_01.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_直_02.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_直_03.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_直_04.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_直_05.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_短粗_01.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_短粗_02.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_短粗_03.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_短粗_04.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_短粗_05.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_轉角_01.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_轉角_02.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_轉角_03.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_轉角_04.png | 32×32 | magenta keyed |
| public/assets/branches/small_icon/樹枝_轉角_05.png | 32×32 | magenta keyed |
| public/assets/weapons/staff.jpg | 128×128 | magenta keyed |
| public/assets/weapons/twin_swords.jpg | 128×128 | magenta keyed |
| public/assets/weapons/nunchucks.jpg | 128×128 | magenta keyed |
| public/assets/weapons/meteor_hammer.jpg | 128×128 | magenta keyed |
| public/assets/weapons/spear.jpg | 128×128 | magenta keyed |
| public/assets/weapons/trident.jpg | 128×128 | magenta keyed |
| public/assets/weapons/sword.jpg | 128×128 | magenta keyed |
| public/assets/weapons/greatsword.jpg | 128×128 | magenta keyed |
| public/assets/weapons/axe.jpg | 128×128 | magenta keyed |
| public/assets/weapons/hammer.jpg | 128×128 | magenta keyed |
| public/assets/weapons/bow.jpg | 128×128 | magenta keyed |
| public/assets/weapons/slingshot.jpg | 128×128 | magenta keyed |
| public/assets/weapons/pistol.jpg | 128×128 | magenta keyed |
| public/assets/weapons/shotgun.jpg | 128×128 | magenta keyed |
| public/assets/weapons/sniper_rifle.jpg | 128×128 | magenta keyed |
| public/assets/weapons/smg.jpg | 128×128 | magenta keyed |
| public/assets/weapons/rifle.jpg | 128×128 | magenta keyed |
| public/assets/weapons/gatling_gun.jpg | 128×128 | magenta keyed |
| public/assets/weapons/shield.jpg | 128×128 | magenta keyed |
| public/assets/weapons/cheval.jpg | 128×128 | magenta keyed |
| public/assets/items/電寶石_圖示.png (lightning gem icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/電寶石_掉落.png (lightning gem lying in the world) | 32×32 | PNG alpha |
| public/assets/items/毒寶石_圖示.png (poison gem icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/毒寶石_掉落.png (poison gem lying in the world) | 32×32 | PNG alpha |
| public/assets/items/火寶石_圖示.png (fire gem icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/火寶石_掉落.png (fire gem lying in the world) | 32×32 | PNG alpha |
| public/assets/items/水寶石_圖示.png (water gem icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/水寶石_掉落.png (water gem lying in the world) | 32×32 | PNG alpha |
| public/assets/items/冰寶石_圖示.png (ice gem icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/冰寶石_掉落.png (ice gem lying in the world) | 32×32 | PNG alpha |
| public/assets/items/石頭_圖示.png (pebbles / stone icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/石頭_掉落.png (pebbles / stone lying in the world) | 32×32 | PNG alpha |
| public/assets/items/槍製造書_圖示.png (gun crafting manual icon: HUD, bench) | 128×128 | PNG alpha |
| public/assets/items/槍製造書_掉落.png (gun crafting manual lying in the world) | 32×32 | PNG alpha |
| public/assets/items/arrows.jpg | 32×32 | magenta keyed |

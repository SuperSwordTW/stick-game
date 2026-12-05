# Zhizhi: The Twig Defender

A 2D top-down crafting / tower-defense web game built with **Phaser 4 + Vite**.
Zhizhi, the old carpenter's last wooden puppet, gathers branches, freely assembles
them into weapons and defences at a crafting bench, and protects the carpenter's
house through four chapters of monster waves.

Weapons are recognised by a **convolutional neural network** trained on branch
arrangements. The bench tells the player what the creation most resembles, but never
the similarity percentage. Similarity decides the damage and the quality grade:
**Common, Rare, Epic, Legendary or Mythical**.

## Running

```bash
npm install
npm run dev-nolog        # http://localhost:8080
npm run build-nolog      # production build in dist/
```

(`npm run dev` / `npm run build` also work; they additionally run the Phaser template's
anonymous usage ping in `log.js`.)

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move |
| Mouse | Aim |
| Left click | Attack. Hold it for the nunchucks, SMG and Gatling gun, and hold then release to draw the bow or slingshot |
| Right click (hold) | Block with a shield |
| E | Interact: shake trees, use the crafting bench, mount or unmount a weapon on a pedestal |
| 1–9 / mouse wheel | Switch weapon |
| B | Build mode: 1 = cheval-de-frise, 2 = pedestal, R = rotate, click = place, B / right-click / Esc = leave |
| R | Repair Zhizhi (3 branches) |
| N | Begin the night (at the campfire, once the day's quests are done) |
| Tab | Backpack: materials (repairs, arrows), weapons (equip), gems (socket into the equipped melee weapon) |
| H | Help (controls and tips) |
| Esc | Pause menu: continue, restart the chapter, main menu |

**At the crafting bench:** drag a branch from the palette onto the board and release it; drag a
placed branch to move it, or drag it off the board to put it back. Rotation is free: hold R / Q, or
use the mouse wheel (15° a notch, 5° with Shift). F flips, right-click removes. The tool buttons under
the board do the same. Press 辨識武器 (Identify, or Enter) to let the AI name the creation, then
確認使用 (Use) to craft it; a melee weapon can get a gem socketed via the gem slot in the result panel.
No blueprints are shown: any arrangement can be crafted, and the AI decides what it is.

## How the design document is implemented

| Design point | Implementation |
|---|---|
| 5 trees, 25 branch shapes | `src/game/data/branches.js` (Pine, Willow, Dead, Cherry, Oak). Every tree drops the same stick in any of 25 hand-drawn shapes (5 families: forked, curved, straight, stubby, bent) |
| Free combination + CNN recognition | `src/game/ai/*`: rasteriser, CNN, similarity, recogniser |
| Damage from similarity, 5 quality grades | `GRADES` / `damageFor()` in `src/game/data/weapons.js` |
| Preview without percentage | Crafting bench 辨識結果 (recognition) panel |
| 20 weapons with their actions | `WEAPONS` + attack patterns in `src/game/systems/Combat.js` |
| White motion trails; gem-coloured trails | `Combat.sweep/thrust/chop/ring` use the gem colour |
| Gems: Paralyze, Poison, Burn, Knockback, Freeze | `src/game/data/gems.js`, status effects in `Enemy.js` |
| Pebbles are slingshot ammo | Slingshot will not fire at 0 pebbles |
| Pedestals cost branches, mount weapons | `Pedestal` in `Structures.js` (6 branches) |
| Ranged turrets hit one target; melee hits many and harder | Projectiles stop on the first hit; melee turrets get ×1.15 damage and a wide arc |
| Monsters and animation frame counts | `src/game/data/monsters.js`, `src/game/assets.js` |
| Story and chapters 1–4 | `src/game/data/chapters.js` (quests, waves, bosses, unlocks) |
| Placeholder JPG art | `public/assets/**`. See **ART_GUIDE.md** |

### Interpretation choices (easy to change)

* **Gems are melee-only**, as Chapter 4 states. The table also lists coloured arrows and
  bullets: set `GEMS_MELEE_ONLY = false` in `src/game/data/gems.js` to allow them.
* **Bow ammo:** arrows are made in the backpack (1 branch → 5 arrows).
* **Guns** have unlimited ammo. **Turrets** don't use ammo.
* **Health from branches:** R or the backpack repairs Zhizhi (3 branches → +40 HP); the backpack
  also repairs the camp (3 branches → +50 HP).
* **Chapter 1** is scripted so the sun rises when the camp reaches 1 HP (or when the wave is beaten).
* Chapter 2 mini-boss: **Giant Beaver**. Chapter 3 boss: **Queen Ant**, which lays eggs that hatch
  into ant soldiers and drops the gun manual and a gem. Chapter 4 boss: **Inferno Lizard**.
* **Gun discovery:** before the gun manual, gun classes are masked out of the CNN's output. After it,
  all 6 guns must be discovered by experimenting.

## The CNN

* `src/game/ai/cnn.js` is a dependency-free CNN (3 conv + pool blocks, 2 dense layers, Adam).
  The same code trains in Node and runs inference in the browser.
* Branch geometry comes from the art: `npm run masks` turns the alpha channel of each
  `public/assets/branches/*.png` into `src/game/data/branchMasks.js`, which the crafting board
  (hit-test, fitting) and the rasteriser use.
* `src/game/data/templates.js` holds 3 reference arrangements per weapon, built from the 25
  shapes. `src/game/ai/dataset.js` generates the training data: fresh random variants every
  epoch (8 orientations plus noise, mirroring, per-piece placement slop, substitution by a
  sibling shape, e.g. one straight stick for another).
* An arrangement is rasterised to 32×32 (`geometry.js`), centred on its bounding box so
  position doesn't matter. Size is kept, so a greatsword still differs from a sword.
* **Similarity** = √(classifier confidence among unlocked classes) × (cosine similarity between
  the build's 64-d embedding and the closest blueprint prototype, any variant and any pose)⁴,
  then calibrated per weapon so all weapons share one grade scale. Exact blueprints grade
  Legendary or Mythical, slightly sloppy builds Epic or Legendary, very sloppy builds Rare,
  and random junk Common. `npm run train -- --calibrate-only` redoes prototypes and calibration
  without retraining.

```bash
npm run dataset # rebuild masks, check blueprints, write previews to scripts/dataset-preview/
                # (add `-- --per-class 500 --out data/weapons` to save a fixed dataset)
npm run train   # ~25 min on a laptop CPU → public/models/weapon-cnn.json
npm run eval    # per-class accuracy, confusions and grade distribution
```

To add a weapon or a blueprint variant: edit `weapons.js` / `templates.js`, check it with
`npm run dataset`, then `npm run train`. After changing branch art, retrain too.

## Project layout

```
src/game/
  main.js              Phaser config & scene list
  assets.js            asset manifest (every placeholder file) + animations
  state.js             inventory / progress / save (localStorage)
  ai/                  geometry rasteriser, CNN, similarity, recogniser
  data/                branches, weapons, blueprints, monsters, gems, chapters
  systems/             Combat, Enemy, Player, Structures, QuestGuide, Workshop (repairs, arrows, gems)
  scenes/              Boot, Preloader, MainMenu, ChapterSelect, Game, UI, Crafting, Result
  ui/widgets.js        UI kit: nine-slice panels / buttons, tabs, slots, bars, keycaps (Chinese text wrap)
  ui/overlays.js       help, pause menu and backpack overlays
scripts/
  train-cnn.mjs        CNN training
  eval-cnn.mjs         evaluation report
  build-branch-masks.mjs branch PNGs → src/game/data/branchMasks.js
  make-dataset.mjs     dataset previews / export
  make_placeholders.py placeholder JPG generator (Pillow)
  export-art-spec.mjs  feeds the generator
  make-art-guide.mjs   regenerates ART_GUIDE.md
public/models/weapon-cnn.json   trained weights
```

Progress is saved automatically at the start of each chapter (Main menu → Continue,
or *Retry chapter* after a defeat). In the browser console `window.__zhizhi` is the Phaser game.

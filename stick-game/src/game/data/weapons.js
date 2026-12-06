// Weapon catalogue. The ORDER of WEAPON_IDS is the CNN's output class order:
// if you change it you must retrain (npm run train).
//
// kind:    melee | ranged | structure
// pattern: how the attack is executed (see systems/Combat.js)
// dmg:     base damage for a perfect (100% similar) build before quality bands
// cd:      cooldown in ms        range: px        arc: degrees for slashes
export const WEAPONS = {
    staff:        { name: '法杖',          kind: 'melee',  pattern: 'swing',   action: '輕揮',                         dmg: 9,  cd: 330,  range: 80,  arc: 120, knock: 60,  orb: true },
    twin_swords:  { name: '雙劍',    kind: 'melee',  pattern: 'twin',    action: '左右連斬兩下',            dmg: 8,  cd: 420,  range: 70,  arc: 120, knock: 40 },
    nunchucks:    { name: '雙節棍',      kind: 'melee',  pattern: 'spin',    action: '按住持續旋轉',           dmg: 5,  cd: 160,  range: 66,  arc: 360, knock: 30,  hold: true },
    meteor_hammer:{ name: '流星錘',  kind: 'melee',  pattern: 'meteor',  action: '先往左再往右甩',              dmg: 15, cd: 620,  range: 120, arc: 150, knock: 120 },
    spear:        { name: '長矛',          kind: 'melee',  pattern: 'thrust',  action: '向前突刺',                      dmg: 14, cd: 520,  range: 125, arc: 22,  knock: 90 },
    trident:      { name: '三叉戟',        kind: 'melee',  pattern: 'trident', action: '突刺加橫掃',            dmg: 13, cd: 650,  range: 115, arc: 30,  knock: 80 },
    sword:        { name: '劍',          kind: 'melee',  pattern: 'swing',   action: '重斬',                         dmg: 16, cd: 500,  range: 80,  arc: 140, knock: 90 },
    greatsword:   { name: '大劍',     kind: 'melee',  pattern: 'swing',   action: '超重斬，非常慢',        dmg: 36, cd: 1350, range: 100, arc: 170, knock: 200, heavy: true },
    axe:          { name: '斧頭',            kind: 'melee',  pattern: 'chop',    action: '由上往下劈砍',                       dmg: 21, cd: 720,  range: 75,  arc: 70,  knock: 100, lumber: true },
    hammer:       { name: '錘子',         kind: 'melee',  pattern: 'smash',   action: '高舉重砸，很慢',     dmg: 26, cd: 1200, range: 95,  arc: 360, knock: 170 },
    bow:          { name: '弓',            kind: 'ranged', pattern: 'charge',  action: '拉弓射箭（需要箭矢）', dmg: 22, cd: 450,  range: 520, ammo: 'arrows', speed: 620, proj: 'proj_arrow' },
    slingshot:    { name: '彈弓',      kind: 'ranged', pattern: 'charge',  action: '拉彈弓射石頭（需要石頭）', dmg: 15, cd: 380, range: 420, ammo: 'pebbles', speed: 520, proj: 'proj_pebble' },
    pistol:       { name: '手槍',         kind: 'ranged', pattern: 'single',  action: '單發射擊',                         dmg: 14, cd: 330,  range: 480, speed: 900, proj: 'proj_bullet', gun: true },
    shotgun:      { name: '霰彈槍',        kind: 'ranged', pattern: 'shotgun', action: '近距離扇形散射',              dmg: 7,  cd: 900,  range: 260, speed: 750, proj: 'proj_bullet', gun: true, pellets: 6, spread: 34 },
    sniper_rifle: { name: '狙擊槍',   kind: 'ranged', pattern: 'single',  action: '遠距離單發，射速慢',   dmg: 65, cd: 1700, range: 1100, speed: 1600, proj: 'proj_bullet', gun: true },
    smg:          { name: '衝鋒槍', kind: 'ranged', pattern: 'auto',    action: '按住連續射擊',                 dmg: 5,  cd: 85,   range: 380, speed: 850, proj: 'proj_bullet', gun: true, hold: true, spread: 8 },
    rifle:        { name: '步槍',          kind: 'ranged', pattern: 'burst',   action: '中距離三連發',                dmg: 10, cd: 650,  range: 600, speed: 1000, proj: 'proj_bullet', gun: true, burst: 3 },
    gatling_gun:  { name: '加特林機槍',    kind: 'ranged', pattern: 'gatling', action: '按住加速，然後高速掃射', dmg: 5, cd: 55, range: 480, speed: 950, proj: 'proj_bullet', gun: true, hold: true, spread: 10, revMs: 900,
                    // overheat: `shots` shots in a row max it out, then it locks for `lock` ms
                    // (`turretLock` on a pedestal) and has to spin up again; it cools by
                    // `cool` (share of the bar) per second
                    overheat: { shots: 55, cool: 0.35, lock: 2500, turretLock: 5000 } },
    shield:       { name: '盾牌',         kind: 'melee',  pattern: 'shield',  action: '按住右鍵格擋，點擊盾擊', dmg: 7, cd: 500, range: 60, arc: 90, knock: 220 },
    cheval:       { name: '拒馬', kind: 'structure', pattern: 'none', action: '尖刺路障：放置後擋住怪物', dmg: 6, cd: 600, hp: 160 }
};

export const WEAPON_IDS = Object.keys(WEAPONS);
export const GUN_IDS = WEAPON_IDS.filter(id => WEAPONS[id].gun);

// Weapon families: a crafting quest that asks for a family accepts any of its
// members. `main` is the weapon the tutorial shows as the reference shape.
export const FAMILIES = {
    sword: { name: '劍', main: 'sword', ids: ['sword', 'greatsword', 'twin_swords'] },
    gun:   { name: '槍', main: 'pistol', ids: GUN_IDS }
};

export const isMelee = (id) => WEAPONS[id]?.kind === 'melee';
export const isRanged = (id) => WEAPONS[id]?.kind === 'ranged';

// Quality grades. `min` is the similarity (0..1) needed; `mult` scales damage.
export const GRADES = [
    { id: 'common',    name: '普通',    min: 0,    mult: 0.70, color: 0xb8b8b8, css: '#b8b8b8' },
    { id: 'rare',      name: '稀有',      min: 0.55, mult: 0.90, color: 0x4aa3ff, css: '#4aa3ff' },
    { id: 'epic',      name: '史詩',      min: 0.72, mult: 1.10, color: 0xb05cff, css: '#b05cff' },
    { id: 'legendary', name: '傳說', min: 0.85, mult: 1.35, color: 0xffa726, css: '#ffa726' },
    { id: 'mythical',  name: '神話',  min: 0.94, mult: 1.70, color: 0xff3d6e, css: '#ff3d6e' }
];

export function gradeFor (similarity)
{
    let g = GRADES[0];
    for (const grade of GRADES) if (similarity >= grade.min) g = grade;
    return g;
}

// Damage inside a band is interpolated by similarity so two "Epic" swords can
// still differ slightly.
export function damageFor (weaponId, similarity)
{
    const w = WEAPONS[weaponId];
    const g = gradeFor(similarity);
    const v = w.dmg * g.mult * (0.85 + 0.3 * similarity);
    return Math.max(1, Math.round(v * 10) / 10);
}

// Gems drop from bosses and can be socketed into MELEE weapons (and therefore
// melee turrets). Set GEMS_MELEE_ONLY to false to allow ranged weapons too:
// the design table also lists coloured arrows/pellets/bullets.
export const GEMS_MELEE_ONLY = true;

export const GEMS = {
    lightning: { name: '電寶石', color: 0xffe23a, css: '#ffe23a', effect: 'paralyze', label: '麻痺', desc: '命中讓敵人短暫麻痺' },
    poison:    { name: '毒寶石',    color: 0x9b3cff, css: '#b06cff', effect: 'poison',   label: '中毒',   desc: '命中造成持續傷害' },
    fire:      { name: '火寶石',      color: 0xff3b2a, css: '#ff5b4a', effect: 'burn',     label: '灼傷',     desc: '命中造成短時間的強烈灼傷' },
    water:     { name: '水寶石',     color: 0x1f3fae, css: '#4f7fff', effect: 'knockback', label: '擊退', desc: '命中把敵人沖開' },
    ice:       { name: '冰寶石',       color: 0xbfeaff, css: '#bfeaff', effect: 'freeze',   label: '冰凍',   desc: '命中先減速，再冰凍' }
};

export const GEM_IDS = Object.keys(GEMS);

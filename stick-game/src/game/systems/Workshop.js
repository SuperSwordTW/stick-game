// Things Zhizhi can do with materials outside the crafting board: repair
// himself (R / backpack), repair the camp, whittle arrows and socket gems.
// Every action returns { ok, msg } so the caller can show the message.
import { S, changed, spendAnyBranches, branchTotal } from '../state.js';
import { WEAPONS } from '../data/weapons.js';
import { GEMS, GEMS_MELEE_ONLY } from '../data/gems.js';

export const REPAIR_COST = 3, CAMP_REPAIR_COST = 3, ARROW_COST = 1;
export const PEDESTAL_COST = 15;   // branches to build a turret (塔台)

export function repairSelf (game)
{
    const p = game.player;
    if (!p?.alive) return { ok: false, msg: '小木偶正在重新組裝…' };
    const first = !S().flags.repaired;
    if (!first && p.hp >= p.maxHp) return { ok: false, msg: '小木偶沒有受傷。' };
    if (!spendAnyBranches(REPAIR_COST)) return { ok: false, msg: `樹枝不夠（需要 ${REPAIR_COST} 根）。` };
    p.heal(first ? p.maxHp : 40);   // also plays the repair animation
    S().flags.repaired = true;
    changed('hp');
    return { ok: true, msg: first ? '小木偶又完好如初了！' : '+40 生命' };
}

export function repairCamp (game)
{
    const camp = game.camp;
    if (camp.hp >= camp.maxHp) return { ok: false, msg: '營地沒有受損。' };
    if (!spendAnyBranches(CAMP_REPAIR_COST)) return { ok: false, msg: `樹枝不夠（需要 ${CAMP_REPAIR_COST} 根）。` };
    camp.hp = Math.min(camp.maxHp, camp.hp + 50);
    changed('camp');
    return { ok: true, msg: '+50 營地耐久' };
}

export function makeArrows ()
{
    if (!spendAnyBranches(ARROW_COST)) return { ok: false, msg: '樹枝不夠。' };
    S().arrows += 5;
    changed('ammo');
    return { ok: true, msg: '+5 支箭' };
}

export const canTakeGem = (w) => !!w && !w.gem && (WEAPONS[w.id].kind === 'melee' || !GEMS_MELEE_ONLY);

export function socketGem (w, gid)
{
    const s = S();
    if (!s.gems[gid]) return { ok: false, msg: '沒有這顆寶石。' };
    if (!canTakeGem(w)) return { ok: false, msg: w?.gem ? '這把武器已經鑲了寶石。' : '寶石只能鑲在近戰武器上。' };
    s.gems[gid]--;
    w.gem = gid;
    s.flags.socketed = true;
    changed('weapons');
    return { ok: true, msg: `${GEMS[gid].name}鑲好了：${GEMS[gid].label}！` };
}

export const hasBranches = (n) => branchTotal() >= n;

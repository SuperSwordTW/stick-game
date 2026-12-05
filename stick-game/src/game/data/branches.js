// Branch & tree definitions. Pure data (no Phaser import) so the Node CNN
// training / dataset scripts can share it.
//
// Every tree drops the same kind of item, a stick, which comes in 25 shapes.
// Each shape is one hand-drawn image in public/assets/branches/ (128x128 PNG,
// transparent background, 16 px per board unit, shape centred). The image *is*
// the geometry: scripts/build-branch-masks.mjs turns the images into the masks
// in branchMasks.js, which the crafting board and the CNN rasteriser use.
//
// After replacing or adding a branch image, run `npm run masks`.

export const TREES = {
    pine:   { name: '松樹' },
    willow: { name: '柳樹' },
    dead:   { name: '枯樹' },
    cherry: { name: '櫻花樹' },
    oak:    { name: '橡樹' }
};

// Shape families, in the order of the image file names (樹枝_<zh>_NN.png).
export const FAMILIES = {
    fork:     { zh: '分叉', name: '分叉枝',   color: 0xc98a4b },
    arc:      { zh: '弧形', name: '弧形枝',   color: 0x9dbb63 },
    straight: { zh: '直',   name: '直樹枝', color: 0xd8c08a },
    stubby:   { zh: '短粗', name: '短粗枝',   color: 0x8b5a2b },
    corner:   { zh: '轉角', name: '轉角枝',     color: 0x6fa0c8 }
};

const NAMES = {
    fork:     ['Y 字叉枝', 'U 字叉枝', '側叉枝', '歪叉枝', '三叉枝'],
    arc:      ['尖弧枝', '鉤形枝', '弓形枝', '拱形枝', 'S 形枝'],
    straight: ['直樹枝', '波浪枝', '粗木棍', '細木棍', '節瘤枝'],
    stubby:   ['短木頭', '木棒', '瘤頭棒', '短細枝', '十字瘤'],
    corner:   ['直角枝', '山形枝', '彎鉤枝', '帶節彎枝', '鋸齒枝']
};

// id -> { name, family, file, icon }   (paths relative to public/assets/)
//   file: 128x128 art, used at the crafting bench (and as the branch geometry)
//   icon: 32x32 icon, used for sticks falling from trees / lying on the ground
export const BRANCHES = {};
for (const [family, def] of Object.entries(FAMILIES))
{
    NAMES[family].forEach((name, i) => {
        const n = String(i + 1).padStart(2, '0');
        const fileName = `樹枝_${def.zh}_${n}.png`;
        BRANCHES[`${family}_${i + 1}`] = { name, family, file: `branches/${fileName}`, icon: `branches/small_icon/${fileName}` };
    });
}

export const BRANCH_IDS = Object.keys(BRANCHES);

// Any tree can drop any shape.
export const randomBranchId = (rng = Math.random) => BRANCH_IDS[Math.floor(rng() * BRANCH_IDS.length)];

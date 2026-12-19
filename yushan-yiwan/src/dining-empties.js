// 榜单空态插画：与称号徽章同一套手绘语言（墨绿 / 柿红 / 米纸）。
// 三个场景：热度榜（碗备好了等第一勺）、口碑榜（等评价星级）、载入失败（碗打翻了）。
//
// 坐标约定：viewBox 0 0 160 84，台面线固定在 y=72。
// bowl() 的垂直范围是 -3.1s（碗沿上缘）到 +17.8s（碗足下缘），
// 所以要让碗正好落在台面上，cy = 72 - 17.8 * s。

const INK = '#233e32';
const PAPER = '#fbf6e8';
const RUST = '#a7432a';
const GOLD = '#d9a04e';
const LEAF = '#4a7a5c';
const MIST = '#b9c7b6';

const GROUND = 72;
/** 碗足落地所需的 cy。 */
const seat = (scale) => +(GROUND - 17.8 * scale).toFixed(2);

/** 碗：与徽章共用外形，中心图形统一。 */
function bowl(cx, cy, scale = 1, fill = INK) {
  return `<g transform="translate(${cx} ${cy}) scale(${scale})">
    <path d="M-17 0h34c0 9.6-7.2 15.6-17 15.6S-17 9.6-17 0Z" fill="${fill}"/>
    <path d="M-19.5-1.6h39" stroke="${fill}" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M-7 16.4h14" stroke="${fill}" stroke-width="2.8" stroke-linecap="round"/>
  </g>`;
}

/** 热气：三条上升的曲线，自 (x, y) 向上 8px。 */
function steam(x, y, color = RUST, opacity = 1) {
  return `<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" opacity="${opacity}">
    <path d="M${x} ${y}c-3-3 3-5 0-8"/>
    <path d="M${x + 9} ${y - 1}c-3-3 3-5 0-8"/>
    <path d="M${x + 18} ${y}c-3-3 3-5 0-8"/>
  </g>`;
}

/** 五角星：外接半径 R，内半径默认 0.42R。 */
function star(cx, cy, R, inner = R * 0.42) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = ((-90 + i * 36) * Math.PI) / 180;
    const radius = i % 2 ? inner : R;
    return `${(cx + Math.cos(angle) * radius).toFixed(2)} ${(cy + Math.sin(angle) * radius).toFixed(2)}`;
  }).join('L');
  return `<path d="M${points}Z"/>`;
}

/** 台面：一道浅色地平线，让图形落地。 */
function ground(width = 92) {
  const x = (160 - width) / 2;
  return `<path d="M${x} ${GROUND}h${width}" stroke="${MIST}" stroke-width="2.4" stroke-linecap="round"/>`;
}

const scenes = {
  /**
   * 热度榜：碗已备好、筷子架在碗沿、热气刚起。
   * 读法是「饭做好了，等第一位同学来」——榜单在等数据，不是坏了。
   */
  hot: `
    ${ground(92)}
    ${steam(71, 30, RUST, .7)}
    ${bowl(80, seat(1.5), 1.5, LEAF)}
    <g stroke="${GOLD}" stroke-width="3" stroke-linecap="round">
      <path d="M48 41 112 32"/><path d="M50 47 114 38"/>
    </g>`,

  /**
   * 口碑榜：一只碗 + 五颗空着的星。
   * 读法是「等同学把星填上」——凑够 5 条评价就会亮起来。
   */
  reputation: `
    ${ground(92)}
    <g fill="none" stroke="${GOLD}" stroke-width="1.8" stroke-linejoin="round">
      ${[44, 62, 80, 98, 116].map((x) => star(x, 22, 6.5)).join('')}
    </g>
    ${bowl(80, seat(1.3), 1.3, LEAF)}`,

  /**
   * 载入失败：碗是空的，上方一个柿红感叹号。
   * 试过 180° 倒扣和 150° 斜翻，碗底朝上都读成「帽子」，认不出是碗。
   * 正放 + 感叹号最直白，也和热度榜的绿碗拉开颜色。
   */
  failed: `
    ${ground(92)}
    ${bowl(80, seat(1.4), 1.4, RUST)}
    <circle cx="80" cy="21" r="11" fill="${RUST}"/>
    <g stroke="${PAPER}" stroke-width="2.8" stroke-linecap="round">
      <path d="M80 14.5v7.5"/>
    </g>
    <circle cx="80" cy="26.6" r="1.7" fill="${PAPER}"/>`,
};

/**
 * 返回空态插画的 SVG 字符串。
 * @param {'hot'|'reputation'|'failed'} kind
 * @param {{size?: number}} [options]
 */
export function emptyArt(kind, { size = 132 } = {}) {
  const art = scenes[kind] ?? scenes.hot;
  return `<svg class="directory-empty-art" width="${size}" height="${Math.round(size * 84 / 160)}" viewBox="0 0 160 84" fill="none" aria-hidden="true">${art}</svg>`;
}

export const emptyKinds = Object.keys(scenes);

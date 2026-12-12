// 称号徽章：五枚手绘风矢量徽章，与品牌色（墨绿 / 柿红 / 米纸）一致。
// 中心图形随等级递进：冲饭的碗 → 打饭窗口 → 指南针 → 碰碗 → 校园活地图。

const INK = '#233e32';
const PAPER = '#fbf6e8';
const RUST = '#a7432a';
const GOLD = '#d9a04e';
const LEAF = '#4a7a5c';

/** 徽章外圈：实心底 + 双线环 + 24 道放射短线，五个等级共用骨架。 */
function ring(tone) {
  const rays = Array.from({ length: 24 }, (_, i) => {
    const angle = (i * 15 * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x1 = (48 + cos * 41.5).toFixed(2);
    const y1 = (48 + sin * 41.5).toFixed(2);
    const x2 = (48 + cos * 44.5).toFixed(2);
    const y2 = (48 + sin * 44.5).toFixed(2);
    return `<path d="M${x1} ${y1}L${x2} ${y2}"/>`;
  }).join('');
  return `
    <circle cx="48" cy="48" r="46" fill="${tone.bg}"/>
    <circle cx="48" cy="48" r="46" fill="none" stroke="${tone.edge}" stroke-width="2"/>
    <g stroke="${tone.edge}" stroke-width="1.5" stroke-linecap="round" opacity=".55">${rays}</g>
    <circle cx="48" cy="48" r="38.5" fill="${PAPER}"/>
    <circle cx="48" cy="48" r="38.5" fill="none" stroke="${tone.edge}" stroke-width="1.6"/>`;
}

/** 热气：三条上升的曲线。 */
function steam(x, y, color = RUST) {
  return `<g fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round">
    <path d="M${x} ${y}c-3-3 3-5 0-8"/>
    <path d="M${x + 9} ${y - 1}c-3-3 3-5 0-8"/>
    <path d="M${x + 18} ${y}c-3-3 3-5 0-8"/>
  </g>`;
}

/** 碗：统一外形，五个等级共用。 */
function bowl(cx, cy, scale = 1, fill = INK) {
  return `<g transform="translate(${cx} ${cy}) scale(${scale})">
    <path d="M-17 0h34c0 9.6-7.2 15.6-17 15.6S-17 9.6-17 0Z" fill="${fill}"/>
    <path d="M-19.5-1.6h39" stroke="${fill}" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M-7 16.4h14" stroke="${fill}" stroke-width="2.8" stroke-linecap="round"/>
  </g>`;
}

/** 筷子：一对斜放的细长线。 */
function chopsticks(x, y, rotate = 0, color = GOLD) {
  return `<g transform="translate(${x} ${y}) rotate(${rotate})" stroke="${color}" stroke-width="2.8" stroke-linecap="round">
    <path d="M0 0 26-11"/><path d="M2 5 28-5"/>
  </g>`;
}

const emblems = [
  {
    // 1 东九冲饭选手：一碗冒热气的饭 + 冲刺速度线
    tone: { bg: '#e3e8d6', edge: '#5c7260' },
    art: `
      ${steam(35, 30)}
      ${bowl(52, 42, 1.42, '#4f6351')}
      <g stroke="${RUST}" stroke-width="3" stroke-linecap="round" fill="none">
        <path d="M15 52h14"/><path d="M19 60h12"/><path d="M24 68h9"/>
      </g>`,
  },
  {
    // 2 窗口熟面孔：打饭窗口 + 递出来的碗
    tone: { bg: '#dce7d4', edge: '#4a6e48' },
    art: `
      <rect x="22" y="21" width="52" height="36" rx="5" fill="none" stroke="${INK}" stroke-width="2.8"/>
      <path d="M22 33h52" stroke="${INK}" stroke-width="2.2"/>
      <path d="M29 27h11M46 27h8" stroke="${LEAF}" stroke-width="2.6" stroke-linecap="round"/>
      ${bowl(46, 50, 1.02, LEAF)}
      <path d="M61 40h10v10H61" fill="none" stroke="${RUST}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M71 45h5" stroke="${RUST}" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  {
    // 3 紫菘食堂向导：指南针
    tone: { bg: '#f0e1c0', edge: '#94602f' },
    art: `
      <circle cx="48" cy="48" r="26" fill="none" stroke="${INK}" stroke-width="2.8"/>
      <path d="M48 25v5M48 66v5M25 48h5M66 48h5" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M48 31 55 48 48 65 41 48Z" fill="${RUST}"/>
      <path d="M48 31 55 48H41Z" fill="${GOLD}"/>
      <circle cx="48" cy="48" r="3.2" fill="${PAPER}"/>`,
  },
  {
    // 4 光谷饭局发起人：两只碗相碰 + 碰出的火花
    tone: { bg: '#f3dccd', edge: '#a44833' },
    art: `
      <g transform="translate(26 50) rotate(-14)">${bowl(0, 0, 1.02, RUST)}</g>
      <g transform="translate(70 50) rotate(14)">${bowl(0, 0, 1.02, RUST)}</g>
      <g stroke="${GOLD}" stroke-width="3.2" stroke-linecap="round">
        <path d="M48 30v-9"/><path d="M38 33l-4-8"/><path d="M58 33l4-8"/>
      </g>`,
  },
  {
    // 5 华科干饭活地图：折起的地图 + 定位针
    tone: { bg: '#ecd8d2', edge: '#713e42' },
    art: `
      <path d="M20 34l17-6 18 6 21-6v34l-21 6-18-6-17 6Z" fill="#eef2e4" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M37 28v34M55 34v34" stroke="${INK}" stroke-width="1.8" opacity=".5"/>
      <path d="M26 56c8-1 12-6 16-11s9-7 16-5" fill="none" stroke="${RUST}" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="1.5 5"/>
      <path d="M58 17a8 8 0 0 0-8 8c0 5.8 8 12.5 8 12.5s8-6.7 8-12.5a8 8 0 0 0-8-8Z" fill="${RUST}" stroke="${PAPER}" stroke-width="1.6"/>
      <circle cx="58" cy="25" r="2.9" fill="${PAPER}"/>`,
  },
];

/**
 * 返回某个等级徽章的 SVG 字符串。
 * @param {number} index 0–4，对应 levels 的下标
 * @param {{size?: number, locked?: boolean}} [options]
 */
export function emblemSvg(index, { size = 88, locked = false } = {}) {
  const item = emblems[index] ?? emblems[0];
  const style = locked ? ' style="opacity:.32;filter:grayscale(1)"' : '';
  return `<svg class="level-emblem-art" width="${size}" height="${size}" viewBox="0 0 96 96" fill="none" aria-hidden="true"${style}>${ring(item.tone)}${item.art}</svg>`;
}

/** 徽章主色，供外层文字和边框取用。 */
export function emblemInk(index) {
  return (emblems[index] ?? emblems[0]).tone.edge;
}

export const emblemCount = emblems.length;

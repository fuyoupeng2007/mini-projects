// 榜单前三名奖牌：与称号徽章、空态插画同一套手绘语言（墨绿 / 柿红 / 金 / 米纸 / 叶绿）。
//
// 牌面只画金属圈和飘带，数字是 .directory-rank-number 里的真实文本 ——
// 这样字号跟随站点字体、数字能被选中、读屏仍按列表顺序报「第 N 名」。
//
// 坐标约定：viewBox 0 0 48 64。牌面圆心 (24, 24)，外缘 r=21；飘带从牌面背后垂到 y=61。
// 数字用 CSS 定位在 top: 37.5%（= 24 / 64），不要在 SVG 里写 <text>。

const PAPER = '#fbf6e8';

const tones = {
  1: { face: '#d9a04e', edge: '#8a5a22', ribbon: '#a7432a', ribbonEdge: '#742c19' },
  2: { face: '#b8c4bb', edge: '#536a5c', ribbon: '#233e32', ribbonEdge: '#14261e' },
  3: { face: '#c07a4f', edge: '#7a4526', ribbon: '#4a7a5c', ribbonEdge: '#2f4f3b' },
};

/** 飘带：两条燕尾从牌面背后垂下。顶端两点都在圆内，被牌面盖住。 */
function ribbon(tone) {
  return `<g fill="${tone.ribbon}" stroke="${tone.ribbonEdge}" stroke-width="1.2" stroke-linejoin="round">
    <path d="M13 36 8 61l6-4 5 4 4-23Z"/>
    <path d="M35 36 40 61l-6-4-5 4-4-23Z"/>
  </g>`;
}

/** 牌面：深色外缘 + 金属圈 + 16 道放射短线 + 米纸内芯（与徽章 ring() 同构）。 */
function face(tone) {
  const rays = Array.from({ length: 16 }, (_, i) => {
    const angle = (i * 22.5 * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return `<path d="M${(24 + cos * 15.4).toFixed(2)} ${(24 + sin * 15.4).toFixed(2)}L${(24 + cos * 17.8).toFixed(2)} ${(24 + sin * 17.8).toFixed(2)}"/>`;
  }).join('');
  return `<circle cx="24" cy="24" r="21" fill="${tone.edge}"/>
    <circle cx="24" cy="24" r="19" fill="${tone.face}"/>
    <g stroke="${tone.edge}" stroke-width="1.2" stroke-linecap="round" opacity=".55">${rays}</g>
    <circle cx="24" cy="24" r="13.5" fill="${PAPER}"/>
    <circle cx="24" cy="24" r="13.5" fill="none" stroke="${tone.edge}" stroke-width="1.2"/>`;
}

/** 前三名返回奖牌 SVG，第四名起返回空串（保持纯数字）。 */
export function rankMedal(rank) {
  const tone = tones[rank];
  if (!tone) return '';
  return `<svg class="directory-rank-medal" viewBox="0 0 48 64" fill="none" aria-hidden="true" focusable="false">${ribbon(tone)}${face(tone)}</svg>`;
}

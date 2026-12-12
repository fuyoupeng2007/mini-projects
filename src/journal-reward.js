// 积分奖励反馈：进度条填充 + 积分滚动 + 徽章翻转闪光 + 「+N」飘字。
// 饭卡页和菜品详情弹窗都要用，所以抽成模块。
// 所有动效都尊重 prefers-reduced-motion：命中时直接落终态，不做动画。
//
// 进度条用 <progress>，无法对填充部分做 transform（会连整个元素一起缩放），
// 所以直接插值 value 属性。

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 记下当前称号卡的状态，供刷新后做「从旧值涨到新值」。 */
export function rewardSnapshot(root = document) {
  const card = root.querySelector('.journal-level');
  if (!card) return null;
  const bar = card.querySelector('progress');
  const points = card.querySelector('.journal-points strong');
  const max = Number(bar?.max) || 1;
  return {
    bar,
    points,
    pointsValue: points ? Number(points.textContent) : NaN,
    ratio: bar ? Number(bar.value) / max : NaN,
  };
}

/** rAF 插值：每帧回调 t（0→1，已 ease 过）。 */
function tween(duration, easing, onFrame) {
  return new Promise((resolve) => {
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / duration);
      onFrame(easing(t));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

/** 进度条从 fromRatio 涨到 toRatio（0–1）。 */
export function fillBar(bar, fromRatio, toRatio, duration = 620) {
  if (!bar || !Number.isFinite(fromRatio) || !Number.isFinite(toRatio)) return Promise.resolve();
  const max = Number(bar.max) || 1;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  return tween(duration, easeOutCubic, (t) => {
    bar.value = max * clamp(fromRatio + (toRatio - fromRatio) * t);
  });
}

/**
 * 数字从 from 滚到 to。
 * 只改第一个文本节点的 nodeValue，不碰 textContent——
 * 飘字是插在同一个 <strong> 里的子元素，textContent 会把它一起清掉。
 */
export function rollNumber(node, from, to, duration = 620) {
  if (!node || !Number.isFinite(from) || !Number.isFinite(to)) return Promise.resolve();
  if (!node.firstChild || node.firstChild.nodeType !== Node.TEXT_NODE) {
    node.insertBefore(document.createTextNode(''), node.firstChild);
  }
  const text = node.firstChild;
  return tween(duration, easeOutCubic, (t) => {
    text.nodeValue = String(Math.round(from + (to - from) * t));
  });
}

/** 「+N」飘字：从锚点右侧向上飘 26px 并淡出，结束即移除。 */
export function floatGain(anchor, amount) {
  if (!anchor || !(amount > 0)) return;
  const chip = document.createElement('span');
  chip.className = 'reward-float';
  chip.textContent = `+${amount}`;
  chip.setAttribute('aria-hidden', 'true');
  anchor.append(chip);
  chip.addEventListener('animationend', () => chip.remove(), { once: true });
  // 兜底：动效被禁用时 animationend 不触发
  setTimeout(() => chip.remove(), 1400);
}

/**
 * 徽章翻转闪光：升级时用，绕 Y 轴转一圈并放大。
 * 旧代码只有 440ms 摆动，升级这种低频高价值时刻值得更重的一下。
 */
export function flipEmblem(emblem) {
  if (!emblem) return;
  emblem.animate(
    [
      { transform: 'rotate(-8deg) scale(1)', filter: 'brightness(1)' },
      { transform: 'rotate(0deg) scale(1.16)', filter: 'brightness(1.4)', offset: 0.3 },
      { transform: 'rotate(180deg) scale(1.16)', filter: 'brightness(1.4)', offset: 0.55 },
      { transform: 'rotate(352deg) scale(1)', filter: 'brightness(1)' },
    ],
    { duration: 900, easing: 'cubic-bezier(.34, 1.4, .64, 1)' },
  );
}

/** 未升级时的轻量回弹，让「得分了」有一下触感。 */
export function nudgeEmblem(emblem) {
  emblem?.animate(
    [{ transform: 'rotate(-8deg) scale(1)' }, { transform: 'rotate(-1deg) scale(1.08)' }, { transform: 'rotate(-8deg) scale(1)' }],
    { duration: 460, easing: 'cubic-bezier(.34, 1.56, .64, 1)' },
  );
}

/**
 * 刷新后的新称号卡上播放反馈。
 * @param {{before?: object, earned?: number, leveledUp?: boolean, root?: ParentNode}} options
 */
export function playReward({ before, earned = 0, leveledUp = false, root = document } = {}) {
  const card = root.querySelector('.journal-level');
  if (!card || reduced()) return;
  const bar = card.querySelector('progress');
  const points = card.querySelector('.journal-points strong');
  const emblem = card.querySelector('.level-emblem');
  const max = Number(bar?.max) || 1;
  // 先读终值，再播动画——rollNumber 会改文本，读晚了拿到的是中间值
  const toRatio = bar ? Number(bar.value) / max : NaN;
  const toPoints = points ? Number(points.textContent) : NaN;

  // 升级后进度条换了量程，从 0 涨起；否则从旧比例涨到新比例
  const fromRatio = leveledUp ? 0 : before?.ratio ?? toRatio;
  const fromPoints = before?.pointsValue ?? toPoints;

  // 飘字挂在积分数字上而不是整行——.journal-points 是块级整行宽，挂行尾会离数字很远
  if (earned > 0) floatGain(points ?? card, earned);
  if (bar && Number.isFinite(fromRatio) && Number.isFinite(toRatio)) void fillBar(bar, fromRatio, toRatio, leveledUp ? 900 : 620);
  if (points && Number.isFinite(fromPoints) && Number.isFinite(toPoints) && fromPoints !== toPoints) {
    void rollNumber(points, fromPoints, toPoints, leveledUp ? 900 : 620);
  }
  if (leveledUp) flipEmblem(emblem);
  else nudgeEmblem(emblem);
}

/** 升级时先把旧进度条补满，再交给 playReward 从 0 涨新比例。 */
export function completeBar(snapshot, duration = 420) {
  if (!snapshot?.bar || reduced()) return Promise.resolve();
  return fillBar(snapshot.bar, snapshot.ratio, 1, duration);
}

export const rewardMotion = { reduced, rewardSnapshot, fillBar, rollNumber, floatGain, flipEmblem, nudgeEmblem, playReward, completeBar };

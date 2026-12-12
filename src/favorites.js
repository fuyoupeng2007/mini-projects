import { recordDishActivity } from './dish-activity.js';

const legacyKey = 'hust-food-directory-bookmarks';
const itemPrefix = legacyKey + ':';
const changeEvent = 'food-favorites-change';

export function readFavorites() {
  const favorites = new Set();
  try {
    const raw = localStorage.getItem(legacyKey);
    let legacy;
    try {
      legacy = JSON.parse(raw);
    } catch {
      legacy = [];
    }
    if (Array.isArray(legacy)) {
      for (const id of legacy) {
        if (typeof id === 'string') favorites.add(id);
      }
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(itemPrefix)) continue;
      const id = key.slice(itemPrefix.length);
      if (localStorage.getItem(key) === '1') favorites.add(id);
      else favorites.delete(id);
    }
  } catch {
    // Storage may be disabled by the browser.
  }
  return favorites;
}

export function toggleFavorite(id, notify) {
  const saved = !readFavorites().has(id);
  try {
    // Separate keys let tabs update different favorites without overwriting each other.
    localStorage.setItem(itemPrefix + id, saved ? '1' : '0');
  } catch {
    notify('浏览器暂时无法保存收藏，请重试。');
    return;
  }
  if (id.startsWith('dish:')) recordDishActivity(id.slice(5), 'save', saved);
  window.dispatchEvent(new Event(changeEvent));
  notify(saved ? '已加入我的收藏' : '已取消收藏');
}

export function watchFavorites(update) {
  window.addEventListener(changeEvent, update);
  window.addEventListener('storage', ({ key, storageArea }) => {
    if (storageArea === localStorage && (key === null || key === legacyKey || key.startsWith(itemPrefix))) update();
  });
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) update();
  });
}

export function pulseFavorite(button) {
  if (!button || button.getAttribute('aria-pressed') !== 'true') return;
  button.classList.add('food-saved');
  button.addEventListener('animationend', () => button.classList.remove('food-saved'), { once: true });
}

export function updateFavoriteButtons(root, favorites) {
  for (const button of root.querySelectorAll('[data-favorite-key]')) {
    const saved = favorites.has(button.dataset.favoriteKey);
    const wasSaved = button.getAttribute('aria-pressed');
    button.setAttribute('aria-pressed', String(saved));
    button.textContent = saved ? '已收藏' : button.dataset.favoriteLabel;
    if (!saved) button.classList.remove('food-saved');
    if (saved && wasSaved === 'false') pulseFavorite(button);
  }
}

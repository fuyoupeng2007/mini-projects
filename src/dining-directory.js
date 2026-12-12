import { diningAreas, diningPlaces } from './dining-places.js';
import {
  dishLocation, fitsMealBudget, isMealDish, loadCampusMenus, mealBudgetOptions, mealPriceNote, menuPrice, dishPicture,
} from './menu-data.js';
import { pulseFavorite, readFavorites, toggleFavorite, watchFavorites } from './favorites.js';
import { emptyArt } from './dining-empties.js';
import { rankMedal } from './dining-medals.js';

const pageSize = 18;
const zoneOrder = ['东', '中', '西'];
const newcomerPicks = [
  'menu-real-45e29685edfe17f0aaae',
  'menu-real-6a1c4e3aeda4079c188d',
  'menu-real-1e55dd77cd54ef64410d',
  'menu-real-ebd55d48b238d1be6f33',
  'menu-real-efa7620b9fa8bc8b4c02',
  'menu-real-c6c13f203c5ef7317ea2',
  'menu-real-4c839159f4ba692e3b85',
  'menu-8',
];
const rankingTabs = [['hot', '热度榜'], ['reputation', '口碑榜'], ['guide', '新生指南']];
const normalize = (text) => String(text ?? '').normalize('NFKC').toLowerCase().trim();
const words = (text) => normalize(text).split(/\s+/).filter(Boolean);
const matches = (query, ...fields) => {
  const text = normalize(fields.join(' '));
  return query.every((word) => text.includes(word));
};

export function createDiningDirectory({ icon, escape, toast, onUpdate }) {
  let halls = [];
  let dishes = [];
  let sourceCounts = new Map();
  let loadState = 'pending';
  let loadPromise = null;
  let scope = 'campus';
  let query = '';
  let hallFilter = '';
  let category = '';
  let budget = '';
  let rankingTab = 'hot';
  let leaderboard = null;
  let rankingState = 'pending';
  let page = 1;
  let showMenus = false;
  let favorites = readFavorites();
  const hallsById = new Map();
  watchFavorites(() => {
    favorites = readFavorites();
    onUpdate();
  });

  function load() {
    if (loadState === 'pending' && loadPromise) return loadPromise;
    loadState = 'pending';
    onUpdate();
    loadPromise = (async () => {
      try {
        const { catalog, byHall } = await loadCampusMenus();
        halls = catalog.halls;
        dishes = [...byHall.values()].flat();
        sourceCounts = new Map([...byHall].map(([id, rows]) => [id, rows.length]));
        hallsById.clear();
        for (const hall of halls) hallsById.set(hall.id, hall);
        loadState = 'ready';
      } catch {
        loadState = 'failed';
      }
      onUpdate();
      return loadState === 'ready';
    })();
    return loadPromise;
  }

  async function refreshRanking() {
    if (scope !== 'ranking') return;
    rankingState = 'pending';
    try {
      const response = await fetch('/api/campus/rankings');
      if (!response.ok) throw new Error('Rankings unavailable');
      leaderboard = await response.json();
      rankingState = 'ready';
    } catch {
      rankingState = 'failed';
    }
    if (scope === 'ranking') onUpdate();
  }

  function getMenuData() {
    return { state: loadState, halls, dishes, hallsById };
  }

  function whenReady() {
    return loadPromise || Promise.resolve(loadState === 'ready');
  }

  function setScope(value) {
    scope = value;
    page = 1;
    hallFilter = '';
    category = '';
    budget = '';
    showMenus = false;
    void refreshRanking();
  }

  function controls() {
    const searchHint = scope === 'nearby' ? '搜餐馆、菜系或商圈' : '搜菜名、食堂、窗口或店铺';
    return `<div class="dining-controls">
      <div class="dining-modes" aria-label="发现美食分区">
        <button type="button" data-action="dining-scope" data-value="campus" aria-pressed="${scope === 'campus'}">${icon('utensils', 16)} 校内餐饮</button>
        <button type="button" data-action="dining-scope" data-value="nearby" aria-pressed="${scope === 'nearby'}">${icon('mapPin', 16)} 周边餐馆</button>
        <button type="button" data-action="dining-scope" data-value="ranking" aria-pressed="${scope === 'ranking'}">${icon('star', 16)} 美食榜单</button>
      </div>
      ${scope === 'ranking' ? '' : `<label class="search-line dining-search">${icon('search', 19)}<input id="food-search" type="search" aria-label="${searchHint}" placeholder="${searchHint}" autocomplete="off" value="${escape(query)}"></label>`}
    </div>`;
  }

  function bookmark(type, id, name) {
    const key = `${type}:${id}`;
    const saved = favorites.has(key);
    return `<button type="button" class="dining-bookmark" data-action="dining-save" data-id="${escape(key)}" aria-label="${saved ? '取消收藏' : '收藏'}${escape(name)}" aria-pressed="${saved}">${icon('bookmark', 17)}</button>`;
  }

  function hallLink(hall) {
    return `/#canteen/${encodeURIComponent(hall.id)}`;
  }

  function dishLink(entry) {
    return `/#canteen/${encodeURIComponent(entry.hallId)}/dish/${encodeURIComponent(entry.id)}`;
  }

  function outside(url, label) {
    return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
  }

  function hallCard(hall) {
    const count = sourceCounts.get(hall.id);
    return `<li class="directory-hall"><a href="${hallLink(hall)}"><strong>${escape(hall.name)}食堂</strong><span>${count ? `${count} 条菜品记录` : '查看位置'}</span></a>${bookmark('hall', hall.id, hall.name + '食堂')}</li>`;
  }

  function dishCard(entry, reason = '') {
    const hall = hallsById.get(entry.hallId);
    const picture = dishPicture(entry);
    const location = dishLocation(entry, hall?.name);
    const price = menuPrice(entry);
    const priceNote = mealPriceNote(entry);
    return `<article class="directory-dish">
      ${picture ? `<a href="${dishLink(entry)}" class="directory-dish-photo" aria-label="查看${escape(entry.name)}"><img src="${escape(picture.src)}" alt="" width="136" height="108" loading="lazy" decoding="async"><span class="picture-credit">${picture.label}</span></a>` : ''}
      <div class="directory-dish-body">
        <h3><a href="${dishLink(entry)}">${escape(entry.name)}</a></h3>
        <p>${escape(location)}</p>
        ${reason ? `<p class="directory-rank-reason">${escape(reason)}</p>` : ''}
        <span class="directory-price${price === '价格待核' ? ' is-unknown' : ''}">${escape(price)}</span>
        ${priceNote ? `<small class="directory-price-note">${escape(priceNote)}</small>` : ''}
      </div>
      ${bookmark('dish', entry.id, entry.name)}
    </article>`;
  }

  function placeRow(place) {
    const keyword = ['武汉', place.name, place.location.replace(' · ', ' ')].join(' ');
    return `<li class="directory-place">
      <div><h3>${escape(place.name)}</h3><p>${escape(place.kind)} · ${escape(place.location)}</p><div class="place-links">
        ${outside(`https://uri.amap.com/search?keyword=${encodeURIComponent(keyword)}&city=${encodeURIComponent('武汉')}`, '地图搜店')}
        ${outside(place.source, place.sourceLabel || '来源')}
      </div></div>${bookmark('place', place.id, place.name)}
    </li>`;
  }

  function areaPhoto(area) {
    const original = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(area.photo)}`;
    const version = area.license || '3.0';
    return `<figure class="directory-area-photo"><a href="/assets/dining/${area.image}" target="_blank" rel="noopener" aria-label="放大${escape(area.caption)}"><img src="/assets/dining/${area.image}" alt="${escape(area.caption)}" width="1080" height="810" loading="lazy" decoding="async"></a>
      <figcaption>${escape(area.caption)} · ${outside(original, area.credit)} · ${outside(`https://creativecommons.org/licenses/by-sa/${version}/`, `CC BY-SA ${version}`)}（缩放）</figcaption></figure>`;
  }

  function areaCard(area, places) {
    return `<section class="directory-area${area.image ? ' directory-area-with-photo' : ''}" aria-labelledby="dining-${area.id}">
      ${area.image ? areaPhoto(area) : ''}<header class="directory-area-head"><h3 id="dining-${area.id}" tabindex="-1">${escape(area.title)}</h3><p>${escape(area.location)}</p>${outside(area.source, area.sourceLabel)}</header>
      <ul class="directory-places">${places.map(placeRow).join('')}</ul>
    </section>`;
  }

  function hallSection() {
    return `<section class="directory-canteen" aria-labelledby="directory-canteen-title">
      <header class="directory-section-head"><div><h2 id="directory-canteen-title">食堂窗口</h2>${loadState === 'ready' ? `<p>${halls.length} 个食堂 · ${dishes.length.toLocaleString('zh-CN')} 条菜品记录</p>` : ''}</div>
      ${loadState === 'ready' ? '<button class="button button-outline" type="button" data-action="dining-menus">浏览全部菜品</button>' : ''}</header>
      ${loadState === 'pending' ? '<p role="status">正在载入食堂菜单…</p>' : ''}
      ${loadState === 'failed' ? '<p role="status">暂时无法载入食堂菜单。 <button class="button button-outline" type="button" data-action="dining-retry">重新载入</button></p>' : ''}
      <div class="directory-zones">${zoneOrder.map((zone) => {
        const matches = halls.filter((hall) => hall.zone === zone);
        return matches.length ? `<div><h3>${zone}区</h3><ul>${matches.map(hallCard).join('')}</ul></div>` : '';
      }).join('')}</div>
    </section>`;
  }

  function menuResults(queryWords) {
    const candidates = dishes.filter((entry) => (!hallFilter || entry.hallId === hallFilter) && dishMatches(entry, queryWords));
    const categories = [...new Set(candidates.map((entry) => entry.category).filter(Boolean))];
    if (!categories.includes(category)) category = '';
    const rows = candidates.filter((entry) => (!category || entry.category === category)
      && (!budget || (isMealDish(entry) && fitsMealBudget(entry, Number(budget)))));
    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(totalPages, page);
    const hallOptions = halls.filter(({ id }) => sourceCounts.get(id));
    const options = (values, selected) => values.map(([id, label]) => `<option value="${escape(id)}"${id === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
    return `<section class="directory-results" aria-labelledby="directory-results-title">
      <header class="directory-section-head"><div><h2 id="directory-results-title" tabindex="-1">${queryWords.length ? '菜品搜索结果' : '菜品菜单'}</h2><p aria-live="polite">${rows.length.toLocaleString('zh-CN')} 条菜品${loadState === 'pending' ? ' · 正在载入完整菜单' : ''}</p></div>
      <div class="directory-menu-filters">
        <select data-dining-filter="hall" aria-label="按食堂筛选"><option value="">全部食堂</option>${options(hallOptions.map((hall) => [hall.id, hall.name + '食堂']), hallFilter)}</select>
        <select data-dining-filter="category" aria-label="按菜品类别筛选"><option value="">全部类别</option>${options(categories.map((title) => [title, title]), category)}</select>
        <select data-dining-filter="budget" aria-label="按预算筛选">${mealBudgetOptions(budget)}</select>
        <button type="button" class="button button-outline" data-action="dining-overview">返回校内餐饮</button>
      </div></header>
      ${budget ? '<p class="directory-budget-note">按可估算总价的正餐筛选，实际价格以窗口为准。</p>' : ''}
      ${rows.length ? `<div class="directory-dish-grid">${rows.slice((page - 1) * pageSize, page * pageSize).map((entry) => dishCard(entry)).join('')}</div>` : '<p class="directory-empty">没有匹配的菜品，试试调整搜索或筛选条件。</p>'}
      ${totalPages > 1 ? `<div class="directory-pages" aria-label="菜品分页">
        <button class="button button-outline" type="button" data-action="dining-page" data-value="${page - 1}" ${page === 1 ? 'disabled' : ''}>上一页</button>
        <span>第 ${page} / ${totalPages} 页</span><button class="button button-outline" type="button" data-action="dining-page" data-value="${page + 1}" ${page === totalPages ? 'disabled' : ''}>下一页</button>
      </div>` : ''}
    </section>`;
  }

  function dishMatches(entry, queryWords) {
    return matches(queryWords, entry.name, entry.category, entry.window, entry.floor, hallsById.get(entry.hallId)?.name + '食堂');
  }

  function ranking() {
    const entries = new Map(dishes.map((entry) => [entry.id, entry]));
    const guide = rankingTab === 'guide';
    const hot = rankingTab === 'hot';
    const rows = guide ? newcomerPicks.map((id) => ({ id })) : leaderboard?.[rankingTab] || [];
    const picks = rows.filter(({ id }) => entries.has(id));
    const description = guide ? '第一次来华科吃什么？按食堂和窗口找这几道菜。'
      : hot ? '近 7 天独立浏览与新增收藏。至少 3 个不同浏览器参与，收藏计 3 分。'
      : '近 90 天至少 5 位同学评价，按考虑人数后的再点意愿排序。';
    const failed = loadState === 'failed' || (!guide && rankingState === 'failed');
    const busy = loadState === 'pending' || (!guide && rankingState === 'pending' && !leaderboard);
    const renderRank = (row, index) => {
      const metric = guide ? '' : hot
        ? `${row.views} 次独立浏览 · ${row.saves} 次新增收藏`
        : `${row.yes} / ${row.total} 人还会再点（${Math.round(row.yes * 100 / row.total)}%）`;
      const rank = index + 1;
      // 前三名挂奖牌，其余保持纯数字；数字始终是真实文本，奖牌只是底图。
      return `<li>${guide ? '' : `<span class="directory-rank-number${rank <= 3 ? ` is-medal is-medal-${rank}` : ''}" aria-label="第 ${rank} 名">${rankMedal(rank)}<b>${rank}</b></span>`}${dishCard(entries.get(row.id), metric)}</li>`;
    };
    const empty = hot ? '本周数据积累中' : '还没有菜品凑齐 5 位同学的评价';
    // 空态分三种：载入失败（可重试）、等数据（去别处逛）、指南也没记录（真没有）。
    // 每种给出「为什么空」和「下一步能做什么」，避免看起来像页面坏了。
    const emptyState = failed
      ? { art: 'failed', title: '榜单这次没端上来', text: '网络或服务暂时没有响应，榜单数据没取到。', action: 'dining-retry', label: '重新载入', primary: false }
      : guide
        ? { art: 'hot', title: '还没有收录新生指南', text: '指南里的菜品暂时不在菜单里，可以先去校内餐饮逛逛。', action: 'dining-scope', value: 'campus', label: '看看校内餐饮', primary: true }
        : hot
          ? { art: 'hot', title: empty, text: '热度榜要凑够 3 个不同浏览器看过或收藏过一道菜才会出现。逛几道菜、收藏几个窗口，下周就有了。', action: 'dining-scope', value: 'campus', label: '去逛校内餐饮', primary: true }
          : { art: 'reputation', title: empty, text: '口碑榜要一道菜攒够 5 位同学的「还会再点」评价才会上榜。在菜品页点「我吃过」写一条，凑够人数就会亮起来。', action: 'dining-scope', value: 'campus', label: '去找一道菜评价', primary: true };
    const emptyMarkup = `<div class="directory-empty directory-empty-state" role="status">
        ${emptyArt(emptyState.art)}
        <h3>${escape(emptyState.title)}</h3>
        <p>${escape(emptyState.text)}</p>
        <button type="button" class="button ${emptyState.primary ? 'button-ink' : 'button-outline'}" data-action="${emptyState.action}"${emptyState.value ? ` data-value="${emptyState.value}"` : ''}>${escape(emptyState.label)}</button>
      </div>`;
    return `<section class="directory-ranking" aria-labelledby="directory-ranking-title">
      <div class="directory-rank-tabs dining-modes" aria-label="榜单分类">
        ${rankingTabs.map(([value, label]) => `<button type="button" data-action="ranking-tab" data-value="${value}" aria-pressed="${rankingTab === value}">${label}</button>`).join('')}
      </div>
      <header class="directory-section-head"><div><h2 id="directory-ranking-title">${guide ? '第一次来华科吃什么' : rankingTabs.find(([value]) => value === rankingTab)[1]}</h2><p>${description}</p></div></header>
      ${busy ? '<p class="directory-empty" role="status">正在载入…</p>'
        : picks.length ? `<ol class="directory-dish-grid directory-rank-list${guide ? '' : ' is-ranked'}">${picks.map(renderRank).join('')}</ol>`
        : emptyMarkup}
    </section>`;
  }

  function results() {
    if (scope === 'ranking') return ranking();
    const queryWords = words(query);
    const nearby = scope === 'nearby';
    const areaCards = diningAreas.filter((area) => (area.id === 'nearby') === nearby).map((area) => {
      const places = diningPlaces.filter((place) => place.area === area.id && matches(queryWords, place.name, place.kind, place.location, area.title, area.location, place.keywords));
      return places.length ? areaCard(area, places) : '';
    }).filter(Boolean);
    const hallMatches = queryWords.length && !nearby ? halls.filter((hall) => matches(queryWords, hall.name + '食堂', hall.address, hall.zone + '区')) : [];
    const overview = !nearby && !queryWords.length && !showMenus;
    const showResults = !nearby && !overview && (showMenus || dishes.some((dish) => dishMatches(dish, queryWords)) || !areaCards.length && !hallMatches.length);
    return `${overview ? `<nav class="dining-jump" aria-label="校内餐饮分区"><span>快速查看</span>${diningAreas.filter(({ id }) => id !== 'nearby').map(({ id, title }) => `<a href="#dining-${id}" data-action="dining-jump" data-value="${id}">${escape(title)}</a>`).join('')}</nav>${hallSection()}` : ''}
      ${hallMatches.length ? `<section class="directory-results directory-hall-results"><h2>匹配食堂</h2><ul class="directory-saved-halls">${hallMatches.map(hallCard).join('')}</ul></section>` : ''}
      ${showResults ? menuResults(queryWords) : ''}
      ${areaCards.length ? `<div class="directory-areas${nearby ? ' directory-nearby' : ''}">${areaCards.join('')}</div>` : (nearby ? '<p class="directory-empty" role="status">没有匹配的餐馆。可以试试「光谷」「热干面」或具体店名。</p>' : '')}`;
  }

  function savedResults() {
    if (!favorites.size) return '';
    const savedPlaces = diningPlaces.filter(({ id }) => favorites.has(`place:${id}`));
    const savedHalls = halls.filter(({ id }) => favorites.has(`hall:${id}`));
    const savedDishes = dishes.filter(({ id }) => favorites.has(`dish:${id}`));
    if (!savedPlaces.length && !savedHalls.length && !savedDishes.length && loadState !== 'pending') return '';
    // 三类分开列：混在一个「餐馆与菜单」列表里会让人以为只能收藏餐厅。
    const group = (title, hint, body) => `<section class="directory-saved-group">
      <header><h3>${title}</h3><p>${hint}</p></header>${body}
    </section>`;
    const total = savedPlaces.length + savedHalls.length + savedDishes.length;
    return `<div class="directory-saved">
      <p class="directory-saved-total" role="status">共收藏 ${total} 项 · 食堂 ${savedHalls.length} · 菜品 ${savedDishes.length} · 餐馆 ${savedPlaces.length}</p>
      ${savedHalls.length ? group('收藏的食堂', '点开看窗口和全部菜品', `<ul class="directory-saved-halls">${savedHalls.map(hallCard).join('')}</ul>`) : ''}
      ${savedDishes.length ? group('收藏的菜品', '点开看价格、位置和同学评价', `<div class="directory-dish-grid">${savedDishes.map((entry) => dishCard(entry)).join('')}</div>`) : ''}
      ${savedPlaces.length ? group('收藏的餐馆', '校外餐饮点，可跳转地图搜店', `<ul class="directory-places">${savedPlaces.map(placeRow).join('')}</ul>`) : ''}
    </div>`;
  }

  function setQuery(value) {
    query = value;
    page = 1;
    onUpdate();
  }

  function filter(control) {
    showMenus = true;
    if (control.dataset.diningFilter === 'hall') {
      hallFilter = control.value;
      category = '';
    } else if (control.dataset.diningFilter === 'budget') budget = control.value;
    else category = control.value;
    page = 1;
    onUpdate();
    document.querySelector(`[data-dining-filter="${control.dataset.diningFilter}"]`)?.focus({ preventScroll: true });
  }

  function handleAction({ action, id, value }) {
    if (action === 'dining-jump') {
      const heading = document.getElementById(`dining-${value}`);
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
      return true;
    } else if (action === 'ranking-tab') {
      rankingTab = value;
      onUpdate();
      document.querySelector(`[data-action="ranking-tab"][data-value="${value}"]`)?.focus();
      return true;
    } else if (action === 'dining-menus') showMenus = true;
    else if (action === 'dining-overview') {
      showMenus = false;
      hallFilter = category = budget = '';
      setQuery('');
      document.getElementById('food-search').value = '';
      document.querySelector('[data-action="dining-menus"]')?.focus();
      return true;
    } else if (action === 'dining-page') page = Number(value);
    else if (action === 'dining-save') {
      toggleFavorite(id, toast);
      const saved = [...document.querySelectorAll('.dining-bookmark')].find((button) => button.dataset.id === id);
      pulseFavorite(saved);
      (saved || document.getElementById('saved-title'))?.focus({ preventScroll: true });
      return true;
    } else if (action === 'dining-retry') {
      if (loadState !== 'ready') void load();
      void refreshRanking();
      return true;
    } else return false;
    onUpdate();
    if (action === 'dining-page' || action === 'dining-menus') {
      const heading = document.getElementById('directory-results-title');
      heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    }
    return true;
  }

  return { controls, filter, getMenuData, handleAction, load, refreshRanking, results, savedResults, setQuery, setScope, whenReady, get query() { return query; }, get scope() { return scope; } };
}

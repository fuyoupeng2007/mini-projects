import { mountSiteHeader } from './site-header.js';
import {
  dishLocation, fitsMealBudget, isMealDish, loadCampusMenus, mealBudgetOptions, mealPriceNote, menuPrice as readPrice, dishPicture, usesReferencePrice,
} from './menu-data.js';
import { campusDate, mealSlotOptions, pointsFor } from './journal-rules.js';
import { journalRequest, rewardText } from './journal-client.js';
import { recordDishActivity } from './dish-activity.js';
import { readFavorites, toggleFavorite, updateFavoriteButtons, watchFavorites } from './favorites.js';

const byId = (id) => document.getElementById(id);
const overview = byId('overview');
const detail = byId('detail');
const dialog = byId('campus-dialog');
const dialogContent = byId('dialog-content');
const nearbyForm = document.querySelector('.near-me-controls');
nearbyForm.elements.budget.innerHTML = mealBudgetOptions();
const hallSearch = byId('hall-search');
const site = mountSiteHeader('map', notice);
watchFavorites(() => updateFavoriteButtons(document, readFavorites()));

const meals = ['全部', '早餐', '午餐', '晚餐', '夜宵'];
const menuPageSize = 24;
const state = {
  data: null,
  menuRows: new Map(),
  verifiedHalls: new Set(),
  hall: null,
  zone: '',
  map: null,
  routeTarget: null,
  routeOrigin: null,
  menu: newMenu(),
  posts: [],
  postsFailed: false,
};
let noticeTimer;
let mapStarted = false;
let photoPreviewUrl = '';
let activeDish = null;

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function sourceLink(url, text, className = 'subtle-link') {
  if (typeof url !== 'string' || !url.startsWith('https://')) return '';
  return `<a class="${className}" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)} ↗</a>`;
}

function photoUrl(url) {
  return typeof url === 'string' && /^\/(?:assets\/(?:campus-food|verified-menu-food)\/|api\/campus\/)[^\s]+$/.test(url) ? url : '';
}

function hallHash(id) {
  return `#canteen/${id}`;
}

function renderList() {
  if (!state.data) return;
  const needle = hallSearch.value.trim().toLowerCase();
  const matches = state.data.halls.filter((hall) =>
    (!state.zone || hall.zone === state.zone) &&
    (!needle || `${hall.name} ${hall.address} ${hall.zone}区 ${({东园:'东园食堂',韵苑:'韵酒',学一:'学生一食堂',学二:'学生二食堂',西一:'西一食堂',东一:'东一食堂'})[hall.name] || ''}`.toLowerCase().includes(needle))
  );
  byId('hall-count').textContent = `${matches.length} 处`;
  byId('hall-list').innerHTML = matches.length ? matches.map((hall) => `
    <div class="hall-row">
      <a class="hall-link" href="${hallHash(hall.id)}">
        <span class="zone-chip" data-zone-colour="${escape(hall.zone)}" aria-label="${escape(hall.zone)}区">${escape(hall.zone)}</span>
        <span><strong>${escape(hall.name)}食堂</strong><small>${escape(hall.address)}</small></span>
      </a>
      <button class="row-route" type="button" data-action="route" data-id="${hall.id}" aria-label="步行前往${escape(hall.name)}食堂" title="步行导览">
        <span class="route-icon" aria-hidden="true"></span>
      </button>
    </div>`).join('') : '<p class="quiet-state">没有找到食堂，试试换个关键词或片区。</p>';
  for (const button of byId('zone-controls').querySelectorAll('[data-zone]')) {
    button.setAttribute('aria-pressed', String(button.dataset.zone === state.zone));
  }
}

function renderPending() {
  const { pending } = state.data;
  if (!pending.length) return;
  byId('pending-summary').textContent = `另有 ${pending.length} 条校内餐饮信息待核对`;
  byId('pending-content').innerHTML = pending.map((hall) => `<li><strong>${escape(hall.name)}</strong> ${escape(hall.note)} ${sourceLink(hall.url, '查看来源')}</li>`).join('');
  byId('pending-list').hidden = false;
}

function renderLeads() {
  const { leads } = state.data;
  if (!leads.length) return;
  byId('leads-summary').textContent = `未定位到食堂的菜品线索（${leads.length} 条）`;
  byId('leads-content').innerHTML = leads.map((entry) => `<li>
    ${dishButton(entry, 'lead-detail')}
    <span>${escape(entry.scope || '食堂待核')} · ${escape(readPrice(entry))}</span>
  </li>`).join('');
  byId('leads-list').hidden = false;
}

async function initializeMap() {
  if (mapStarted) return;
  mapStarted = true;
  try {
    const { mountCampusMap } = await import('/campus-map.js');
    byId('map-loading')?.remove();
    state.map = await mountCampusMap(byId('campus-map'), {
      onSelect(id) {
        const hall = state.data.halls.find((item) => item.id === id);
        if (hall && location.hash !== hallHash(id)) location.hash = hallHash(id);
      },
      selectedId: state.hall?.id,
      onOriginPicked() {
        const select = nearbyForm.elements.origin;
        if (!select.querySelector('[value="picked"]')) select.add(new Option('地图上选的起点', 'picked'));
        select.value = 'picked';
        renderNearby();
      },
    });
    for (const origin of state.map.origins) nearbyForm.elements.origin.add(new Option(origin.name, origin.id));
    byId('near-me').hidden = false;
    if (state.routeTarget && !state.hall) renderRoute(false);
  } catch (error) {
    console.error('Campus map load failed', error);
    byId('campus-map').innerHTML = '<p class="map-loading">地图暂时无法显示。<br>你可以从食堂列表查看菜单。<a href="https://map.hust.edu.cn/OneMapMobile/Home/OneMap" target="_blank" rel="noopener noreferrer">打开学校官方地图 ↗</a></p>';
  }
}

function renderNearby() {
  const mount = byId('near-me-results');
  const origin = nearbyForm.elements.origin.value;
  const budget = nearbyForm.elements.budget.value;
  if (!origin) {
    mount.replaceChildren();
    return;
  }
  const walkable = state.map.accessibleHalls(origin);
  const nearby = walkable.flatMap((route) => {
    const hall = state.data.halls.find(({ id }) => id === route.id);
    if (!hall) return [];
    const dishes = (state.menuRows.get(hall.id) || []).filter((entry) =>
      isMealDish(entry) && (!budget || fitsMealBudget(entry, Number(budget))));
    const distinct = new Map();
    for (const entry of dishes) {
      const key = entry.name + '|' + entry.floor + '|' + entry.window;
      if (!distinct.has(key)) distinct.set(key, entry);
    }
    if (budget && !distinct.size) return [];
    return [{ route, hall, dishes: [...distinct.values()].slice(0, 3) }];
  }).slice(0, 3);
  mount.innerHTML = nearby.length ? `
    <p class="near-me-caption">按步道距离排列，时间为估算。</p>
    <div class="near-me-grid">${nearby.map(({ route, hall, dishes }) => `
      <article class="near-me-hall">
        <div class="near-me-hall-head">
          <h3><a href="${hallHash(hall.id)}">${escape(hall.name)}食堂</a></h3>
          <span>步行约 ${route.minutes} 分钟 · ${route.distance}</span>
        </div>
        ${dishes.length ? `<ul>${dishes.map((entry) => `<li><a href="${hallHash(hall.id)}/dish/${entry.id}">${escape(entry.name)}</a><small>${escape(dishLocation(entry))}</small><strong>${escape(readPrice(entry))}</strong></li>`).join('')}</ul>` : '<p>菜单待补充</p>'}
        <button type="button" class="action-button secondary" data-action="route" data-id="${hall.id}" data-origin="${origin}">步行去这里</button>
      </article>`).join('')}</div>
  ` : '<p class="near-me-caption">附近暂无符合条件的记录，试试换个起点或预算。</p>';
}

nearbyForm.addEventListener('change', renderNearby);
nearbyForm.addEventListener('submit', (event) => event.preventDefault());

async function api(path, payload) {
  const response = await fetch('/api/campus/' + path, payload === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json) throw new Error(json?.error || '服务暂时不可用，请稍后重试。');
  return json;
}

function newMenu() {
  return { meal: '全部', category: '', floor: '', query: '', budget: '', page: 1 };
}

function currentSourceEntries() {
  return state.menuRows.get(state.hall?.id) || [];
}

function dishButton(entry, action = 'dish-detail') {
  return `<button class="dish-link" type="button" data-action="${action}" data-id="${escape(entry.id)}" aria-haspopup="dialog">${escape(entry.name)}</button>`;
}

function showPhotoButton(url, alt, action, ref, label) {
  if (!photoUrl(url)) return '';
  return `<button class="photo-thumb" type="button" data-action="${action}" data-id="${escape(ref)}" data-photo-frame aria-haspopup="dialog" aria-label="放大${escape(alt)}照片">
    <img src="${escape(url)}" alt="" loading="lazy" decoding="async" data-photo-image>
    <span class="thumb-unavailable" data-photo-fallback hidden>图片暂不可用</span>
    ${label ? `<span class="thumb-kind">${escape(label)}</span>` : ''}
  </button>`;
}

function renderDish(entry) {
  const picture = dishPicture(entry);
  const unknown = readPrice(entry) === '价格待核';
  const source = [entry.verifiedAt && '最近核实 ' + entry.verifiedAt, mealPriceNote(entry)].filter(Boolean).join(' · ');
  return `<article class="dish-card">
    ${picture ? showPhotoButton(picture.src, entry.name, 'dish-detail', entry.id, picture.label) : ''}
    <div class="dish-meta">
      <div class="dish-title-row">
        <h4>${dishButton(entry)}</h4>
        <span class="dish-price${unknown ? ' unknown' : ''}">${escape(readPrice(entry))}</span>
      </div>
      <div class="dish-facts">${[entry.floor, entry.window, entry.meal, entry.portion].filter((value) => value && value !== '未明确').map((fact) => `<span>${escape(fact)}</span>`).join('')}<span class="dish-status">${escape(entry.status)}</span></div>
      ${source ? `<p class="dish-source">${escape(source)}</p>` : ''}
    </div>
  </article>`;
}

function selectOptions(values, value, label) {
  return `<option value="">${label}</option>` + values.map((item) => `<option value="${escape(item)}"${item === value ? ' selected' : ''}>${escape(item)}</option>`).join('');
}

function matchesMeal(entry, meal) {
  if (meal === '全部') return true;
  return entry.meal?.split(/[、，,／/]/).some((value) => {
    const label = value.trim();
    return label && (label.includes(meal) || meal.startsWith(label));
  });
}

function renderMenu() {
  const mount = byId('hall-menu');
  if (!mount) return;
  const active = state.menu;
  const rows = currentSourceEntries();
  const availableMeals = meals.slice(1).filter((meal) => rows.some((entry) => matchesMeal(entry, meal)));
  const categories = [...new Set(rows.map((entry) => entry.category || '其他菜品'))];
  const floors = [...new Set(rows.map((entry) => entry.floor).filter((floor) => floor && !/未明确|待核|未知/.test(floor)))];
  mount.innerHTML = `
    <div class="section-heading"><h2 id="menu-title">窗口菜单</h2></div>
    ${rows.length ? `<div class="menu-controls">
      <label class="search-line menu-search">
        <span class="search-icon" aria-hidden="true"></span>
        <span class="screen-reader">搜索菜名或窗口</span>
        <input id="dish-search" type="search" autocomplete="off" placeholder="搜索菜名或窗口" value="${escape(active.query)}">
      </label>
      <div class="menu-selects">
        <label><span class="screen-reader">预算</span><select id="dish-budget">${mealBudgetOptions(active.budget)}</select></label>
        <label><span class="screen-reader">品类</span><select id="dish-category">${selectOptions(categories, active.category, '全部品类')}</select></label>
        ${floors.length ? `<label><span class="screen-reader">楼层</span><select id="dish-floor">${selectOptions(floors, active.floor, '全部楼层')}</select></label>` : ''}
      </div>
      ${availableMeals.length ? `<div class="meal-chips" aria-label="按记录餐段筛选">
        ${['全部', ...availableMeals].map((meal) => `<button type="button" data-meal="${meal}" aria-pressed="${active.meal === meal}">${meal}</button>`).join('')}
      </div>` : ''}
    </div>` : ''}
    <div id="menu-output"></div>
  `;
  renderMenuResults(rows);
}

function renderMenuResults(rows = currentSourceEntries()) {
  const mount = byId('menu-output');
  if (!mount) return;
  const active = state.menu;
  const groups = new Map();
  const query = active.query.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  for (const entry of rows) {
    const category = entry.category || '其他菜品';
    const keywords = (entry.name + (entry.window || '')).normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    if (!matchesMeal(entry, active.meal) || (active.category && category !== active.category)
      || (active.floor && entry.floor !== active.floor) || !keywords.includes(query)
      || (active.budget && (!isMealDish(entry) || !fitsMealBudget(entry, Number(active.budget))))) continue;
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(entry);
  }
  const matching = [...groups.values()].flat();
  const pages = Math.max(1, Math.ceil(matching.length / menuPageSize));
  active.page = Math.max(1, Math.min(active.page, pages));
  const offset = (active.page - 1) * menuPageSize;
  const visible = matching.slice(offset, offset + menuPageSize);
  const isVerified = state.verifiedHalls.has(state.hall.id);
  const evidenceLabel = isVerified ? '价格据窗口菜单录入。' : '价格来自已收录记录。';
  mount.innerHTML = `
    ${rows.length ? `<p class="menu-status" aria-live="polite">共 ${matching.length} 条${pages > 1 ? `，当前 ${offset + 1}–${offset + visible.length} 条` : ''}。${evidenceLabel}</p>` : ''}
    <div class="menu-results" id="menu-results-title" aria-label="菜品列表" tabindex="-1">
      ${visible.length ? [...groups.keys()].filter((category) => visible.some((entry) => (entry.category || '其他菜品') === category))
        .map((category) => `<section class="dish-group"><h3>${escape(category)}</h3><div class="dish-grid">${visible.filter((entry) => (entry.category || '其他菜品') === category).map(renderDish).join('')}</div></section>`).join('')
        : `<p class="quiet-state">${rows.length ? '这个筛选条件下还没有记录。' : '这家食堂的菜单待补充。'}</p>`}
    </div>
    ${pages > 1 ? `<nav class="menu-pagination" aria-label="菜品分页">
      <button type="button" class="action-button secondary" data-action="menu-page" data-page="${active.page - 1}" ${active.page === 1 ? 'disabled' : ''}>上一页</button>
      <span>第 ${active.page} / ${pages} 页</span>
      <button type="button" class="action-button secondary" data-action="menu-page" data-page="${active.page + 1}" ${active.page === pages ? 'disabled' : ''}>下一页</button>
    </nav>` : ''}
  `;
}

function postDate(value) {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(timestamp);
}

function renderPosts() {
  const mount = byId('community-posts');
  if (!mount) return;
  mount.innerHTML = state.posts.length ? state.posts.map((post) => `
    <article class="post">
      <p class="post-meta"><strong>${escape(post.author)}</strong><span>${post.kind === 'note' ? '吃饭笔记' : '短评'}</span><span>${escape(postDate(post.createdAt))}</span>
        ${post.dishName ? `<span>· ${escape(post.dishName)}</span>` : ''}
      </p>
      ${post.title ? `<h3>${escape(post.title)}</h3>` : ''}
      <p class="post-text">${escape(post.body)}</p>
      ${showPhotoButton(post.photo, post.dishName || '评价附图', 'post-photo', post.id)}
    </article>`).join('') : `<p class="quiet-state">${state.postsFailed ? '评价加载失败，请稍后重试。' : '这里还没有站内评价。'}${state.postsFailed ? ' <button class="action-button secondary" type="button" data-action="retry-posts">重试</button>' : ''}</p>`;
}

function renderExternalReviews(hall) {
  if (!hall.reviewRefs?.length) return '';
  return `<section class="source-posts" aria-label="公开探店"><h3>公开探店</h3>
    ${hall.reviewRefs.map((review) => `<article class="post"><h4>${escape(review.title)}</h4><p class="post-text">${escape(review.summary)}</p>${sourceLink(review.url, '查看原文与照片')}</article>`).join('')}
  </section>`;
}

async function loadPosts(hall) {
  state.postsFailed = false;
  try {
    const { posts } = await api('posts/' + hall.id);
    if (state.hall?.id !== hall.id) return;
    state.posts = posts;
  } catch {
    if (state.hall?.id !== hall.id) return;
    state.postsFailed = true;
  }
  renderPosts();
}

function favoriteButton(key, label) {
  const saved = readFavorites().has(key);
  return `<button class="action-button secondary" type="button" data-favorite-key="${escape(key)}" data-favorite-label="${label}" aria-pressed="${saved}">${saved ? '已收藏' : label}</button>`;
}

function renderDetail(hall) {
  detail.innerHTML = `<div class="detail-shell">
    <a href="#map" class="back-link" data-action="home">‹ 返回地图</a>
    <header class="hall-header">
      <div><p class="campus-kicker"><span class="campus-dot" aria-hidden="true"></span>主校区 · ${escape(hall.zone)}区</p>
        <h1 id="hall-title" tabindex="-1">${escape(hall.name)}食堂</h1>
        <p class="hall-address">${escape(hall.address)} ${hall.floors.length ? '· ' + escape(hall.floors.join('、')) : ''} ${sourceLink(hall.sourceUrl, '信息来源')}</p>
      </div>
      <div class="hall-actions">
        <button class="action-button secondary" type="button" data-action="show-reviews">看评价</button>
        ${favoriteButton(`hall:${hall.id}`, '收藏食堂')}
        <button class="action-button" type="button" data-action="route" data-id="${hall.id}"><span class="route-icon" aria-hidden="true"></span>步行去这里</button>
      </div>
    </header>
    <section id="hall-menu" class="menu-section" aria-labelledby="menu-title"></section>
    <section class="community-section" aria-labelledby="community-title" tabindex="-1">
      <div class="section-heading">
        <h2 id="community-title">食堂笔记与评价</h2>
        <div class="community-actions">
          <button class="action-button secondary" type="button" data-action="compose" data-kind="review">写短评</button>
          <button class="action-button accent" type="button" data-action="compose" data-kind="note">发吃饭笔记</button>
        </div>
      </div>
      <div class="posts" id="community-posts" aria-live="polite"><p class="quiet-state">正在载入评价…</p></div>
      ${renderExternalReviews(hall)}
    </section>
  </div>`;
  renderMenu();
  void loadPosts(hall);
}

function renderRoute(moveFocus = true) {
  if (!state.data) return;
  const routeRequest = location.hash.match(/^#route\/([a-z0-9-]+)$/i);
  if (routeRequest) {
    const target = state.data.halls.find((hall) => hall.id === routeRequest[1]);
    state.routeTarget = target?.id || null;
    history.replaceState(null, '', `${location.pathname}${location.search}#map`);
    if (!target) notice('找不到这家食堂，已回到地图。');
  }
  const [, id, dishId] = location.hash.match(/^#canteen\/([a-z0-9-]+)(?:\/dish\/([a-z0-9-]+))?$/i) || [];
  const hall = id ? state.data.halls.find((item) => item.id === id) : null;
  if (hall) {
    if (state.hall?.id !== hall.id) {
      state.hall = hall;
      state.posts = [];
      state.menu = newMenu();
      state.map?.select(hall.id);
      overview.hidden = true;
      detail.hidden = false;
      renderDetail(hall);
    }
    document.title = `${hall.name}食堂 · 喻山一碗`;
    if (moveFocus) byId('hall-title')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    const entry = dishId && currentSourceEntries().find(({ id }) => id === dishId);
    if (entry) {
      dishDialog(entry, hall);
      const url = new URL(location.href);
      if (url.searchParams.get('log') === '1') {
        url.searchParams.delete('log');
        history.replaceState(history.state, '', url);
        openMealLog();
      }
    }
    return;
  }
  const wasDetail = !!state.hall;
  state.hall = null;
  detail.hidden = true;
  overview.hidden = false;
  document.title = '喻山一碗 · 华科食堂地图';
  if (location.hash.startsWith('#canteen/')) notice('找不到这家食堂，已回到地图。');
  if (!state.map) void initializeMap();
  if (state.routeTarget && state.map) {
    const target = state.routeTarget;
    state.routeTarget = null;
    byId('campus-map').scrollIntoView({ block: 'center' });
    state.map.focusRoute(target, state.routeOrigin);
    state.routeOrigin = null;
  } else if (wasDetail) {
    window.scrollTo(0, 0);
  }
}

function navigateToMap(target, origin) {
  if (target) {
    state.routeTarget = target;
    state.routeOrigin = origin || nearbyForm.elements.origin.value;
  }
  if (location.hash !== '#map') location.hash = '#map';
  else renderRoute(false);
}

function notice(message) {
  const element = byId('campus-notice');
  clearTimeout(noticeTimer);
  element.hidden = false;
  element.textContent = message;
  noticeTimer = setTimeout(() => { element.hidden = true; }, 3500);
}

function openDialog(title, content, photo = false) {
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = '';
  dialog.classList.toggle('image-dialog', photo);
  dialogContent.innerHTML = `<div class="dialog-panel">
    <div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2><button class="close-button" type="button" aria-label="关闭" data-action="close-dialog">×</button></div>
    ${content}
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function composer(kind) {
  if (!state.hall) return;
  if (!site.user) {
    void site.requireUser(() => composer(kind));
    return;
  }
  const isNote = kind === 'note';
  const dishes = [...new Set(currentSourceEntries().map((entry) => entry.name))];
  openDialog(isNote ? '发吃饭笔记' : '写短评', `
    <form id="post-form" class="dialog-form" data-kind="${kind}" data-hall="${state.hall.id}">
      <p class="post-meta">发布到 <strong>${escape(state.hall.name)}食堂</strong></p>
      ${isNote ? '<label>标题<input name="title" maxlength="80" placeholder="这顿吃了什么？" required autofocus></label>' : ''}
      <label>${isNote ? '正文' : '评价'}<textarea name="body" rows="5" maxlength="${isNote ? 3000 : 450}" placeholder="说说今天的口味、分量或排队情况" required ${isNote ? '' : 'autofocus'}></textarea></label>
      <label>关联菜品（可选）<input type="text" name="dishName" maxlength="80" list="dish-options" placeholder="搜索菜名或直接填写"></label>
      <datalist id="dish-options">${dishes.map((dish) => `<option value="${escape(dish)}"></option>`).join('')}</datalist>
      <label>添加照片（可选）
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif" id="photo-input">
        <small>支持 JPEG、PNG、WebP 或 GIF，最多 4 MB。</small>
      </label>
      <img id="selected-photo" alt="选中的评价照片" hidden>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="action-button secondary" data-action="close-dialog">取消</button><button type="submit" class="action-button accent">发布</button></div>
    </form>`);
  dialog.querySelector('[autofocus]')?.focus();
}

function readImage(file) {
  if (!file?.size) return Promise.resolve('');
  if (file.size > 4 * 1024 * 1024 || !/^image\/(?:jpeg|png|webp|gif)$/.test(file.type)) {
    return Promise.reject(new Error('请选择 4 MB 以内的 JPEG、PNG、WebP 或 GIF 照片。'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result), { once: true });
    reader.addEventListener('error', () => reject(new Error('照片读取失败，请重新选择。')), { once: true });
    reader.readAsDataURL(file);
  });
}

async function submitDialog(form) {
  const button = form.querySelector('[type="submit"]');
  const error = form.querySelector('.form-error');
  if (button.disabled) return;
  error.hidden = true;
  button.disabled = true;
  try {
    const fields = new FormData(form);
    const photo = await readImage(fields.get('photo'));
    await api('posts/' + form.dataset.hall, {
      kind: form.dataset.kind,
      title: fields.get('title') || '',
      body: fields.get('body'),
      dishName: fields.get('dishName'),
      photo,
    });
    dialog.close();
    if (state.hall?.id === form.dataset.hall) void loadPosts(state.hall);
    notice('已发布');
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

function findPostDish(post) {
  if (!post.dishName) return null;
  const normalize = (name) => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const exact = currentSourceEntries().filter((entry) => normalize(entry.name) === normalize(post.dishName));
  const withPrice = exact.filter((entry) => entry.price !== undefined && entry.price !== null);
  return withPrice.length === 1 ? withPrice[0] : null;
}

function dialogPhoto(url, title, caption = '') {
  return `<figure class="dialog-photo" data-photo-frame>
    <img src="${escape(url)}" alt="${escape(title)}" decoding="async" data-photo-image>
    <div class="dialog-photo-unavailable" role="status" data-photo-fallback hidden>图片暂时无法加载</div>
    ${caption ? `<figcaption>${escape(caption)}</figcaption>` : ''}
  </figure>`;
}

const verdictLabels = { yes: '会', maybe: '一般', no: '不会' };
let dishReviews = null;

function renderDishReviews(reviews) {
  const mount = byId('dish-reviews');
  if (!mount) return;
  const { summary, reviews: recent } = reviews;
  mount.innerHTML = `<p>${summary.total ? `近 90 天，${summary.yes} / ${summary.total} 人还会再点` : '还没有同学评价这道菜。'}</p>
    ${recent.map((review) => `<article class="dish-review">
      <p class="post-meta"><strong>${escape(review.author)}</strong><span>再点意愿：${verdictLabels[review.verdict]}</span><time>${escape(postDate(review.date))}</time></p>
      ${review.body ? `<p class="post-text">${escape(review.body)}</p>` : ''}
      ${review.photo ? `<a href="${escape(review.photo)}" target="_blank" rel="noopener" class="dish-review-photo" aria-label="查看${escape(review.author)}上传的菜品实拍"><img src="${escape(review.photo)}" alt="" loading="lazy" width="68" height="68"></a>` : ''}
    </article>`).join('')}`;
  const button = dialog.querySelector('[data-action="dish-review"]');
  if (button) {
    button.disabled = false;
    button.textContent = reviews.mine ? '修改我的评价' : '我吃过';
  }
}

async function refreshDishReviews(entry) {
  const mount = byId('dish-reviews');
  if (!mount) return;
  try {
    const reviews = await api('dish-reviews/' + entry.id);
    if (byId('dish-reviews') !== mount || !dialog.open) return;
    dishReviews = reviews;
    renderDishReviews(reviews);
  } catch {
    if (byId('dish-reviews') !== mount) return;
    mount.innerHTML = '<p>评价暂时无法载入。 <button class="action-button secondary" type="button" data-action="retry-dish-reviews">重试</button></p>';
  }
}

function dishDialog(entry, hall, countView = true) {
  activeDish = { entry, hall };
  dishReviews = null;
  const price = readPrice(entry);
  const priceNote = mealPriceNote(entry);
  const reference = usesReferencePrice(entry);
  const fromMeal = new URLSearchParams(location.search).get('from') === 'meal';
  const ref = sourceLink(entry.sourceUrl, entry.sourceName || '查看记录来源');
  const details = [
    ['食堂', hall ? hall.name + '食堂' : '食堂待核'],
    ['范围', hall ? '' : entry.scope],
    ['楼层', entry.floor],
    ['窗口', entry.window],
    ['餐段', entry.meal],
    ['品类', entry.category],
    ['份量', entry.portion],
    ['最近核实', entry.verifiedAt],
    ['记录日期', entry.verifiedAt ? '' : entry.date],
  ].filter(([, value]) => value && value !== '未明确');
  const picture = dishPicture(entry);
  const priceTag = photoUrl(entry.menuPhoto);
  openDialog(entry.name, `<div class="dish-portrait${picture ? ' has-picture' : ''}">
  ${picture ? dialogPhoto(picture.src, entry.name + ' · ' + picture.label, picture.label) : ''}
  <div class="dialog-details dish-dialog-details">
    <div class="dish-dialog-price">
      <span>${reference ? '价格' : entry.priceVerifiedAt ? '核实后的菜单价' : '菜单标价'}</span>
      <strong class="dish-price${price === '价格待核' ? ' unknown' : ''}">${escape(price)}</strong>
    </div>
    ${reference ? '<p class="dish-dialog-note">以食堂窗口实际价格为准。</p>' : ''}
    ${priceNote ? `<p class="dish-dialog-note">${escape(priceNote)}</p>` : ''}
    <dl class="dish-dialog-facts">${details.map(([key, value]) => `<div><dt>${key}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    ${entry.note && !entry.priceVerifiedAt ? `<p class="dish-dialog-note">${escape(entry.note)}</p>` : ''}
    ${ref || (entry.sourceName ? `<p class="dish-dialog-note">来源：${escape(entry.sourceName)}</p>` : '')}
    ${hall ? `<div class="dish-journal-actions">
      <button type="button" class="action-button accent" data-action="meal-log">记入用餐</button>
      <button type="button" class="action-button secondary" data-action="dish-discovery" aria-label="标记发现">标记发现 <small aria-hidden="true">+${pointsFor.discovery}</small></button>
    </div><div class="dialog-actions dish-dialog-actions">
      <button type="button" class="action-button secondary" data-action="route" data-id="${hall.id}">步行去这里</button>
      ${favoriteButton(`dish:${entry.id}`, '收藏这道菜')}
      ${fromMeal ? '<a class="subtle-link" href="/discover.html?meal=1#discover">返回饭签</a>' : ''}
    </div><p class="dish-dialog-note dish-dialog-feedback" role="status"></p>
    <div class="dish-evidence">
      ${priceTag ? `<details><summary>窗口价牌</summary>${dialogPhoto(priceTag, entry.name + '的窗口价牌', entry.menuPhotoRegion)}</details>` : ''}
      <button type="button" class="text-action" data-action="dish-report">这条菜单有变化</button>
    </div>
    <section class="dish-community" aria-labelledby="dish-review-title">
      <div class="dish-community-head"><h3 id="dish-review-title">同学评价</h3><button type="button" class="action-button secondary" data-action="dish-review" disabled>我吃过</button></div>
      <div id="dish-reviews" aria-live="polite"><p>正在载入评价…</p></div>
    </section>` : ''}
  </div></div>`, !!picture);
  if (!hall) return;
  if (countView) recordDishActivity(entry.id, 'view');
  void refreshDishReviews(entry);
  void updateDiscoveryButton(entry);
}

function updateDiscoveryButton(entry) {
  const button = dialog.querySelector('[data-action="dish-discovery"]');
  return site.whenReady().then(async () => {
    if (!site.user || !button?.isConnected) return;
    const { discovered } = await journalRequest('status?dish=' + encodeURIComponent(entry.id));
    if (discovered && button.isConnected) setDiscovered(button);
  }).catch(() => {});
}

function setDiscovered(button) {
  button.textContent = '已记下发现';
  button.removeAttribute('aria-label');
  button.disabled = true;
}

function withDishAccount(action) {
  const selection = activeDish;
  if (!selection?.hall) return;
  void site.requireUser(() => {
    if (activeDish === selection && dialog.open) action(selection);
  });
}

function openMealLog() {
  withDishAccount(({ entry, hall }) => {
    const today = campusDate();
    openDialog('记入用餐', `
      <form id="catalog-meal-log" class="dialog-form">
        <p class="post-meta"><strong>${escape(entry.name)}</strong><span>${escape(dishLocation(entry, hall.name))}</span></p>
        <div class="report-fields">
          <label>用餐日期<input name="date" type="date" value="${today}" max="${today}" min="2000-01-01" required></label>
          <label>哪一顿<select name="slot">${mealSlotOptions()}</select></label>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <div class="dialog-actions"><button type="button" class="action-button secondary" data-action="back-to-dish">返回菜品</button><button type="submit" class="action-button accent">保存到饭卡</button></div>
      </form>`);
    dialog.querySelector('select')?.focus();
  });
}

function showJournalReward(message, promoted = false) {
  const feedback = dialog.querySelector('.dish-dialog-feedback');
  if (!feedback) return;
  feedback.textContent = message + ' ';
  feedback.classList.toggle('meal-reward', promoted);
  const link = document.createElement('a');
  link.href = '/journal.html';
  link.textContent = '打开我的饭卡';
  feedback.append(link);
}

/** 菜品弹窗里没有称号卡，只让积分反馈条弹一下，和饭卡页的飘字呼应。 */
function pulseFeedback(feedback) {
  if (!feedback || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  feedback.animate(
    [{ transform: 'scale(.97)' }, { transform: 'scale(1.015)' }, { transform: 'none' }],
    { duration: 380, easing: 'cubic-bezier(.34, 1.56, .64, 1)' },
  );
}

async function saveMealLog(form) {
  const { entry, hall } = activeDish;
  const button = form.querySelector('[type="submit"]');
  const error = form.querySelector('[role="alert"]');
  if (button.disabled) return;
  button.disabled = true;
  error.hidden = true;
  try {
    const fields = new FormData(form);
    const result = await journalRequest('log', { dishId: entry.id, date: fields.get('date'), slot: fields.get('slot') });
    if (!form.isConnected || !dialog.open) return;
    dishDialog(entry, hall, false);
    showJournalReward(rewardText(result, `已记入饭卡，今天已记 ${result.stats.today} 顿`, '这顿已经记过这道菜'), result.leveledUp);
    if (result.changed) pulseFeedback(dialog.querySelector('.dish-dialog-feedback'));
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

function markDiscovery(button) {
  withDishAccount(async ({ entry }) => {
    if (!button.isConnected || button.disabled) return;
    button.disabled = true;
    try {
      const result = await journalRequest('discover', { dishId: entry.id });
      if (!button.isConnected || !dialog.open) return;
      setDiscovered(button);
      showJournalReward(rewardText(result, '已记下一道发现', '这道菜已经发现过'), result.leveledUp);
      if (result.changed) pulseFeedback(dialog.querySelector('.dish-dialog-feedback'));
    } catch (error) {
      if (!button.isConnected) return;
      button.disabled = false;
      showJournalReward(error.message);
    }
  });
}

function dishContribution(action) {
  const selection = activeDish;
  if (!selection?.hall) return;
  if (!site.user) {
    void site.requireUser(async () => {
      if (activeDish !== selection || !dialog.open) return;
      if (action === 'review') await refreshDishReviews(selection.entry);
      if (activeDish === selection && dialog.open) dishContribution(action);
    });
    return;
  }

  const { entry, hall } = selection;
  const isReview = action === 'review';
  const mine = isReview ? dishReviews?.mine : null;
  openDialog(isReview ? (mine ? '修改我的评价' : '我吃过') : '这条菜单有变化', `
    <form id="dish-contribution" class="dialog-form" data-kind="${action}">
      <p class="post-meta"><strong>${escape(entry.name)}</strong><span>${escape(dishLocation(entry, hall.name))}</span></p>
      ${isReview ? `<fieldset class="dish-verdict"><legend>还会再点吗？</legend>
        ${Object.entries(verdictLabels).map(([value, label]) => `<label><input type="radio" name="verdict" value="${value}" required ${mine?.verdict === value ? 'checked' : ''}> ${label}</label>`).join('')}
      </fieldset>` : `<label>哪里变了<select name="kind" id="report-kind">
        <option value="price">价格变了</option><option value="window">换窗口了</option><option value="unseen">现场没看见</option>
      </select></label>
      <div data-report-section="price" class="report-fields">
        <label>现场标价（元）<input name="price" type="number" min="0" max="9999" step="0.01" required></label>
        <label>计价单位<input name="unit" maxlength="20" placeholder="份、碗、斤等" value="${escape(entry.unit)}" required></label>
      </div>
      <div data-report-section="window" class="report-fields" hidden>
        <label>新楼层<input name="floor" maxlength="40" placeholder="如 二楼" disabled></label>
        <label>新窗口<input name="window" maxlength="80" placeholder="如 4 号窗口" disabled></label>
      </div>`}
      <label>${isReview ? '短评' : '补充说明'}（可选）<textarea name="body" rows="3" maxlength="450" placeholder="${isReview ? '口味、份量、排队情况' : '例如哪天去的，价牌上写了什么'}">${escape(mine?.body)}</textarea></label>
      ${mine?.photo ? '<label class="keep-photo"><input type="checkbox" name="keepPhoto" checked> 保留上次上传的照片</label>' : ''}
      <label>${isReview ? '菜品实拍' : '窗口价牌照片'}（可选）<input type="file" name="photo" id="photo-input" accept="image/jpeg,image/png,image/webp,image/gif"><small>最多 4 MB。</small></label>
      <img id="selected-photo" alt="选中的照片" hidden>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="action-button secondary" data-action="back-to-dish">返回菜品</button><button type="submit" class="action-button">${isReview ? '保存评价' : '提交核实'}</button></div>
    </form>`);
}

async function submitDishContribution(form) {
  const button = form.querySelector('[type="submit"]');
  const error = form.querySelector('.form-error');
  const { entry, hall } = activeDish;
  if (button.disabled) return;
  button.disabled = true;
  error.hidden = true;
  try {
    const fields = new FormData(form);
    const isReview = form.dataset.kind === 'review';
    const photo = await readImage(fields.get('photo'));
    const body = { body: fields.get('body'), photo };
    if (isReview) {
      const result = await api('dish-reviews/' + entry.id, {
        ...body, verdict: fields.get('verdict'), keepPhoto: fields.has('keepPhoto'),
      });
      if (result.mine?.photo) entry.dishPhoto = result.mine.photo;
      else if (entry.dishPhoto === dishReviews?.mine?.photo) {
        entry.dishPhoto = result.reviews.find((review) => review.photo)?.photo ?? null;
      }
      if (state.hall?.id === hall.id) renderMenuResults();
      if (dialog.open && form.isConnected) {
        dishDialog(entry, hall, false);
        dialog.querySelector('.dish-dialog-feedback').textContent = '评价已保存';
      }
    } else {
      await api('menu-reports/' + entry.id, {
        ...body, kind: fields.get('kind'), price: fields.has('price') ? Number(fields.get('price')) : null,
        unit: fields.get('unit'), floor: fields.get('floor'), window: fields.get('window'),
      });
      if (dialog.open && form.isConnected) {
        dishDialog(entry, hall, false);
        dialog.querySelector('.dish-dialog-feedback').textContent = '已提交，核实后更新菜单。';
      }
    }
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

function imageDialog(title, url, entry, body) {
  if (!photoUrl(url)) return;
  openDialog(title, `<div class="dialog-photo-grid">
    ${dialogPhoto(url, title)}
    <div class="dialog-details">
      <h3>${escape(entry?.name || title)}</h3>
      ${entry ? `<div class="dish-price">${escape(readPrice(entry))}</div>
        <p>${escape([entry.status, entry.floor, entry.date].filter(Boolean).join(' · '))}</p>
        ${sourceLink(entry.sourceUrl, '查看价格来源')}` : ''}
      ${body ? `<p class="post-text">${escape(body)}</p>` : ''}
    </div>
  </div>`, true);
}

document.addEventListener('click', async (event) => {
  if (event.target === dialog) {
    dialog.close();
    return;
  }
  const favorite = event.target.closest('[data-favorite-key]');
  if (favorite) {
    const feedback = dialog.open && dialog.querySelector('.dish-dialog-feedback');
    toggleFavorite(favorite.dataset.favoriteKey, (message) => {
      if (feedback) feedback.textContent = message;
      else notice(message);
    });
    return;
  }
  const control = event.target.closest('[data-action], [data-zone], [data-meal]');
  if (!control) return;
  const { action, zone, meal, id, kind, page } = control.dataset;
  if (zone !== undefined) {
    state.zone = zone;
    renderList();
    return;
  }
  if (meal) {
    state.menu.meal = meal;
    state.menu.page = 1;
    renderMenu();
    detail.querySelector('[aria-label="按记录餐段筛选"] [aria-pressed="true"]')?.focus();
    return;
  }
  switch (action) {
    case 'home':
      event.preventDefault();
      navigateToMap();
      break;
    case 'route':
      if (dialog.open) dialog.close();
      navigateToMap(id, control.dataset.origin);
      break;
    case 'close-dialog':
      dialog.close();
      break;
    case 'compose':
      composer(kind);
      break;
    case 'show-reviews': {
      const reviews = detail.querySelector('.community-section');
      reviews?.focus({ preventScroll: true });
      reviews?.scrollIntoView({ block: 'start' });
      break;
    }
    case 'menu-page': {
      state.menu.page = Number(page);
      renderMenuResults();
      const results = byId('menu-results-title');
      results?.focus({ preventScroll: true });
      results?.scrollIntoView({ block: 'start' });
      break;
    }
    case 'retry-posts':
      if (state.hall) void loadPosts(state.hall);
      break;
    case 'dish-detail': {
      if (!state.hall) break;
      const entry = currentSourceEntries().find((item) => item.id === id);
      if (entry) dishDialog(entry, state.hall);
      break;
    }
    case 'meal-log':
      openMealLog();
      break;
    case 'dish-discovery':
      markDiscovery(control);
      break;
    case 'retry-dish-reviews':
      if (activeDish) void refreshDishReviews(activeDish.entry);
      break;
    case 'dish-review':
      dishContribution('review');
      break;
    case 'dish-report':
      dishContribution('report');
      break;
    case 'back-to-dish':
      if (activeDish) dishDialog(activeDish.entry, activeDish.hall, false);
      break;
    case 'lead-detail': {
      const entry = state.data.leads.find((item) => item.id === id);
      if (entry) dishDialog(entry, null);
      break;
    }
    case 'post-photo': {
      const post = state.posts.find((item) => String(item.id) === id);
      if (post) imageDialog(post.dishName || post.title || '评价附图', post.photo, findPostDish(post) || (post.dishName ? { name: post.dishName, price: null } : null), post.body);
      break;
    }

  }
});

document.addEventListener('submit', (event) => {
  if (event.target.id === 'post-form') {
    event.preventDefault();
    void submitDialog(event.target);
  } else if (event.target.id === 'catalog-meal-log') {
    event.preventDefault();
    void saveMealLog(event.target);
  } else if (event.target.id === 'dish-contribution') {
    event.preventDefault();
    void submitDishContribution(event.target);
  }
});

function updateDishSearch(event) {
  if (event.target.id !== 'dish-search' || event.isComposing) return;
  state.menu.query = event.target.value;
  state.menu.page = 1;
  renderMenuResults();
}

document.addEventListener('input', updateDishSearch);
document.addEventListener('compositionend', updateDishSearch);

document.addEventListener('change', (event) => {
  const { id, value, files } = event.target;
  if (id === 'dish-category') state.menu.category = value;
  else if (id === 'dish-floor') state.menu.floor = value;
  else if (id === 'dish-budget') state.menu.budget = value;
  else if (id === 'report-kind') {
    for (const section of event.target.form.querySelectorAll('[data-report-section]')) {
      section.hidden = section.dataset.reportSection !== value;
      for (const field of section.querySelectorAll('input')) field.disabled = section.hidden;
    }
    return;
  } else if (id === 'photo-input') {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    const preview = byId('selected-photo');
    const [file] = files;
    photoPreviewUrl = file && /^image\/(?:jpeg|png|webp|gif)$/.test(file.type) && file.size <= 4 * 1024 * 1024 ? URL.createObjectURL(file) : '';
    if (photoPreviewUrl) preview.src = photoPreviewUrl;
    preview.hidden = !photoPreviewUrl;
    return;
  } else return;
  state.menu.page = 1;
  renderMenuResults();
});

dialog.addEventListener('close', () => {
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = '';
});
document.addEventListener('error', (event) => {
  const photo = event.target;
  if (!(photo instanceof HTMLImageElement) || !photo.hasAttribute('data-photo-image')) return;
  const frame = photo.closest('[data-photo-frame]');
  const fallback = frame?.querySelector('[data-photo-fallback]');
  if (!fallback) return;
  photo.hidden = true;
  fallback.hidden = false;
  frame.classList.add('photo-unavailable');
}, true);
window.addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  renderRoute();
});
hallSearch.addEventListener('input', renderList);
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  const main = byId('main');
  main.tabIndex = -1;
  main.focus();
});

try {
  const { catalog, byHall, verified } = await loadCampusMenus();
  state.data = catalog;
  state.menuRows = byHall;
  state.verifiedHalls = verified;
  renderList();
  renderPending();
  renderLeads();
  renderRoute(false);
} catch (error) {
  console.error(error);
  byId('hall-list').innerHTML = '<p class="quiet-state">食堂清单载入失败，请刷新页面重试。</p>';
  byId('map-loading').textContent = '校园资料暂时无法载入。';
}

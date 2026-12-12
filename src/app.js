import { categories, seedPosts } from './data.js';
import { createDialogs } from './dialogs.js';
import { mountSiteHeader } from './site-header.js';
import { createDiningDirectory } from './dining-directory.js';

const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
  utensils:'<path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18m10 0V3c-3 2-4 5-4 9h4"/>',
  mapPin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  store:'<path d="M4 11v9h16v-9M3 7l2-4h14l2 4v3a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0V7Zm0 0h18M10 20v-5h4v5"/>',
  bike:'<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 5-8 4 8H5m9 0 3-11h3M8 9h4"/>',
  heart:'<path d="M20.8 8.8c0 4.2-8.8 10.1-8.8 10.1S3.2 13 3.2 8.8a4.4 4.4 0 0 1 8.8-.7 4.4 4.4 0 0 1 8.8.7Z"/>',
  bookmark:'<path d="M6 4h12v16l-6-4-6 4V4Z"/>',
  message:'<path d="M21 11.2a7.7 7.7 0 0 1-8 7.5H9l-5 2 1.4-4.4A7.2 7.2 0 0 1 3 11.2C3 7 6.8 4 12 4s9 3 9 7.2Z"/>',
  camera:'<path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>',
  shuffle:'<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3.5-2 4.8-4.4M14 9c1.2-1.8 2.4-3 4-3h3m-4-4 4 4-4 4"/>',
  chevronDown:'<path d="m6 9 6 6 6-6"/>',
  star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1 6.3-5.6-3-5.6 3 1-6.3-4.6-4.5 6.4-.9L12 3Z"/>',
  send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
};
function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;
}
function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
}

const diningCategories = categories.filter(({ id }) => id !== 'delivery').map((item) => (
  item.id === 'canteen' ? { ...item, name: '校内食堂窗口' } : item
));
const zones = ['东校区', '中区', '西校区', '校外周边'];
let current = 'discover';
let feed = { posts: [], comments: {}, likes: {}, reactions: {} };
let posts = [];
let queue = Promise.resolve();
let toastTimer;
const route = document.querySelector('#route');
const site = mountSiteHeader('discover', toast);
const directory = createDiningDirectory({ icon, escape, toast, onUpdate: renderContent });

let visitor = crypto.randomUUID();
let nickname = '';
try {
  nickname = localStorage.getItem('hust-food-nickname') ?? '';
  const stored = localStorage.getItem('hust-food-visitor');
  if (stored) visitor = stored;
  else localStorage.setItem('hust-food-visitor', visitor);
} catch {
  // The current tab can still take part when browser storage is unavailable.
}

function rebuildPosts() {
  posts = [...feed.posts, ...seedPosts].map(post => ({
    ...post,
    likes: post.likes + (feed.likes[post.id] ?? 0),
    comments: [...post.comments, ...(feed.comments[post.id] ?? [])],
  }));
}
rebuildPosts();

function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('visible'), 2700);
}

async function api(path, data) {
  const headers = { 'X-Food-Visitor': visitor };
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/${path}`, { method: data ? 'POST' : 'GET', headers, body: data ? JSON.stringify(data) : undefined });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? '网络有点忙，请稍后再试。');
  return result;
}

async function refreshFeed() {
  feed = await api('feed');
  rebuildPosts();
  renderContent();
}

function mutate(path, data) {
  const request = queue.then(async () => {
    const result = await api(path, data);
    if (result.post) {
      feed.posts.unshift(result.post);
      rebuildPosts();
      renderContent();
    }
    await refreshFeed().catch(() => toast('操作已保存，刷新页面可看到最新状态。'));
    return result;
  });
  queue = request.catch(() => {});
  return request;
}

const getPost = id => posts.find(post => post.id === id);
const getReaction = id => feed.reactions[id] ?? { liked: false, saved: false };
const seedIds = new Set(seedPosts.map(({id}) => id));

function rememberNickname(value) {
  nickname = value.trim();
  try {
    localStorage.setItem('hust-food-nickname', nickname);
  } catch {
    // The nickname stays available while the current page is open.
  }
}

function react(id, kind) {
  const value = !getReaction(id)[kind];
  return mutate('reactions', { postId: id, kind, value }).then(() => {
    dialogs.refresh();
    if (kind === 'saved') toast(value ? '已加入我的收藏' : '已取消收藏');
  });
}
const dialogs = createDialogs({
  icon, categories: diningCategories, zones, getPost, getReaction, menuSource: directory,
  onRandomClose: () => setMealUrl(false),
  getNickname: () => nickname || site.user?.name || '',
  rememberNickname,
  onReact: react,
  onComment: (postId, text, author) => mutate('comments', { postId, text, author }),
  onPublish: async data => {
    const { post } = await mutate('posts', data);
    rememberNickname(data.author);
    directory.setQuery('');
    const target = data.category === 'nearby' ? '#nearby' : '#discover';
    if (location.hash === target) renderPage();
    else location.hash = target;
    return post;
  },
  onToast: toast,
});

function card(post, index) {
  const category = diningCategories.find(item => item.id === post.category);
  const { liked, saved } = getReaction(post.id);
  const photo = escape(post.photo);
  const id = escape(post.id);
  return `<article class="post">
    <button type="button" class="post-photo" data-action="post" data-id="${id}" aria-label="查看${escape(post.title)}">
      <img src="${photo}" alt="${escape(post.title)}" loading="${index < 3 ? 'eager' : 'lazy'}" width="508" height="337">
      <span class="photo-labels"><span class="photo-label photo-cat-${category?.id ?? 'canteen'}">${escape(category?.name)}</span>${seedIds.has(post.id) ? '<span class="photo-label">示例</span>' : ''}</span>
    </button>
    <button type="button" class="card-save" data-action="save" data-id="${id}" aria-label="${saved ? '取消收藏' : '收藏'}${escape(post.title)}" aria-pressed="${saved}">${icon('bookmark', 15)}</button>
    <div class="card-body">
      <div class="card-heading"><h3><button class="title-button" type="button" data-action="post" data-id="${id}">${escape(post.title)}</button></h3><span class="price"><small>¥</small>${escape(post.price)}</span></div>
      <p class="location">${icon('mapPin', 14)}<span title="${escape(post.location)}">${escape(post.location)}</span></p>
      <div class="tags">${post.tags.map(tag => `<span>${escape(tag)}</span>`).join('')}</div>
      <div class="card-meta">
        <span class="byline"><span class="avatar-mini" style="background:${/^#[\da-f]{6}$/i.test(post.color) ? post.color : '#f5d99b'}">${escape(post.avatar)}</span><span>${escape(post.author)}</span></span>
        <div class="card-actions">
          <button type="button" data-action="like" data-id="${id}" aria-label="点赞 ${post.likes}" aria-pressed="${liked}">${icon('heart',15)} ${post.likes}</button>
          <button type="button" data-action="comment" data-id="${id}" aria-label="评论 ${post.comments.length}">${icon('message',15)} ${post.comments.length}</button>
        </div>
      </div>
    </div>
  </article>`;
}

function empty(title, text, action, label, glyph = 'search') {
  return `<div class="empty">${icon(glyph,31)}<h3>${title}</h3><p>${text}</p><button type="button" class="button button-outline" data-action="${action}">${label}</button></div>`;
}
function discover() {
  return `<section class="food-page" aria-labelledby="discovery-title">
    <header class="food-page-heading">
      <h1 id="discovery-title" class="page-title" tabindex="-1">发现美食</h1>
      <div class="food-page-actions">
        <button type="button" class="button button-outline" data-action="random">${icon('shuffle', 17)} 今天吃什么</button>
        <button type="button" class="button button-ink" data-action="publish">${icon('plus', 17)} 发布美食</button>
      </div>
    </header>
    ${directory.controls()}
    <div id="dining-directory"></div>
    <section id="community-feed" class="dining-community" aria-labelledby="dining-notes-title" hidden>
      <h2 id="dining-notes-title">同学饭单</h2><div id="post-list" class="post-grid"></div>
    </section>
  </section>`;
}

function savedPage() {
  return `<section class="food-page saved-page" aria-labelledby="saved-title">
    <header class="food-page-heading"><h1 class="page-title" id="saved-title" tabindex="-1">我的收藏</h1></header>
    <div id="saved-directory"></div>
    <div class="post-grid" id="post-list"></div>
  </section>`;
}


function visiblePosts() {
  if (current === 'saved') return posts.filter(post => post.category !== 'delivery' && getReaction(post.id).saved);
  if (directory.scope === 'ranking') return [];
  const nearby = directory.scope === 'nearby';
  const words = directory.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return posts.filter(post => {
    if (post.category === 'delivery' || seedIds.has(post.id) || nearby !== (post.category === 'nearby')) return false;
    const haystack = [post.title, post.location, post.zone, post.description, ...post.tags].join(' ').toLocaleLowerCase();
    return words.every(word => haystack.includes(word));
  }).sort((a, b) => b.createdAt - a.createdAt);
}

function renderContent() {
  const list = route.querySelector('#post-list');
  if (!list) return;
  const directoryMount = route.querySelector('#dining-directory');
  const savedMount = route.querySelector('#saved-directory');
  const focused = document.activeElement;
  const directoryFocused = directoryMount?.contains(focused) || savedMount?.contains(focused);
  const savedRecords = savedMount ? directory.savedResults() : '';
  if (directoryMount) directoryMount.innerHTML = directory.results();
  if (savedMount) savedMount.innerHTML = savedRecords;
  if (directoryFocused && focused.dataset.action && focused.dataset.id) {
    [...route.querySelectorAll('.dining-bookmark')].find((item) => item.dataset.id === focused.dataset.id)?.focus({ preventScroll: true });
  }
  const focus = document.activeElement;
  const wasInList = list.contains(focus);
  const result = visiblePosts();
  const notes = route.querySelector('#community-feed');
  if (notes) notes.hidden = !result.length;
  list.innerHTML = result.length ? result.map(card).join('') : current === 'saved' && !savedRecords
    ? empty('收藏夹还是空的', '收藏食堂、菜品或餐馆，下次从这里快速打开。', 'go-discover', '去找美食', 'bookmark') : '';
  if (wasInList && focus.dataset.action && focus.dataset.id) {
    const matching = [...list.querySelectorAll('[data-id]')].find(button => button.dataset.action === focus.dataset.action && button.dataset.id === focus.dataset.id);
    (matching || list.querySelector('button') || route.querySelector('h1'))?.focus({ preventScroll: true });
  }
}

function renderPage() {
  route.innerHTML = current === 'saved' ? savedPage() : discover();
  site.setActive(current);
  document.title = (current === 'saved' ? '我的收藏' : '发现美食') + ' · 喻山一碗';
  renderContent();
}

function applyRoute() {
  if (location.hash === '#map') {
    location.replace('/');
    return;
  }
  current = location.hash === '#saved' ? 'saved' : 'discover';
  if (current === 'discover') {
    const section = location.hash.slice(1);
    directory.setScope(section === 'nearby' || section === 'ranking' ? section : 'campus');
  }
  renderPage();
}

function onRouteChange() {
  applyRoute();
  route.querySelector('h1')?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  resumeMeal();
}

function setMealUrl(open) {
  const url = new URL(location.href);
  if (open) url.searchParams.set('meal', '1');
  else url.searchParams.delete('meal');
  history.replaceState(history.state, '', url);
}

function resumeMeal() {
  if (current === 'discover' && new URLSearchParams(location.search).get('meal') === '1') {
    dialogs.openRandom();
  }
}

window.addEventListener('hashchange', onRouteChange);

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  const main = document.getElementById('main');
  main.tabIndex = -1;
  main.focus();
});


route.addEventListener('input', event => {
  if (event.target.id === 'food-search' && !event.isComposing) directory.setQuery(event.target.value);
});
route.addEventListener('compositionend', event => {
  if (event.target.id === 'food-search') directory.setQuery(event.target.value);
});
route.addEventListener('change', event => {
  if (event.target.dataset.diningFilter) directory.filter(event.target);
});

const pendingReactions = new Set();
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id, value } = button.dataset;
  try {
    if (action === 'dining-scope') {
      const target = value === 'campus' ? 'discover' : value;
      if (location.hash === `#${target}`) onRouteChange();
      else location.hash = target;
    } else if (directory.handleAction(button.dataset)) {
      event.preventDefault();
      return;
    } else if (action === 'publish') dialogs.openPublish();
    else if (action === 'random') {
      setMealUrl(true);
      dialogs.openRandom();
    }
    else if (action === 'post' || action === 'comment') dialogs.openPost(id, action === 'comment');
    else if (action === 'go-discover') {
      location.hash = 'discover';
    } else if (action === 'save' || action === 'like') {
      const key = action + id;
      if (pendingReactions.has(key)) return;
      pendingReactions.add(key);
      try {
        await react(id, action === 'save' ? 'saved' : 'liked');
      } finally {
        pendingReactions.delete(key);
      }
    }
  } catch (error) {
    toast(error.message ?? '操作失败，请再试一次。');
  }
});

applyRoute();
void directory.load();
resumeMeal();
queue = refreshFeed().catch(() => toast('社区饭单暂时无法加载。'));
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    resumeMeal();
    void directory.load();
    void directory.refreshRanking();
    queue = queue.then(refreshFeed).catch(() => {});
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  queue = queue.then(refreshFeed).catch(() => {});
  void directory.refreshRanking();
});

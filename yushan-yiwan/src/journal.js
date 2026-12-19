import { mountSiteHeader } from './site-header.js';
import { journalRequest, rewardText } from './journal-client.js';
import { emblemSvg } from './journal-emblems.js';
import { completeBar, playReward, rewardSnapshot } from './journal-reward.js';
import { campusDate, foodGroups, levels, mealSlotOptions, mealSlots, pointsFor } from './journal-rules.js';
import { downloadFile, drawPoster, groupMeals, journalCsv, shareCaption } from './journal-poster.js';

const content = document.getElementById('journal-content');
const intro = document.getElementById('journal-intro');
const actions = document.getElementById('journal-actions');
const dialog = document.getElementById('journal-dialog');
const toast = document.getElementById('journal-toast');
const periods = { 7: '最近 7 天', 30: '最近 30 天', all: '全部记录' };
let showDays = '7';
let historyLimit = 14;
let historyQuery = '';
const dayLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
let account;
let profile;
let refreshId = 0;
let posterId = 0;
let toastTimer;
let png;
let shareText;

const site = mountSiteHeader('journal', notify, (user) => {
  if (account?.id !== user?.id) {
    if (dialog.open) dialog.close();
    showDays = '7';
    historyQuery = '';
    historyRulesOpen = false;
    historyLimit = 14;
  }
  account = user;
  void refresh();
});

void site.whenReady().then(() => { if (account === undefined) void refresh(); });

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function notify(message, reward = false) {
  const status = dialog.open && dialog.querySelector('#poster-feedback');
  if (status) {
    status.textContent = message;
    return;
  }
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.classList.toggle('meal-reward', reward);
  toast.textContent = message;
  // 徽章动效由 playReward 统一负责，这里只管 toast，避免两段动画叠在同一元素上
  toastTimer = setTimeout(() => { toast.hidden = true; }, reward ? 4500 : 3200);
}

function urlFor(dish) {
  return '/#canteen/' + encodeURIComponent(dish.hallId) + '/dish/' + encodeURIComponent(dish.dishId);
}

function activeDishLink(dish) {
  return dish.dishId && dish.hallId ? `<a href="${urlFor(dish)}">${escape(dish.name)}</a>` : escape(dish.name);
}

async function refresh() {
  const request = ++refreshId;
  content.setAttribute('aria-busy', 'true');
  if (!account) {
    profile = null;
    actions.replaceChildren();
    intro.textContent = '记下今天吃了什么。';
    content.innerHTML = `<section class="journal-signin">
      <div class="journal-signin-copy"><h2>今天吃了几顿？</h2><p>从菜单记一道菜，也能手动补记。吃过的饭、发现的菜和解锁的称号都在饭卡里。</p>
        <div class="journal-signin-actions"><button type="button" class="journal-button primary" data-journal="login">登录或注册</button>
        <a href="/discover.html#discover">先看看菜单</a></div>
      </div>
      <figure class="journal-guest-art"><img src="/assets/campus-food/wuhan-hot-dry-noodles.jpg" alt="热干面" width="480" height="330">
        <figcaption>热干面 · AI 示意图</figcaption></figure>
    </section>`;
    content.setAttribute('aria-busy', 'false');
    return;
  }
  if (profile?.user !== account.name) {
    profile = null;
    actions.replaceChildren();
    content.innerHTML = '<p class="journal-empty">正在打开饭卡…</p>';
  }

  try {
    const data = await journalRequest('?days=' + showDays);
    if (request !== refreshId) return;
    profile = data;
    render();
  } catch (error) {
    if (request !== refreshId) return;
    content.innerHTML = `<p class="journal-empty">${escape(error.message)} <button class="journal-button" type="button" data-journal="retry">重试</button></p>`;
  } finally {
    if (request === refreshId) content.setAttribute('aria-busy', 'false');
  }
}

function progressCard() {
  const state = profile.stats;
  const level = levels[state.level];
  const next = levels[state.level + 1];
  const progress = next ? state.points - level.points : 1;
  const target = next ? next.points - level.points : 1;
  return `<section class="journal-level" aria-labelledby="current-level">
    <div class="journal-level-title">
      <div><p class="journal-level-kicker">我的称号 <span>等级 ${state.level + 1}</span></p>
        <h2 id="current-level">${level.title}</h2><p class="journal-points"><strong>${state.points}</strong> 积分</p></div>
      <div class="level-emblem" style="--level-ink:${level.color}" aria-hidden="true">${emblemSvg(state.level)}</div>
    </div>
    <div class="journal-level-track">
      <progress aria-label="距离下一级的积分进度" value="${progress}" max="${target}"></progress>
      <p>${next ? `再得 <strong>${next.points - state.points} 分</strong>，解锁「${next.title}」` : '已解锁最高称号'}</p>
    </div>
  </section>`;
}

function todayCard() {
  const logged = new Map();
  for (const { date, slot } of profile.entries) {
    if (date === profile.today) logged.set(slot, (logged.get(slot) || 0) + 1);
  }
  return `<section class="journal-sheet journal-today" aria-labelledby="today-title">
    <header class="journal-section-head">
      <div><h2 id="today-title">今日四餐</h2><p>${escape(dayLabel.format(new Date(profile.today + 'T00:00:00Z')))}</p></div>
      <div class="today-count"><strong>${profile.stats.today}</strong> 顿</div>
    </header>
    <div class="today-slots">${Object.entries(mealSlots).map(([slot, label]) => {
      const count = logged.get(slot);
      return `<button type="button" class="today-slot${count ? ' is-logged' : ''}" data-journal="manual" data-slot="${slot}"
          aria-label="${count ? `${label}有 ${count} 道，添加菜品` : `记${label}`}">
        <span><strong>${label}</strong><small>${count ? `已记 ${count} 道` : '添加菜品'}</small></span><span aria-hidden="true">+</span>
      </button>`;
    }).join('')}</div>
  </section>`;
}

function dailyStats() {
  const stats = profile.stats;
  return `<dl class="journal-stats">
    ${[['累计用餐', stats.meals, '顿'], ['吃过的种类', stats.categories, '类'], ['标记的发现', stats.discoveries, '道']]
      .map(([label, value, unit]) => `<div><dt>${label}</dt><dd><strong>${value}</strong><span>${unit}</span></dd></div>`).join('')}
  </dl>`;
}

function searchable(text) {
  return text.normalize('NFKC').toLowerCase().trim();
}

function historyRows() {
  const query = searchable(historyQuery).split(/\s+/).filter(Boolean);
  const entries = profile.entries.filter((entry) => {
    if (!query.length) return true;
    const text = searchable([entry.name, entry.place, entry.category, mealSlots[entry.slot], entry.date].join(' '));
    return query.every((word) => text.includes(word));
  });
  const meals = groupMeals(entries);
  const days = new Map();
  for (const meal of meals) {
    if (!days.has(meal.date)) days.set(meal.date, []);
    days.get(meal.date).push(meal);
  }
  const body = [...days].slice(0, historyLimit).map(([date, dayMeals]) => `
    <div class="journal-day">
      <div class="journal-day-head">
        <h3><time datetime="${date}">${date === profile.today ? '今天' : dayLabel.format(new Date(date + 'T00:00:00Z'))}</time></h3>
        <span>${dayMeals.length} 顿</span>
      </div>
      ${dayMeals.map(({ slot, dishes }) => `<div class="journal-meal"><span>${mealSlots[slot]}</span>
        <ul>${dishes.map((dish) => `<li><div><strong>${activeDishLink(dish)}</strong>
          <small>${escape([dish.place, dish.category].filter(Boolean).join(' · '))}</small></div>
          <button class="journal-link" type="button" data-journal="edit" data-id="${dish.id}" aria-label="编辑${escape(dish.name)}的记录">编辑</button></li>`).join('')}</ul>
      </div>`).join('')}
    </div>`).join('');
  const empty = query.length ? '<p class="journal-empty">没有匹配的记录。试试更短的关键词，或扩大日期范围。</p>'
    : '<div class="journal-history-empty"><p>这段时间还没有记录</p><a href="/discover.html#discover">去菜单里找吃过的菜</a></div>';
  const more = days.size > historyLimit ? '<button type="button" class="journal-button" data-journal="more">显示更早的记录</button>' : '';
  return `<p class="history-summary" role="status">${days.size} 天 · ${meals.length} 顿 · ${entries.length} 道菜</p>${body || empty}${more}`;
}

function mealHistory() {
  return `<section class="journal-sheet journal-history" aria-labelledby="history-title">
    <header class="journal-section-head"><h2 id="history-title">用餐记录</h2>
      <div class="journal-periods" aria-label="记录日期范围">
        ${Object.entries(periods).map(([value, label]) =>
          `<button type="button" data-journal="period" data-days="${value}" aria-pressed="${showDays === value}">${label}</button>`).join('')}
      </div>
    </header>
    <label class="journal-search"><span class="screen-reader">搜索用餐记录</span><input type="search" value="${escape(historyQuery)}" placeholder="搜菜名、地点或餐段"></label>
    <div id="history-rows">${historyRows()}</div>
  </section>`;
}

function titleBook() {
  const stats = profile.stats;
  const points = [
    ['记录一顿', stats.meals, pointsFor.meal],
    ['首次吃到新种类', stats.categories, pointsFor.category],
    ['首次标记新菜', stats.discoveries, pointsFor.discovery],
  ];
  return `<section class="journal-sheet journal-titlebook" aria-labelledby="titles-title">
    <header class="journal-section-head"><h2 id="titles-title">称号册</h2></header>
    <ol class="journal-titles">${levels.map((level, index) => `
      <li class="${index <= stats.level ? 'earned' : ''}" ${index === stats.level ? 'aria-current="true"' : ''}>
        ${emblemSvg(index, { size: 40, locked: index > stats.level })}
        <span>${level.title}</span><small>${index === stats.level ? '当前称号' : index < stats.level ? '已解锁' : level.points + ' 分'}</small>
      </li>`).join('')}</ol>
    <details class="journal-how"${historyRulesOpen ? ' open' : ''}><summary>积分怎么算</summary>
      <ul>${points.map(([label, count, rate]) => `<li><span>${label} +${rate}</span><strong>${count * rate} 分</strong></li>`).join('')}</ul>
      <p>同一天同一餐段只算一顿。「其他」种类只计用餐。</p>
    </details>
  </section>`;
}

function activityAside() {
  const groups = profile.stats.groups;
  const largest = groups[0]?.total;
  return `<aside class="journal-side">
    ${titleBook()}
    <section class="journal-sheet" aria-labelledby="group-title">
      <header class="journal-section-head"><h2 id="group-title">口味分布</h2></header>
      ${groups.length ? `<ul class="journal-groups">${groups.map(({ category, total }) =>
        `<li><span>${escape(category)}</span><span>${total} 道</span><meter min="0" max="${largest}" value="${total}" aria-label="${escape(category)}的记录数">${total}</meter></li>`).join('')}</ul>`
        : '<p class="journal-empty">记下第一道菜后，这里会显示你常吃的种类。</p>'}
    </section>
    <section class="journal-sheet" aria-labelledby="finds-title">
      <header class="journal-section-head"><h2 id="finds-title">最近发现</h2><a href="/discover.html#discover">去找新菜</a></header>
      ${profile.discoveries.length ? `<ul class="journal-finds">${profile.discoveries.map((dish) =>
        `<li>${activeDishLink(dish)}</li>`).join('')}</ul>` : '<p class="journal-empty">从菜品详情标记一道新菜，就能获得发现积分。</p>'}
    </section>
  </aside>`;
}

let historyRulesOpen = false;
function render() {
  historyRulesOpen = content.querySelector('.journal-how')?.open ?? historyRulesOpen;
  intro.textContent = profile.user + '的用餐记录';
  actions.innerHTML = '<button class="journal-button secondary" type="button" data-journal="poster">生成海报</button><button class="journal-button primary" type="button" data-journal="manual">记一顿</button>';
  content.innerHTML = `<div class="journal-top">${progressCard()}${todayCard()}</div>
    ${dailyStats()}<div class="journal-columns">${mealHistory()}${activityAside()}</div>`;
}

function openDialog(title, body, wide = false) {
  dialog.classList.toggle('poster-dialog', wide);
  dialog.innerHTML = `<div class="site-account-panel">
    <div class="site-account-heading"><h2 id="journal-dialog-title">${title}</h2>
      <button type="button" class="site-account-close" aria-label="关闭" data-journal="close">×</button></div>
    ${body}
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function openManual(slot, entry = null) {
  const today = profile?.today || campusDate();
  const title = entry ? '编辑用餐记录' : slot ? '记' + mealSlots[slot] : '记一顿';
  openDialog(title, `<form class="site-account-form journal-form" id="manual-meal" ${entry ? `data-entry="${entry.id}"` : ''}>
    ${entry?.dishId ? `<div class="journal-edit-preview"><strong>${escape(entry.name)}</strong><small>${escape([entry.place, entry.category].filter(Boolean).join(' · '))}</small></div>` : `
    <label>吃了什么<input required name="name" maxlength="80" value="${escape(entry?.name)}" placeholder="例如 牛肉水饺"></label>
    <label>地点（可选）<input name="place" maxlength="60" value="${escape(entry?.place)}" placeholder="例如 东三 4 号窗口"></label>
    <label>种类<select name="category" required><option value="">选一种菜</option>
      ${foodGroups.map((group) => `<option${group === entry?.category ? ' selected' : ''}>${group}</option>`).join('')}</select></label>`}
    <div class="journal-form-row">
      <label>日期<input name="date" type="date" value="${entry?.date || today}" min="2000-01-01" max="${today}" required></label>
      <label>哪一顿<select name="slot">${mealSlotOptions(entry?.slot || slot)}</select></label>
    </div>
    <p class="site-account-error" role="alert" hidden></p>
    <div class="journal-form-actions">
      ${entry ? `<button type="button" class="journal-link" data-journal="undo" data-id="${entry.id}">移除记录</button>` : '<a href="/discover.html#discover">去菜单里找菜</a>'}
      <button type="submit" class="journal-button primary">${entry ? '保存修改' : '保存到饭卡'}</button>
    </div>
  </form>`);
  dialog.querySelector(entry?.dishId ? '[name="date"]' : '[name="name"]').focus();
}

function openPoster() {
  openDialog('生成饭卡海报', `<div class="poster-layout">
    <div class="poster-preview"><canvas id="meal-poster" role="img" aria-label="饭卡海报预览" hidden></canvas></div>
    <div class="poster-controls">
      <div class="poster-tools">
        <label>统计区间<select id="poster-range"><option value="7">最近 7 天</option><option value="30">最近 30 天</option></select></label>
        <label><input type="checkbox" id="poster-name"> 显示昵称</label>
      </div>
      <p id="poster-summary" role="status"></p>
      <div class="poster-actions">
        <button type="button" class="journal-button primary" data-journal="download" disabled>下载海报</button>
        <button type="button" class="journal-button" data-journal="share" disabled>分享</button>
        <button type="button" class="journal-button" data-journal="csv">导出全部 CSV</button>
      </div><p id="poster-feedback" role="status"></p>
    </div>
  </div>`, true);
  void refreshPoster();
}

async function refreshPoster() {
  const request = ++posterId;
  const canvas = dialog.querySelector('#meal-poster');
  const summary = dialog.querySelector('#poster-summary');
  const buttons = dialog.querySelectorAll('[data-journal="download"], [data-journal="share"]');
  const range = dialog.querySelector('#poster-range').value;
  const includeName = dialog.querySelector('#poster-name').checked;
  buttons.forEach((button) => { button.disabled = true; });
  png = null;
  summary.textContent = '正在生成预览…';
  try {
    const data = await journalRequest('?days=' + range);
    if (request !== posterId || !canvas.isConnected || !dialog.open) return;
    canvas.hidden = !data.entries.length;
    if (!data.entries.length) {
      summary.textContent = '这段时间还没有用餐记录。';
      return;
    }
    const brandMark = new Image();
    brandMark.src = '/assets/mark.svg';
    await brandMark.decode().catch(() => {});
    if (request !== posterId || !canvas.isConnected || !dialog.open) return;
    const title = periods[range];
    shareText = shareCaption(title, data.entries);
    drawPoster(canvas, { entries: data.entries, title,
      level: levels[data.stats.level].title, name: includeName ? data.user : '', brandMark });
    const rendered = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (request !== posterId || !canvas.isConnected || !dialog.open) return;
    png = rendered;
    if (!png) throw new Error('海报生成失败，请重新选择统计区间。');
    summary.textContent = `${title} · ${groupMeals(data.entries).length} 顿 · ${data.entries.length} 道菜`;
    buttons.forEach((button) => { button.disabled = false; });
  } catch (error) {
    if (request !== posterId || !canvas.isConnected || !dialog.open) return;
    canvas.hidden = true;
    summary.textContent = error.message;
  }
}

async function sharePoster() {
  const file = new File([png], '我的喻园饭卡.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text: shareText, title: '我的喻园饭卡' });
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(shareText);
    notify('已复制用餐摘要。海报图片可单独下载。');
  } else {
    downloadFile(new Blob([shareText], { type: 'text/plain' }), '我的用餐摘要.txt');
    notify('已下载可分享的文字摘要。');
  }
}

async function submitManual(form) {
  const button = form.querySelector('[type="submit"]');
  const error = form.querySelector('[role="alert"]');
  if (button.disabled) return;
  button.disabled = true;
  error.hidden = true;
  try {
    const id = form.dataset.entry;
    const fields = Object.fromEntries(new FormData(form));
    const result = await journalRequest(id ? 'edit' : 'log', id ? { ...fields, id } : fields);
    if (!form.isConnected) return;
    // 刷新会整块重渲染称号卡，所以先记下旧值，重渲染后再从旧值播到新值
    const before = rewardSnapshot();
    dialog.close();
    if (result.leveledUp) await completeBar(before);
    await refresh();
    const message = id ? rewardText(result, '已更新记录', '记录没有改动') : rewardText(result, '已记入饭卡', '这顿已经记过这道菜');
    notify(message, result.leveledUp);
    if (result.changed) playReward({ before, earned: result.earned, leveledUp: result.leveledUp });
    const focus = id ? content.querySelector(`[data-journal="edit"][data-id="${id}"]`) || content.querySelector('.journal-search input')
      : actions.querySelector('[data-journal="manual"]');
    focus?.focus({ preventScroll: true });
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

async function journalAction(button) {
  const action = button.dataset.journal;
  if (action === 'login') return site.requireUser(() => {});
  if (action === 'retry') return refresh();
  if (action === 'close') { dialog.close(); return; }
  if (action === 'manual') { openManual(button.dataset.slot); return; }
  if (action === 'edit') {
    const entry = profile?.entries.find(({ id }) => id === button.dataset.id);
    if (entry) openManual(undefined, entry);
    return;
  }
  if (action === 'poster') { openPoster(); return; }
  if (action === 'download' && png) { downloadFile(png, '我的喻园饭卡.png'); return; }
  if (action === 'share' && png) { await sharePoster(); return; }
  if (action === 'csv') {
    button.disabled = true;
    try {
      const data = await journalRequest('?days=all');
      if (!dialog.open || !button.isConnected) return;
      if (!data.entries.length) { notify('还没有可导出的用餐记录。'); return; }
      downloadFile(journalCsv(data.entries), '我的用餐记录.csv');
      notify('已导出全部用餐记录。');
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (action === 'period') {
    showDays = button.dataset.days;
    historyLimit = 14;
    await refresh();
    content.querySelector('.journal-periods [aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }
  if (action === 'more') {
    const oldLimit = historyLimit;
    historyLimit += 14;
    document.getElementById('history-rows').innerHTML = historyRows();
    const day = content.querySelectorAll('.journal-day')[oldLimit];
    day?.setAttribute('tabindex', '-1');
    day?.focus();
    return;
  }
  if (action === 'undo') {
    const entry = profile?.entries.find(({ id }) => id === button.dataset.id);
    if (!entry) return;
    openDialog('移除这道菜？', `<p>${escape(entry.name)} · ${escape(entry.date)} ${mealSlots[entry.slot]}</p>
      <div class="journal-form-actions"><button class="journal-button" type="button" data-journal="edit" data-id="${entry.id}">返回编辑</button>
      <button class="journal-button primary" type="button" data-journal="confirm-undo" data-id="${entry.id}">移除记录</button></div>
      <p class="site-account-error" role="alert" hidden></p>`);
    return;
  }
  if (action === 'confirm-undo') {
    button.disabled = true;
    try {
      await journalRequest('undo', { id: button.dataset.id });
      dialog.close();
      await refresh();
      notify('已移除这道菜，用餐统计已更新。');
      content.querySelector('.journal-search input')?.focus({ preventScroll: true });
    } catch (failure) {
      const error = dialog.querySelector('[role="alert"]');
      if (error) { error.textContent = failure.message; error.hidden = false; }
    } finally {
      button.disabled = false;
    }
  }
}

document.addEventListener('click', (event) => {
  if (event.target === dialog) { dialog.close(); return; }
  const button = event.target.closest('[data-journal]');
  if (button) void journalAction(button).catch((error) => {
    if (error.name !== 'AbortError') notify(error.message || '操作失败，请重试。');
  });
});
dialog.addEventListener('change', (event) => {
  if (['poster-range', 'poster-name'].includes(event.target.id)) void refreshPoster();
});
dialog.addEventListener('submit', (event) => {
  if (event.target.id !== 'manual-meal') return;
  event.preventDefault();
  void submitManual(event.target);
});
dialog.addEventListener('close', () => { posterId++; png = null; });

function filterHistory(event) {
  if (!event.target.matches('.journal-search input') || event.isComposing || !profile) return;
  historyQuery = event.target.value;
  historyLimit = 14;
  document.getElementById('history-rows').innerHTML = historyRows();
}

content.addEventListener('input', filterHistory);
content.addEventListener('compositionend', filterHistory);

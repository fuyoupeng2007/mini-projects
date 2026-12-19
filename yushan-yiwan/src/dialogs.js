import { dishLocation, fitsMealBudget, isMealDish, mealBudgetOptions, mealPriceNote, menuPrice, dishPicture } from './menu-data.js';
import { readFavorites, toggleFavorite, updateFavoriteButtons, watchFavorites } from './favorites.js';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const ratingLabel = (value) => Number.isFinite(Number(value)) && Number(value) > 0
  ? Number(value).toFixed(1)
  : '待评分';

const priceLabel = (value) => `¥${Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;

const formatDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });

function photoUrl(photo) {
  if (!photo) return '';
  if (/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(photo ?? '')) return photo;
  try {
    const url = new URL(photo, window.location.href);
    if (url.origin === window.location.origin && /^https?:$/.test(url.protocol)) return url.href;
  } catch {
    return '';
  }
  return '';
}

async function compressPhoto(file) {
  if (file.size > 15 * 1024 * 1024) throw new Error('照片太大了，请选择 15 MB 以内的图片。');
  if (!/^image\/(?:jpeg|png|webp|gif|avif)$/.test(file.type)) {
    throw new Error('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。');
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = objectUrl;
    await image.decode();
    const limit = 300 * 1024;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const initialScale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));

    for (const size of [1, 0.8, 0.6]) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * initialScale * size));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * initialScale * size));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.85, 0.72, 0.58]) {
        const result = canvas.toDataURL('image/jpeg', quality);
        if (result !== 'data:,' && result.length <= limit) return result;
      }
    }

    throw new Error();
  } catch {
    throw new Error('这张照片无法处理，请尝试另一张。');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function createDialogs({
  icon, categories, zones, getPost, getReaction, onReact, onComment, onPublish,
  onToast, getNickname, rememberNickname, menuSource, onRandomClose,
}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'food-dialog';
  dialog.setAttribute('aria-labelledby', 'food-dialog-title');
  document.body.append(dialog);

  const foodCategories = categories.filter(({ id }) => id !== 'all');
  const categoryOptions = foodCategories.map(({ id, name }) => (
    `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`
  )).join('');
  const zoneOptions = zones.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let currentView = '';
  let postId = '';
  let returnFocus;
  let shuffleTimer;
  let startOnBackdrop = false;
  watchFavorites(() => {
    if (dialog.open && currentView === 'random') updateFavoriteButtons(dialog, readFavorites());
  });

  function close() {
    window.clearTimeout(shuffleTimer);
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    window.clearTimeout(shuffleTimer);
    if (currentView === 'random') onRandomClose();
    currentView = '';
    postId = '';
    dialog.replaceChildren();
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = undefined;
  });

  dialog.addEventListener('pointerdown', (event) => {
    startOnBackdrop = event.target === dialog;
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && startOnBackdrop) close();
  });

  function show(view, { title, label = '', content }) {
    window.clearTimeout(shuffleTimer);
    currentView = view;
    dialog.dataset.view = view;
    dialog.innerHTML = `
      <section class="fd-frame">
        <header class="fd-heading">
          <div>
            ${label ? `<p class="fd-heading-label">${escapeHtml(label)}</p>` : ''}
            <h2 id="food-dialog-title">${escapeHtml(title)}</h2>
          </div>
          <button type="button" class="fd-close" aria-label="关闭弹窗">${icon('x', 21)}</button>
        </header>
        ${content}
      </section>`;

    dialog.querySelector('.fd-close').addEventListener('click', close);
    if (!dialog.open) {
      returnFocus = document.activeElement;
      dialog.showModal();
    } else {
      dialog.querySelector('.fd-close').focus({ preventScroll: true });
    }
    dialog.scrollTop = 0;
  }

  function imageMarkup(post, className = 'fd-post-photo') {
    const src = photoUrl(post.photo);
    return src
      ? `<img class="${className}" src="${escapeHtml(src)}" alt="${escapeHtml(post.title)}">`
      : `<div class="${className} fd-photo-placeholder" aria-hidden="true">${icon('utensils', 36)}</div>`;
  }

  function avatar(person) {
    const color = /^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(person.color) ? person.color : '#f0d290';
    return `<span class="fd-avatar" style="--avatar-color:${color}" aria-hidden="true">${escapeHtml(person.avatar || person.author?.slice(0, 1) || '同')}</span>`;
  }

  function setStatus(element, message, error = false) {
    element.textContent = message;
    element.classList.toggle('is-error', error);
  }

  function postContext(post) {
    return [post.zone, post.location].filter(Boolean).join(' · ');
  }

  function updateReactions(post) {
    const reaction = getReaction(post.id) ?? {};
    const like = dialog.querySelector('[data-fd-reaction="liked"]');
    const save = dialog.querySelector('[data-fd-reaction="saved"]');
    like.setAttribute('aria-pressed', Boolean(reaction.liked));
    like.textContent = '';
    like.insertAdjacentHTML('afterbegin', `${icon('heart', 18)} <span>${Number(post.likes || 0)} 点赞</span>`);
    save.setAttribute('aria-pressed', Boolean(reaction.saved));
    save.textContent = '';
    save.insertAdjacentHTML('afterbegin', `${icon('bookmark', 18)} <span>${reaction.saved ? '已收藏' : '想吃'}</span>`);
  }

  function updateComments(post) {
    const comments = post.comments ?? [];
    dialog.querySelector('#fd-comments-title').textContent = `同学评论（${comments.length}）`;
    dialog.querySelector('.fd-comments').innerHTML = comments.length
      ? comments.map((comment) => `
        <li class="fd-comment">
          ${avatar(comment)}
          <div>
            <div class="fd-comment-author">
              <strong>${escapeHtml(comment.author)}</strong>
              ${Number.isFinite(Number(comment.createdAt)) && Number(comment.createdAt) > 0 ? `<time>${formatDate.format(Number(comment.createdAt))}</time>` : ''}
            </div>
            <p>${escapeHtml(comment.text)}</p>
          </div>
        </li>`).join('')
      : '<li class="fd-empty">还没有评论。吃过这道菜？说说你的感受。</li>';
  }

  function openPost(id, focusComment = false) {
    const post = getPost(id);
    if (!post) return;
    postId = id;
    show('post', {
      title: post.title,
      label: foodCategories.find(({ id: categoryId }) => categoryId === post.category)?.name,
      content: `
        ${imageMarkup(post)}
        <div class="fd-content fd-detail">
          <div class="fd-facts">
            <strong class="fd-price">${priceLabel(post.price)}</strong>
            <span class="fd-rating">${icon('star', 17)} ${ratingLabel(post.rating)}</span>
            <span class="fd-location">${icon('mapPin', 17)} ${escapeHtml(postContext(post))}</span>
          </div>
          <div class="fd-byline">${avatar(post)} <strong>${escapeHtml(post.author)}</strong></div>
          <p class="fd-description">${escapeHtml(post.description)}</p>
          ${post.tags?.length ? `<ul class="fd-tags">${post.tags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join('')}</ul>` : ''}
          <div class="fd-actions">
            <button class="fd-button fd-secondary" type="button" data-fd-reaction="liked"></button>
            <button class="fd-button fd-secondary" type="button" data-fd-reaction="saved"></button>
          </div>
          <p class="fd-status" id="fd-reaction-status" role="status"></p>
          <section class="fd-comments-section" aria-labelledby="fd-comments-title">
            <h3 id="fd-comments-title"></h3>
            <ul class="fd-comments"></ul>
            <form class="fd-comment-form">
              <label>昵称 <span class="fd-optional">选填</span><input name="author" maxlength="24" autocomplete="nickname" value="${escapeHtml(getNickname())}" placeholder="喻园同学"></label>
              <label for="fd-comment-text">写评论</label>
              <textarea id="fd-comment-text" name="comment" required maxlength="240" rows="2" placeholder="味道、分量、排队时间……"></textarea>
              <div class="fd-form-end">
                <p class="fd-status" id="fd-comment-status" role="status"></p>
                <button class="fd-button fd-primary" type="submit">${icon('send', 17)} 发送评论</button>
              </div>
            </form>
          </section>
        </div>`,
    });
    updateReactions(post);
    updateComments(post);

    const status = dialog.querySelector('#fd-reaction-status');
    for (const button of dialog.querySelectorAll('[data-fd-reaction]')) {
      button.addEventListener('click', async () => {
        button.disabled = true;
        setStatus(status, '');
        try {
          await onReact(id, button.dataset.fdReaction);
          if (button.isConnected) updateReactions(getPost(id));
        } catch {
          setStatus(status, '暂时无法保存操作，请再试一次。', true);
        } finally {
          button.disabled = false;
        }
      });
    }

    const form = dialog.querySelector('.fd-comment-form');
    const text = form.elements.comment;
    const author = form.elements.author;
    const send = form.querySelector('[type="submit"]');
    const commentStatus = form.querySelector('#fd-comment-status');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      if (!text.value.trim()) {
        setStatus(commentStatus, '写点内容再发送吧。', true);
        text.focus();
        return;
      }
      text.readOnly = true;
      author.readOnly = true;
      send.disabled = true;
      setStatus(commentStatus, '正在发送…');
      try {
        await onComment(id, text.value.trim(), author.value.trim());
        rememberNickname(author.value);
        text.value = '';
        if (form.isConnected) updateComments(getPost(id));
        setStatus(commentStatus, '评论已发布。');
      } catch {
        setStatus(commentStatus, '评论发送失败，请再试一次。', true);
      } finally {
        text.readOnly = false;
        author.readOnly = false;
        send.disabled = false;
      }
    });

    if (focusComment) text.focus();
  }

  function openPublish() {
    show('publish', {
      title: '发一条探店',
      content: `
        <form class="fd-content fd-publish">
          <div class="fd-upload">
            <label class="fd-upload-label" for="fd-photo">
              <span class="fd-upload-symbol">${icon('camera', 27)}</span>
              <strong class="fd-upload-title">上传美食照片</strong>
              <span class="fd-upload-hint">JPG、PNG、WebP 等，最大 15 MB</span>
            </label>
            <input id="fd-photo" class="fd-file" type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" required aria-describedby="fd-photo-status">
            <p id="fd-photo-status" class="fd-status" role="status"></p>
          </div>
          <div class="fd-form-grid">
            <label class="fd-span">菜名<input name="title" maxlength="40" required placeholder="例：番茄牛腩饭"></label>
            <label>分类<select name="category" required><option value="" disabled selected>选择分类</option>${categoryOptions}</select></label>
            <label>区域<select name="zone" required><option value="" disabled selected>选择区域</option>${zoneOptions}</select></label>
            <label>食堂、餐馆或外卖店<input name="location" maxlength="70" required placeholder="例：喻园食堂一楼 · 2 号窗口"></label>
            <label>价格（元）<input name="price" type="number" inputmode="decimal" min="0" max="9999" step="0.01" required placeholder="15"></label>
            <label class="fd-span">味道怎么样？<textarea name="description" rows="3" maxlength="480" required placeholder="哪道值得点？什么时候去排队短？"></textarea></label>
            <label>标签 <span class="fd-optional">选填</span><input name="tags" maxlength="60" placeholder="例：微辣、分量足"></label>
            <label>昵称 <span class="fd-optional">选填</span><input name="author" maxlength="24" autocomplete="nickname" value="${escapeHtml(getNickname())}" placeholder="喻园同学"></label>
          </div>
          <fieldset class="fd-rating-field">
            <legend>我的评分</legend>
            <div class="fd-score-options">
              ${[1, 2, 3, 4, 5].map((score) => `
                <label><input type="radio" name="rating" value="${score}" ${score === 4 ? 'checked' : ''} aria-label="${score} 星">
                <span>${icon('star', 15)} ${score}</span></label>`).join('')}
            </div>
          </fieldset>
          <div class="fd-form-end">
            <p class="fd-status" role="status"></p>
            <button class="fd-button fd-primary" type="submit">${icon('plus', 18)} 发布探店</button>
          </div>
        </form>`,
    });

    const form = dialog.querySelector('.fd-publish');
    const file = form.elements.photo;
    const uploadLabel = form.querySelector('.fd-upload-label');
    const uploadStatus = form.querySelector('#fd-photo-status');
    const submitStatus = form.querySelector('.fd-form-end .fd-status');
    const publish = form.querySelector('[type="submit"]');
    let photo = '';
    let selection = 0;

    file.addEventListener('change', async () => {
      const version = ++selection;
      photo = '';
      uploadLabel.querySelector('.fd-upload-preview')?.remove();
      uploadLabel.classList.remove('has-photo');
      const chosenFile = file.files?.[0];
      if (!chosenFile) {
        setStatus(uploadStatus, '');
        publish.disabled = false;
        return;
      }
      setStatus(uploadStatus, '正在处理照片…');
      publish.disabled = true;
      try {
        const compressed = await compressPhoto(chosenFile);
        if (version !== selection) return;
        photo = compressed;
        uploadLabel.classList.add('has-photo');
        const thumbnail = document.createElement('img');
        thumbnail.className = 'fd-upload-preview';
        thumbnail.alt = '待发布的美食照片';
        thumbnail.src = photo;
        uploadLabel.prepend(thumbnail);
        setStatus(uploadStatus, '照片已添加，点击图片可以更换。');
      } catch (error) {
        if (version !== selection) return;
        file.value = '';
        setStatus(uploadStatus, error.message, true);
      } finally {
        if (version === selection) publish.disabled = false;
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (publish.disabled) return;
      const fields = new FormData(form);
      const title = fields.get('title').trim();
      const location = fields.get('location').trim();
      const description = fields.get('description').trim();
      if (!title || !location || !description || !photo) {
        setStatus(submitStatus, '请填写菜名、地点和口味体验，并上传一张照片。', true);
        return;
      }
      const tagValues = fields.get('tags').split(/[,，、\s]+/).map((tag) => tag.replace(/^#/, '')).filter(Boolean);
      const tags = [...new Set(tagValues)];
      if (tags.length > 5 || tags.some((tag) => tag.length > 16)) {
        setStatus(submitStatus, '最多添加 5 个标签，每个不超过 16 个字符。', true);
        form.elements.tags.focus();
        return;
      }
      const post = {
        title,
        author: fields.get('author').trim(),
        category: fields.get('category'),
        zone: fields.get('zone'),
        location,
        price: Number(fields.get('price')),
        description,
        photo,
        tags,
        rating: Number(fields.get('rating')),
      };

      for (const field of form.elements) field.disabled = true;
      setStatus(submitStatus, '正在发布…');
      try {
        await onPublish(post);
        if (form.isConnected) close();
        onToast('探店已发布');
      } catch {
        setStatus(submitStatus, '暂时无法发布，内容仍在，稍后可以重试。', true);
      } finally {
        for (const field of form.elements) field.disabled = false;
      }
    });
  }

  function openRandom() {
    if (dialog.open && currentView === 'random') return;
    const pageSize = 24;
    const storageKey = 'hust-food-meal-draw';
    const defaults = { zone: '', hall: '', category: '', budget: '', includeSnacks: false, limit: pageSize, choiceId: '' };
    let savedState;
    try {
      savedState = JSON.parse(sessionStorage.getItem(storageKey));
    } catch {
      savedState = null;
    }
    const state = { ...defaults, ...savedState, drawing: false };
    if (!Number.isSafeInteger(state.limit) || state.limit < pageSize) state.limit = pageSize;
    let restoreResult = Boolean(state.choiceId);
    let dishes = [];
    let halls = [];
    let hallsById = new Map();
    let categoryNames = [];
    let menuState = 'pending';
    let filtered = [];
    let choice = null;

    function saveState() {
      const { zone, hall, category, budget, includeSnacks, limit, choiceId } = state;
      try {
        sessionStorage.setItem(storageKey, JSON.stringify({ zone, hall, category, budget, includeSnacks, limit, choiceId }));
      } catch {
        // Drawing stays available when session storage is disabled.
      }
    }

    show('random', {
      title: '喻园饭签',
      content: `
        <div class="fd-content fd-random">
          <form class="fd-random-form" aria-label="筛选菜品">
            <fieldset class="fd-random-zones">
              <legend>地点</legend>
              <div>${[['', '全部'], ['东', '东区'], ['中', '中区'], ['西', '西区']].map(([value, label]) => `<button type="button" data-random-zone="${value}" aria-pressed="${value === ''}">${label}</button>`).join('')}</div>
            </fieldset>
            <div class="fd-random-selects">
              <label>食堂<select name="hall"><option value="">全部食堂</option></select></label>
              <label>食物种类<select name="category"><option value="">全部品类</option></select></label>
              <label>预算上限<select name="budget" aria-describedby="meal-budget-note">${mealBudgetOptions()}</select></label>
            </div>
            <button type="button" class="fd-random-clear">清空筛选</button>
            <label class="fd-random-extra"><input type="checkbox" name="includeSnacks"> 加入饮品、小食和配菜</label>
            <p class="fd-random-budget-note" id="meal-budget-note" hidden>预算按可估算的总价筛选，实际价格以窗口为准。</p>
          </form>
          <div class="fd-random-result" aria-live="polite" hidden></div>
          <div class="fd-random-summary">
            <p class="fd-random-count" role="status" aria-live="polite">正在载入完整菜单…</p>
            <span class="fd-random-shown"></span>
          </div>
          <div class="fd-random-grid"></div>
          <div class="fd-random-more"></div>
        </div>
        <footer class="fd-random-drawbar">
          <button type="button" class="fd-button fd-primary" disabled>${icon('shuffle', 19)} 抽一签</button>
        </footer>`,
    });

    const form = dialog.querySelector('.fd-random-form');
    const result = dialog.querySelector('.fd-random-result');
    const count = dialog.querySelector('.fd-random-count');
    const shown = dialog.querySelector('.fd-random-shown');
    const grid = dialog.querySelector('.fd-random-grid');
    const more = dialog.querySelector('.fd-random-more');
    const clear = dialog.querySelector('.fd-random-clear');
    const drawButton = dialog.querySelector('.fd-random-drawbar button');

    function dishHref(entry) {
      return `/?from=meal#canteen/${encodeURIComponent(entry.hallId)}/dish/${encodeURIComponent(entry.id)}`;
    }

    function routeHref(entry) {
      return `/#route/${encodeURIComponent(entry.hallId)}`;
    }

    function locationLabel(entry) {
      return dishLocation(entry, hallsById.get(entry.hallId)?.name);
    }

    function photoMarkup(entry) {
      const picture = dishPicture(entry);
      return picture ? `<a class="fd-meal-thumb" href="${dishHref(entry)}" aria-label="查看${escapeHtml(entry.name)}"><img src="${escapeHtml(picture.src)}" alt="" width="144" height="112" loading="lazy" decoding="async"><span class="picture-credit">${picture.label}</span></a>` : '';
    }

    function dishCard(entry) {
      const price = menuPrice(entry);
      const priceNote = mealPriceNote(entry);
      const picked = choice?.id === entry.id;
      return `<article class="fd-dish-card${picked ? ' is-picked' : ''}" data-dish-card="${escapeHtml(entry.id)}">
        ${photoMarkup(entry)}
        <div class="fd-dish-body">
          <h3><a href="${dishHref(entry)}">${escapeHtml(entry.name)}</a></h3>
          <p class="fd-dish-location">${escapeHtml(locationLabel(entry))}</p>
          <strong class="fd-dish-price${price === '价格待核' ? ' is-unknown' : ''}">${escapeHtml(price)}</strong>
          ${priceNote ? `<p class="fd-dish-location">${escapeHtml(priceNote)}</p>` : ''}
        </div>
      </article>`;
    }

    function renderChoice() {
      if (state.drawing) return;
      result.hidden = !choice;
      if (!choice) {
        result.replaceChildren();
        return;
      }
      const price = menuPrice(choice);
      const priceNote = mealPriceNote(choice);
      result.innerHTML = `<article class="fd-random-choice">
        <p class="fd-pick-stamp" aria-hidden="true"><span>饭签<br>抽中</span></p>
        ${photoMarkup(choice)}
        <div>
          <p class="fd-pick-label">饭签抽中</p>
          <h3 tabindex="-1">${escapeHtml(choice.name)}</h3>
          <p>${escapeHtml([choice.category, locationLabel(choice)].filter(Boolean).join(' · '))}</p>
          <strong class="fd-price${price === '价格待核' ? ' is-unknown' : ''}">${escapeHtml(price)}</strong>
          ${priceNote ? `<p>${escapeHtml(priceNote)}</p>` : ''}
          <div class="fd-choice-actions">
            <a class="fd-button fd-primary" href="${dishHref(choice)}">查看菜品</a>
            <a class="fd-button fd-secondary" href="${dishHref(choice).replace('from=meal', 'from=meal&log=1')}">记入用餐</a>
            <a class="fd-button fd-secondary" href="${routeHref(choice)}">步行去这里</a>
            <button type="button" class="fd-button fd-secondary" data-favorite-key="dish:${escapeHtml(choice.id)}" data-favorite-label="收藏这道菜">收藏这道菜</button>
          </div>
          <p class="fd-choice-feedback" role="status"></p>
        </div>
      </article>`;
      updateFavoriteButtons(result, readFavorites());
    }

    function currentPool() {
      const budget = state.budget ? Number(state.budget) : null;
      return dishes.filter((entry) => {
        const hall = hallsById.get(entry.hallId);
        return (!state.zone || hall?.zone === state.zone)
          && (!state.hall || entry.hallId === state.hall)
          && (state.includeSnacks || isMealDish(entry))
          && (!state.category || (entry.category || '其他菜品') === state.category)
          && (budget === null || fitsMealBudget(entry, budget));
      });
    }

    function updateForm() {
      const ready = menuState === 'ready';
      for (const button of form.querySelectorAll('[data-random-zone]')) {
        button.setAttribute('aria-pressed', String(button.dataset.randomZone === state.zone));
        button.disabled = !ready;
      }
      const availableHalls = halls.filter((hall) => (!state.zone || hall.zone === state.zone) && dishes.some((entry) => entry.hallId === hall.id));
      if (ready && !availableHalls.some((hall) => hall.id === state.hall)) state.hall = '';
      form.elements.hall.innerHTML = `<option value="">全部食堂</option>${availableHalls.map((hall) => `<option value="${escapeHtml(hall.id)}">${escapeHtml(hall.name)}食堂</option>`).join('')}`;
      form.elements.hall.value = state.hall;
      const includedCategories = new Set(dishes.filter((entry) => state.includeSnacks || isMealDish(entry)).map((entry) => entry.category || '其他菜品'));
      if (ready && !includedCategories.has(state.category)) state.category = '';
      form.elements.category.innerHTML = `<option value="">全部品类</option>${categoryNames.filter((name) => includedCategories.has(name)).map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`;
      form.elements.category.value = state.category;
      form.elements.budget.value = state.budget;
      form.elements.includeSnacks.checked = state.includeSnacks;
      form.elements.includeSnacks.disabled = !ready;
      form.querySelector('#meal-budget-note').hidden = !state.budget;
      for (const select of form.querySelectorAll('select')) select.disabled = !ready;
      clear.disabled = !ready || !(state.zone || state.hall || state.category || state.budget || state.includeSnacks);
    }

    function updateDrawButton() {
      drawButton.disabled = menuState !== 'ready' || !filtered.length || state.drawing;
      const label = state.drawing ? '正在抽签…' : choice ? '再抽一次' : '抽一签';
      drawButton.innerHTML = `${icon('shuffle', 19)} ${label}`;
    }

    function render() {
      updateForm();
      filtered = menuState === 'ready' ? currentPool() : [];
      choice = state.choiceId ? filtered.find(({ id }) => id === state.choiceId) : null;
      const hall = hallsById.get(state.hall);
      const context = [hall ? `${hall.name}食堂` : state.zone ? `${state.zone}区` : '全校', state.category || '全部品类', state.budget ? `${state.budget} 元以内` : '不限预算'];
      if (menuState === 'pending') {
        count.textContent = '正在载入完整菜单…';
        shown.textContent = '';
        grid.replaceChildren();
        more.replaceChildren();
      } else if (menuState === 'failed') {
        count.textContent = '菜单暂时无法载入';
        shown.textContent = '';
        grid.innerHTML = '<div class="fd-random-ticket"><p>请检查网络后重试。</p><button type="button" class="fd-button fd-secondary" data-random-retry>重新载入</button></div>';
        more.replaceChildren();
      } else {
        count.textContent = `${context.join(' · ')}，共 ${filtered.length.toLocaleString('zh-CN')} 道`;
        shown.textContent = filtered.length ? `已显示 ${Math.min(state.limit, filtered.length)} / ${filtered.length}` : '';
        grid.innerHTML = filtered.length
          ? filtered.slice(0, state.limit).map(dishCard).join('')
          : '<div class="fd-random-empty"><h3>这个组合暂时没有菜品</h3><p>可以减少一个条件，或者清空后重新选择。</p><button type="button" class="fd-button fd-secondary" data-random-reset>清空筛选</button></div>';
        more.innerHTML = filtered.length > state.limit
          ? `<button type="button" class="fd-button fd-secondary">再显示 ${Math.min(pageSize, filtered.length - state.limit)} 道</button><span>还有 ${filtered.length - state.limit} 道</span>`
          : '';
      }
      renderChoice();
      updateDrawButton();
      if (restoreResult && menuState === 'ready') {
        restoreResult = false;
        if (choice) result.scrollIntoView({ block: 'nearest' });
      }
    }

    function syncMenu() {
      const data = menuSource.getMenuData();
      menuState = data.state;
      if (menuState === 'ready') {
        dishes = data.dishes;
        halls = data.halls;
        hallsById = data.hallsById;
        const preferred = ['饭类', '粉面与馄饨', '小炒与快餐', '特色小吃', '粥点与饮品', '汤煲与火锅', '烧烤与串串', '蒸菜', '卤味与小菜', '小碗菜', '自选称重'];
        categoryNames = [...new Set(dishes.map((entry) => entry.category || '其他菜品'))].sort((a, b) => {
          const ai = preferred.indexOf(a);
          const bi = preferred.indexOf(b);
          return (ai < 0 ? preferred.length : ai) - (bi < 0 ? preferred.length : bi) || a.localeCompare(b, 'zh-CN');
        });
      }
      render();
    }

    function filtersChanged() {
      window.clearTimeout(shuffleTimer);
      state.limit = pageSize;
      state.choiceId = '';
      state.drawing = false;
      render();
      saveState();
    }

    function clearFilters() {
      Object.assign(state, defaults);
      filtersChanged();
    }

    function draw() {
      if (drawButton.disabled || !filtered.length) return;
      const alternate = filtered.filter(({ id }) => id !== state.choiceId);
      const available = alternate.length ? alternate : filtered;
      const choice = available[Math.floor(Math.random() * available.length)];
      const preview = available.filter((_, index) => index % Math.max(1, Math.floor(available.length / 4)) === 0).slice(0, 4);
      state.drawing = true;
      result.hidden = false;
      result.innerHTML = `<div class="fd-random-ticket is-shuffling"><span>${icon('shuffle', 28)}</span><p>正在从 ${filtered.length} 道菜中抽签…</p><span class="fd-ticket-reel" style="--reel-ticks:${preview.length}" aria-hidden="true">${preview.map(({ name }) => `<b>${escapeHtml(name)}</b>`).join('')}</span></div>`;
      updateDrawButton();

      function showChoice() {
        if (!form.isConnected) return;
        state.choiceId = choice.id;
        state.drawing = false;
        render();
        saveState();
        result.querySelector('h3')?.focus({ preventScroll: true });
        result.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
      }

      if (reducedMotion.matches) showChoice();
      else shuffleTimer = window.setTimeout(showChoice, 680);
    }

    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('click', (event) => {
      const button = event.target.closest('[data-random-zone]');
      if (!button || button.disabled) return;
      state.zone = button.dataset.randomZone;
      state.hall = '';
      filtersChanged();
    });
    form.addEventListener('change', (event) => {
      const { name, value, checked } = event.target;
      if (name === 'includeSnacks') state.includeSnacks = checked;
      else if (['hall', 'category', 'budget'].includes(name)) state[name] = value;
      else return;
      filtersChanged();
    });
    clear.addEventListener('click', clearFilters);
    drawButton.addEventListener('click', draw);
    more.addEventListener('click', (event) => {
      if (!event.target.closest('button')) return;
      state.limit += pageSize;
      render();
      saveState();
      (more.querySelector('button') || drawButton).focus({ preventScroll: true });
    });
    result.addEventListener('click', (event) => {
      const button = event.target.closest('[data-favorite-key]');
      if (button) toggleFavorite(button.dataset.favoriteKey, (message) => {
        result.querySelector('.fd-choice-feedback').textContent = message;
      });
    });
    grid.addEventListener('click', (event) => {
      if (event.target.closest('[data-random-reset]')) clearFilters();
      if (event.target.closest('[data-random-retry]')) {
        void menuSource.load().then(() => { if (form.isConnected) syncMenu(); });
      }
    });

    syncMenu();
    if (menuState === 'pending') {
      void menuSource.whenReady().then(() => { if (form.isConnected) syncMenu(); });
    }
  }

  function refresh() {
    if (!dialog.open) return;
    if (currentView === 'post') {
      const post = getPost(postId);
      if (!post) return;
      updateReactions(post);
      updateComments(post);
    }
  }

  return { openPost, openPublish, openRandom, refresh };
}

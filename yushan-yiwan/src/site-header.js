const tabs = [
  ['map', '校园实图', '/'],
  ['discover', '发现美食', '/discover.html#discover'],
  ['saved', '我的收藏', '/discover.html#saved'],
  ['journal', '我的饭卡', '/journal.html'],
];

async function accountRequest(path, payload) {
  const response = await fetch('/api/campus/' + path, payload === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || '服务暂时不可用，请稍后重试。');
  return result.user;
}

export function mountSiteHeader(active = 'map', onNotice = () => {}, onAccountChange = () => {}) {
  const header = document.querySelector('#site-header');
  header.innerHTML = `<div class="site-shell header-layout">
    <a class="wordmark" href="/" aria-label="喻山一碗首页">
      <img class="brand-mark" src="/assets/mark.svg" alt="" width="38" height="38">
      <span><strong>喻山一碗</strong><small>华科食堂指南</small></span>
    </a>
    <nav class="primary-nav" aria-label="主导航">
      ${tabs.map(([id, label, url]) => `<a href="${url}" data-section="${id}">${label}</a>`).join('')}
    </nav>
    <button class="account-button" type="button" data-site-account aria-label="登录或注册" aria-haspopup="dialog">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2" stroke-linecap="round"/></svg><span data-site-account-name>登录</span>
    </button>
  </div>`;
  const button = header.querySelector('[data-site-account]');
  const buttonName = button.querySelector('[data-site-account-name]');
  const accountDialog = document.createElement('dialog');
  accountDialog.className = 'site-account-dialog';
  accountDialog.setAttribute('aria-labelledby', 'site-account-title');
  document.body.append(accountDialog);
  let user = null;
  let ready = refresh();
  let pending = false;

  function setActive(section) {
    for (const link of header.querySelectorAll('[data-section]')) {
      if (link.dataset.section === section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function setUser(value) {
    user = value;
    buttonName.textContent = user ? user.name : '登录';
    button.setAttribute('aria-label', user ? `账号 ${user.name}` : '登录或注册');
    onAccountChange(user);
  }

  async function refresh() {
    try {
      setUser(await accountRequest('session'));
    } catch {
      // Public content remains available if the account service is unavailable.
    }
  }

  function showAccount(title, markup) {
    accountDialog.innerHTML = `<div class="site-account-panel">
      <div class="site-account-heading">
        <h2 id="site-account-title">${title}</h2>
        <button class="site-account-close" type="button" aria-label="关闭">×</button>
      </div>
      ${markup}
    </div>`;
    accountDialog.querySelector('.site-account-close').addEventListener('click', () => accountDialog.close());
    if (!accountDialog.open) accountDialog.showModal();
  }

  function showAuth(mode, onComplete) {
    const registering = mode === 'register';
    showAccount(registering ? '注册账号' : '登录喻山一碗', `
      <form class="site-account-form">
        <label>昵称<input name="name" autocomplete="username" minlength="2" maxlength="24" required autofocus></label>
        <label>密码<input name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" ${registering ? 'minlength="8"' : ''} maxlength="128" required>
          ${registering ? '<small>密码至少 8 个字符。</small>' : ''}
        </label>
        <p class="site-account-error" role="alert" hidden></p>
        <div class="site-account-actions">
          <button class="site-account-switch" type="button">${registering ? '已有账号，去登录' : '新用户注册'}</button>
          <button class="site-account-primary" type="submit">${registering ? '注册' : '登录'}</button>
        </div>
      </form>`);
    const form = accountDialog.querySelector('form');
    const switcher = form.querySelector('.site-account-switch');
    const submit = form.querySelector('[type="submit"]');
    const error = form.querySelector('[role="alert"]');
    switcher.addEventListener('click', () => showAuth(registering ? 'login' : 'register', onComplete));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (pending) return;
      pending = true;
      error.hidden = true;
      submit.disabled = true;
      switcher.disabled = true;
      try {
        const fields = new FormData(form);
        setUser(await accountRequest(mode, { name: fields.get('name'), password: fields.get('password') }));
        const shouldContinue = accountDialog.open;
        accountDialog.close();
        if (user) onNotice(`已登录为 ${user.name}`);
        if (shouldContinue && user) onComplete?.();
      } catch (failure) {
        error.textContent = failure.message;
        error.hidden = false;
      } finally {
        submit.disabled = false;
        switcher.disabled = false;
        pending = false;
      }
    });
    form.querySelector('input').focus();
  }

  button.addEventListener('click', async () => {
    await ready;
    if (pending) return;
    if (!user) {
      showAuth('login');
      return;
    }
    showAccount('我的账号', '<p data-account-current></p><div class="site-account-actions"><a class="site-account-switch" href="/journal.html">打开我的饭卡</a><button class="site-account-switch" type="button">退出登录</button></div><p class="site-account-error" role="alert" hidden></p>');
    accountDialog.querySelector('[data-account-current]').textContent = user.name;
    const logout = accountDialog.querySelector('button.site-account-switch');
    logout.addEventListener('click', async () => {
      pending = true;
      logout.disabled = true;
      try {
        setUser(await accountRequest('logout', {}));
        accountDialog.close();
        onNotice('已退出登录');
      } catch (failure) {
        const error = accountDialog.querySelector('[role="alert"]');
        error.textContent = failure.message;
        error.hidden = false;
      } finally {
        pending = false;
        logout.disabled = false;
      }
    });
  });

  accountDialog.addEventListener('click', (event) => {
    if (event.target === accountDialog) accountDialog.close();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) ready = refresh();
  });
  setActive(active);

  return {
    setActive,
    whenReady: () => ready,
    get user() { return user; },
    async requireUser(onComplete) {
      await ready;
      if (user) onComplete();
      else showAuth('login', onComplete);
    },
  };
}

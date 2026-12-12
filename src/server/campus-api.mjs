import { createHash, randomBytes, randomUUID, scrypt as deriveKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { RequestError, readBody, textField } from './api.mjs';
import { campusHallIds, imageType } from './campus-model.mjs';
import { dishPhotoRecord, handleDishes } from './dishes.mjs';
import { handleJournal } from './journal.mjs';

const scrypt = promisify(deriveKey);
const cookieName = 'hust_food_session';
const sessionSeconds = 7 * 24 * 60 * 60;
const photoLimit = 4 * 1024 * 1024;
const postRequestLimit = Math.ceil(photoLimit / 3) * 4 + 24 * 1024;
const passwordRequestLimit = 8 * 1024;
const tokenFormat = /^[a-f0-9]{64}$/;
const photoIdFormat = /^[a-f0-9-]{36}$/;
const fallbackSalt = Buffer.alloc(16);

function json(data, status = 200, cookie = '') {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (cookie) headers['Set-Cookie'] = cookie;
  return Response.json(data, { status, headers });
}

function sessionCookie(token, maxAge) {
  return cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge;
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function requestToken(request) {
  const cookie = request.headers.get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='));
  const token = cookie?.slice(cookieName.length + 1);
  return tokenFormat.test(token ?? '') ? token : null;
}

function currentUser(db, token) {
  if (!token) return null;
  return db.prepare(`
    SELECT a.id, a.name
    FROM campus_accounts a JOIN campus_sessions s ON s.account_id = a.id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(tokenHash(token), Date.now()).first() ?? null;
}

function checkOrigin(request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site' || fetchSite === 'same-site'
      || (origin && origin !== 'http://' + request.headers.get('host'))) {
    throw new RequestError('请从喻山一碗页面提交。', 403);
  }
}

function credentials(body) {
  const name = textField(body.name, '昵称', 24).normalize('NFKC').trim();
  if (name.length < 2 || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new RequestError('昵称需要 2 至 24 个字符。');
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    throw new RequestError('密码需要 8 至 128 个字符。');
  }
  return { name, nameKey: name.toLocaleLowerCase('zh-CN'), password: body.password };
}

function revokeSession(db, token) {
  if (token) db.prepare('DELETE FROM campus_sessions WHERE token_hash = ?').bind(tokenHash(token)).run();
}

function startSession(db, accountId, previousToken) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  db.prepare('DELETE FROM campus_sessions WHERE expires_at <= ?').bind(now).run();
  revokeSession(db, previousToken);
  db.prepare('INSERT INTO campus_sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)')
    .bind(tokenHash(token), accountId, now + sessionSeconds * 1000).run();
  return sessionCookie(token, sessionSeconds);
}

async function register(db, body, previousToken) {
  const { name, nameKey, password } = credentials(body);
  const id = randomUUID();
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  const cookie = db.transaction(() => {
    const created = db.prepare(`
      INSERT INTO campus_accounts (id, name, name_key, salt, password_hash) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(name_key) DO NOTHING
    `).bind(id, name, nameKey, salt, hash).run();
    if (!created.changes) throw new RequestError('这个昵称已经被使用。', 409);
    return startSession(db, id, previousToken);
  });
  return json({ user: { id, name } }, 201, cookie);
}

async function login(db, body, previousToken) {
  const { nameKey, password } = credentials(body);
  const account = db.prepare('SELECT id, name, salt, password_hash FROM campus_accounts WHERE name_key = ?')
    .bind(nameKey).first();
  const hash = await scrypt(password, account ? Buffer.from(account.salt) : fallbackSalt, 64);
  if (!account || !timingSafeEqual(hash, account.password_hash)) {
    throw new RequestError('昵称或密码不正确。', 401);
  }
  const cookie = db.transaction(() => startSession(db, account.id, previousToken));
  return json({ user: { id: account.id, name: account.name } }, 200, cookie);
}

function optionalText(value, label, limit) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'string') throw new RequestError(label + '格式不正确。');
  return value.trim() ? textField(value, label, limit) : '';
}

function attachedPhoto(value) {
  if (value === '' || value === null || value === undefined) return { bytes: null, type: null };
  const header = typeof value === 'string' && /^data:(image\/(?:jpeg|png|webp|gif));base64,/.exec(value);
  if (!header) throw new RequestError('请上传 JPG、PNG、WebP 或 GIF 图片。');
  const encoded = value.slice(header[0].length);
  if (encoded.length > Math.ceil(photoLimit / 3) * 4) {
    throw new RequestError('图片不能超过 4 MB。', 413);
  }
  let bytes;
  try {
    bytes = Buffer.from(atob(encoded), 'binary');
  } catch {
    throw new RequestError('图片格式不正确。');
  }
  if (bytes.length > photoLimit) throw new RequestError('图片不能超过 4 MB。', 413);
  if (!bytes.length || imageType(bytes) !== header[1]) {
    throw new RequestError('图片内容与格式不符。');
  }
  return { bytes, type: header[1] };
}

function postView(row) {
  return {
    id: row.id, author: row.author, kind: row.kind, title: row.title, body: row.body,
    dishName: row.dish_name, createdAt: row.created_at,
    photo: row.photo_type ? '/api/campus/photos/' + row.id : null,
  };
}

function readPosts(db, hallId) {
  const { results } = db.prepare(`
    SELECT p.id, a.name AS author, p.kind, p.title, p.body, p.dish_name, p.photo_type, p.created_at
    FROM campus_posts p JOIN campus_accounts a ON a.id = p.account_id
    WHERE p.hall_id = ? ORDER BY p.created_at DESC, p.rowid DESC
  `).bind(hallId).all();
  return json({ posts: results.map(postView) });
}

async function publishPost(db, hallId, request, token) {
  const user = currentUser(db, token);
  if (!user) throw new RequestError('请登录后再发布。', 401);
  const submitted = await readBody(request, postRequestLimit);
  if (!['note', 'review'].includes(submitted.kind)) throw new RequestError('请选择发布类型。');
  const note = submitted.kind === 'note';
  const photo = attachedPhoto(submitted.photo);
  const post = {
    id: randomUUID(), author: user.name, kind: submitted.kind,
    title: note ? textField(submitted.title, '标题', 80) : optionalText(submitted.title, '标题', 80),
    body: textField(submitted.body, note ? '正文' : '评价', note ? 3000 : 450),
    dish_name: optionalText(submitted.dishName, '菜名', 80),
    photo_type: photo.type, created_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO campus_posts (id, hall_id, account_id, kind, title, body, dish_name, photo, photo_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(post.id, hallId, user.id, post.kind, post.title, post.body, post.dish_name,
    photo.bytes, post.photo_type, post.created_at).run();
  return json({ post: postView(post) }, 201);
}

function readMenu(db, hallId) {
  const { results } = db.prepare(`
    SELECT dish_name, floor, window_name, meal, category, unit, price, source,
           captured_at, photo_id, photo_region
    FROM campus_menu_entries
    WHERE hall_id = ? AND status = 'verified'
    ORDER BY captured_at DESC, dish_name, entry_key
  `).bind(hallId).all();
  return json({ entries: results.map((entry) => ({
    dishName: entry.dish_name, floor: entry.floor, window: entry.window_name,
    meal: entry.meal, category: entry.category, unit: entry.unit, price: entry.price,
    source: entry.source, capturedAt: entry.captured_at, photoRegion: entry.photo_region,
    photo: '/api/campus/photos/m-' + entry.photo_id,
  })) });
}

function requireHall(id) {
  if (!campusHallIds.has(id)) throw new RequestError('没有找到这个食堂。', 404);
  return id;
}

function readPhoto(db, id, method) {
  const menuId = id.startsWith('m-') ? id.slice(2) : '';
  let record = dishPhotoRecord(db, id);
  if (tokenFormat.test(menuId)) {
    record = db.prepare(`
      SELECT p.body, p.media_type FROM campus_menu_photos p
      WHERE p.id = ? AND EXISTS (
        SELECT 1 FROM campus_menu_entries e WHERE e.photo_id = p.id AND e.status = 'verified'
      )
    `).bind(menuId).first();
  } else if (photoIdFormat.test(id)) {
    record = db.prepare('SELECT photo AS body, photo_type AS media_type FROM campus_posts WHERE id = ?')
      .bind(id).first();
  }
  if (!record?.body) throw new RequestError('找不到这张图片。', 404);
  return new Response(method === 'HEAD' ? null : record.body, {
    headers: {
      'Content-Type': record.media_type, 'Content-Length': String(record.body.length),
      'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function handleCampusApi(request, { DB: db }) {
  try {
    const route = new URL(request.url).pathname.slice('/api/campus/'.length);
    const [resource, id, ...rest] = route.split('/');
    if (rest.length) throw new RequestError('没有找到这个操作。', 404);
    const method = request.method;
    const token = requestToken(request);

    if (method === 'GET' && route === 'session') return json({ user: currentUser(db, token) });
    if (method === 'GET' && id && resource === 'posts') return readPosts(db, requireHall(id));
    if (method === 'GET' && id && resource === 'menu') return readMenu(db, requireHall(id));
    if (['GET', 'HEAD'].includes(method) && id && resource === 'photos') return readPhoto(db, id, method);

    if (method === 'POST') {
      checkOrigin(request);
      if (route === 'register') return await register(db, await readBody(request, passwordRequestLimit), token);
      if (route === 'login') return await login(db, await readBody(request, passwordRequestLimit), token);
      if (route === 'logout') {
        revokeSession(db, token);
        return json({ user: null }, 200, sessionCookie('', 0));
      }
      if (id && resource === 'posts') return await publishPost(db, requireHall(id), request, token);
    }
    if (['GET', 'POST'].includes(method)) {
      const user = currentUser(db, token);
      const result = resource === 'journal' ? await handleJournal(request, db, user, id)
        : await handleDishes(request, db, resource, id, user, attachedPhoto, postRequestLimit);
      if (result) return json(result);
    }
    throw new RequestError('没有找到这个操作。', 404);
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    console.error('Campus community API failed:', error);
    return json({ error: '服务暂时不可用，请稍后重试。' }, 500);
  }
}

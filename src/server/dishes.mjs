import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { baseCampusMenus } from '../menu-data.js';
import { readBody, RequestError, textField } from './api.mjs';

const load = (name) => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const { catalog: campusCatalog, byHall } = baseCampusMenus(load('campus-menu.json'), load('campus-verified-menus.json'));
const catalog = new Map([...byHall.values()].flat().map((dish) => [dish.id, dish]));
const day = 86_400_000;
const shanghaiOffset = 8 * 3_600_000;
const verdicts = new Set(['yes', 'maybe', 'no']);
const reportKinds = new Set(['price', 'window', 'unseen']);

function importedDishes(db) {
  const { results } = db.prepare(`
    SELECT * FROM campus_menu_entries WHERE status = 'verified' ORDER BY captured_at DESC, entry_key
  `).all();
  return results.map((row) => {
    const key = JSON.stringify([row.hall_id, row.photo_id, row.entry_key]);
    return {
      id: 'import-' + createHash('sha256').update(key).digest('hex'),
      hallId: row.hall_id, name: row.dish_name, floor: row.floor, window: row.window_name,
      meal: row.meal, category: row.category, unit: row.unit, price: row.price, sourceName: row.source,
      date: row.captured_at, verifiedAt: row.captured_at, status: '实拍录入',
      menuPhoto: '/api/campus/photos/m-' + row.photo_id, menuPhotoRegion: row.photo_region,
    };
  });
}

const hallNames = new Map(campusCatalog.halls.map(({ id, name }) => [id, name + '食堂']));

export function dishHallName(id) {
  return hallNames.get(id) || '';
}

export function findDish(db, id) {
  return catalog.get(id) ?? (id.startsWith('import-') ? importedDishes(db).find((row) => row.id === id) : undefined);
}

function shanghaiDate(timestamp) {
  return new Date(timestamp + shanghaiOffset).toISOString().slice(0, 10);
}

function reviewPhoto(photoId) {
  return photoId ? '/api/campus/photos/r-' + photoId : null;
}

function menuUpdates(db) {
  const { results } = db.prepare(`
    SELECT id, dish_id, kind, price, unit, floor, window_name, photo_type, verified_at, created_at
    FROM campus_menu_reports WHERE status = 'approved' AND kind IN ('price', 'window')
    ORDER BY created_at, id
  `).all();
  const changes = {};
  for (const row of results) {
    const change = changes[row.dish_id] ??= {};
    const checked = shanghaiDate(row.verified_at);
    change.verifiedAt = !change.verifiedAt || change.verifiedAt < checked ? checked : change.verifiedAt;
    if (row.kind === 'price') Object.assign(change, { price: row.price, unit: row.unit, priceVerifiedAt: checked });
    if (row.kind === 'window') {
      if (row.floor) change.floor = row.floor;
      if (row.window_name) change.window = row.window_name;
    }
    if (row.photo_type) {
      change.menuPhoto = '/api/campus/photos/c-' + row.id;
      change.menuPhotoRegion = '';
    }
  }
  const photos = {};
  const latest = db.prepare(`
    SELECT dish_id, photo_id FROM (
      SELECT dish_id, photo_id, ROW_NUMBER() OVER (
        PARTITION BY dish_id ORDER BY updated_at DESC, photo_id DESC
      ) AS rank FROM campus_dish_reviews WHERE photo_id IS NOT NULL
    ) WHERE rank = 1
  `).all().results;
  for (const { dish_id, photo_id } of latest) photos[dish_id] = { dishPhoto: reviewPhoto(photo_id) };
  return { imports: importedDishes(db), changes, photos };
}

function rankings(db) {
  const ids = new Set([...catalog.keys(), ...importedDishes(db).map(({ id }) => id)]);
  const since = Date.now() - 7 * day;
  const hot = new Map();
  const views = db.prepare(`
    SELECT dish_id, COUNT(DISTINCT visitor) AS total
    FROM campus_dish_visits WHERE seen_at >= ? GROUP BY dish_id
  `).bind(since).all().results;
  const saves = db.prepare(`
    SELECT dish_id, COUNT(*) AS total FROM campus_dish_saves WHERE saved_at >= ? GROUP BY dish_id
  `).bind(since).all().results;
  for (const [field, rows] of [['views', views], ['saves', saves]]) {
    for (const { dish_id, total } of rows) {
      if (!ids.has(dish_id)) continue;
      if (!hot.has(dish_id)) hot.set(dish_id, { id: dish_id, views: 0, saves: 0 });
      hot.get(dish_id)[field] = total;
    }
  }
  const eligible = new Set(db.prepare(`
    SELECT dish_id FROM (
      SELECT dish_id, visitor FROM campus_dish_visits WHERE seen_at >= ?
      UNION
      SELECT dish_id, visitor FROM campus_dish_saves WHERE saved_at >= ?
    ) GROUP BY dish_id HAVING COUNT(*) >= 3
  `).bind(since, since).all().results.map(({ dish_id }) => dish_id));
  const heat = (row) => row.views + 3 * row.saves;
  const recentReviews = db.prepare(`
    SELECT dish_id AS id, COUNT(*) AS total, SUM(verdict = 'yes') AS yes
    FROM campus_dish_reviews WHERE updated_at >= ? GROUP BY dish_id
  `).bind(Date.now() - 90 * day).all().results.filter(({ id }) => ids.has(id));
  const totalVotes = recentReviews.reduce((sum, row) => sum + row.total, 0);
  const average = totalVotes ? recentReviews.reduce((sum, row) => sum + row.yes, 0) / totalVotes : 0;
  const quality = (row) => (row.yes + 5 * average) / (row.total + 5);
  return {
    hot: [...hot.values()].filter((row) => eligible.has(row.id))
      .sort((a, b) => heat(b) - heat(a) || b.saves - a.saves || a.id.localeCompare(b.id)).slice(0, 20),
    reputation: recentReviews.filter(({ total }) => total >= 5)
      .sort((a, b) => quality(b) - quality(a) || b.total - a.total || a.id.localeCompare(b.id)).slice(0, 20),
  };
}

function dishReviews(db, id, user) {
  const args = [id, Date.now() - 90 * day];
  const summary = db.prepare(`
    SELECT COUNT(*) AS total, COALESCE(SUM(verdict = 'yes'), 0) AS yes
    FROM campus_dish_reviews WHERE dish_id = ? AND updated_at >= ?
  `).bind(...args).first();
  const { results } = db.prepare(`
    SELECT a.name AS author, r.verdict, r.body, r.photo_id, r.updated_at
    FROM campus_dish_reviews r JOIN campus_accounts a ON a.id = r.account_id
    WHERE r.dish_id = ? AND r.updated_at >= ?
    ORDER BY r.updated_at DESC LIMIT 10
  `).bind(...args).all();
  const mine = user && db.prepare(`
    SELECT verdict, body, photo_id FROM campus_dish_reviews WHERE dish_id = ? AND account_id = ?
  `).bind(id, user.id).first();
  return {
    summary,
    reviews: results.map((row) => ({
      author: row.author, verdict: row.verdict, body: row.body,
      photo: reviewPhoto(row.photo_id), date: row.updated_at,
    })),
    mine: mine ? { verdict: mine.verdict, body: mine.body, photo: reviewPhoto(mine.photo_id) } : null,
  };
}

function writeReview(db, id, user, body, attachedPhoto) {
  if (!verdicts.has(body.verdict)) throw new RequestError('请选择还会不会再点。');
  const note = optionalText(body.body, '短评', 450);
  const photo = attachedPhoto(body.photo);
  const keep = !photo.bytes && body.keepPhoto === true;
  db.prepare(`
    INSERT INTO campus_dish_reviews (dish_id, account_id, verdict, body, photo, photo_type, photo_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(dish_id, account_id) DO UPDATE SET verdict = excluded.verdict, body = excluded.body,
      updated_at = excluded.updated_at,
      photo = CASE WHEN ? THEN photo ELSE excluded.photo END,
      photo_type = CASE WHEN ? THEN photo_type ELSE excluded.photo_type END,
      photo_id = CASE WHEN ? THEN photo_id ELSE excluded.photo_id END
  `).bind(id, user.id, body.verdict, note, photo.bytes, photo.type, photo.bytes ? randomUUID() : null,
    Date.now(), Number(keep), Number(keep), Number(keep)).run();
  return dishReviews(db, id, user);
}

function optionalText(value, label, limit) {
  return value == null || (typeof value === 'string' && !value.trim()) ? '' : textField(value, label, limit);
}

function writeReport(db, id, user, body, attachedPhoto) {
  const { kind } = body;
  if (!reportKinds.has(kind)) throw new RequestError('请选择菜单哪里变了。');
  const price = kind === 'price' ? body.price : null;
  if (kind === 'price' && (!Number.isFinite(price) || price < 0 || price > 9999)) {
    throw new RequestError('请填写有效的现场标价。');
  }
  const unit = kind === 'price' ? textField(body.unit, '计价单位', 20) : '';
  const floor = kind === 'window' ? optionalText(body.floor, '楼层', 40) : '';
  const window = kind === 'window' ? optionalText(body.window, '窗口', 80) : '';
  if (kind === 'window' && !floor && !window) throw new RequestError('请至少填写楼层或窗口。');
  const photo = attachedPhoto(body.photo);
  const reportId = randomUUID();
  db.prepare(`
    INSERT INTO campus_menu_reports
      (id, dish_id, account_id, kind, price, unit, floor, window_name, body, photo, photo_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(reportId, id, user.id, kind, price, unit, floor, window, optionalText(body.body, '补充说明', 450),
    photo.bytes, photo.type, Date.now()).run();
  return { id: reportId };
}

function recordActivity(db, id, body) {
  if (typeof body.visitor !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.visitor)) return;
  const visitor = body.visitor.toLowerCase();
  const now = Date.now();
  if (body.kind === 'view') {
    db.prepare(`
      INSERT INTO campus_dish_visits (dish_id, visitor, day, seen_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(dish_id, visitor, day) DO UPDATE SET seen_at = excluded.seen_at
    `).bind(id, visitor, Math.floor((now + shanghaiOffset) / day), now).run();
  } else if (body.kind === 'save' && typeof body.saved === 'boolean') {
    if (!Number.isSafeInteger(body.changedAt) || Math.abs(now - body.changedAt) > day) return;
    db.prepare(`
      INSERT INTO campus_dish_saves (dish_id, visitor, saved_at, changed_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(dish_id, visitor) DO UPDATE SET
        saved_at = CASE WHEN excluded.saved_at IS NULL THEN NULL
          ELSE COALESCE(saved_at, excluded.saved_at) END,
        changed_at = excluded.changed_at
      WHERE excluded.changed_at >= changed_at
    `).bind(id, visitor, body.saved ? now : null, body.changedAt).run();
  }
}

export async function handleDishes(request, db, resource, id, user, attachedPhoto, requestLimit) {
  if (request.method === 'GET') {
    if (resource === 'menu-updates') return menuUpdates(db);
    if (resource === 'rankings') return rankings(db);
  }
  if (!id || !['dish-reviews', 'dish-activity', 'menu-reports'].includes(resource)) return null;
  if (!findDish(db, id)) throw new RequestError('没有找到这道菜。', 404);
  if (request.method === 'GET' && resource === 'dish-reviews') return dishReviews(db, id, user);
  if (request.method !== 'POST') return null;
  if (resource === 'dish-activity') {
    recordActivity(db, id, await readBody(request, 4096));
    return {};
  }
  if (!user) throw new RequestError('请登录后再提交。', 401);
  const body = await readBody(request, requestLimit);
  return resource === 'dish-reviews'
    ? writeReview(db, id, user, body, attachedPhoto)
    : writeReport(db, id, user, body, attachedPhoto);
}

export function dishPhotoRecord(db, id) {
  const key = id.slice(2);
  if (!/^[a-f0-9-]{36}$/.test(key)) return null;
  if (id.startsWith('r-')) {
    return db.prepare('SELECT photo AS body, photo_type AS media_type FROM campus_dish_reviews WHERE photo_id = ?')
      .bind(key).first();
  }
  if (id.startsWith('c-')) {
    return db.prepare(`
      SELECT photo AS body, photo_type AS media_type FROM campus_menu_reports
      WHERE id = ? AND status = 'approved' AND kind IN ('price', 'window')
    `).bind(key).first();
  }
  return null;
}

import { createHash, randomUUID } from 'node:crypto';
import { campusDate, foodGroup, foodGroups, levelIndex, mealSlots, pointsFor } from '../journal-rules.js';
import { RequestError, readBody, textField } from './api.mjs';
import { dishHallName, findDish } from './dishes.mjs';

function stats(db, account, today) {
  const meals = db.prepare(`
    SELECT COUNT(*) AS total, COALESCE(SUM(meal_date = ?), 0) AS today
    FROM (SELECT DISTINCT meal_date, meal_slot FROM campus_meal_log WHERE account_id = ?)
  `).bind(today, account).first();
  const { results: groups } = db.prepare(`
    SELECT category, COUNT(*) AS total FROM campus_meal_log WHERE account_id = ? GROUP BY category
    ORDER BY total DESC, category
  `).bind(account).all();
  const discoveries = db.prepare('SELECT COUNT(*) AS total FROM campus_dish_discoveries WHERE account_id = ?')
    .bind(account).first().total;
  const categories = groups.filter(({ category }) => category !== '其他').length;
  const points = meals.total * pointsFor.meal + categories * pointsFor.category + discoveries * pointsFor.discovery;
  return { meals: meals.total, today: meals.today, categories, groups, discoveries, points, level: levelIndex(points) };
}

function mealEntries(db, account, since, until) {
  return db.prepare(`
    SELECT id, dish_id AS dishId, dish_name AS name, hall_id AS hallId, place, category,
      meal_date AS date, meal_slot AS slot
    FROM campus_meal_log WHERE account_id = ? AND meal_date BETWEEN ? AND ?
    ORDER BY meal_date DESC, CASE meal_slot
      WHEN 'late' THEN 4 WHEN 'dinner' THEN 3 WHEN 'lunch' THEN 2 ELSE 1 END DESC, created_at DESC, id DESC
  `).bind(account, since, until).all().results;
}

function menuDish(db, id) {
  const dish = typeof id === 'string' && /^[a-z0-9-]{1,100}$/i.test(id) && findDish(db, id);
  if (!dish) throw new RequestError('没有找到这道菜。', 404);
  return dish;
}

function dateField(value, today) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01' || value > today) {
    throw new RequestError('请选择今天或更早的日期。');
  }
  const timestamp = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new RequestError('日期无效。');
  }
  return value;
}

function mealTime(body, today) {
  if (!Object.hasOwn(mealSlots, body.slot)) throw new RequestError('请选择餐段。');
  return { date: dateField(body.date, today), slot: body.slot };
}

function mealDetails(body, dish = null) {
  const name = dish?.name ?? textField(body.name, '吃了什么', 80).normalize('NFC');
  const optionalPlace = body.place == null || (typeof body.place === 'string' && !body.place.trim());
  const place = dish ? dishHallName(dish.hallId) : optionalPlace ? '' : textField(body.place, '地点', 60);
  const category = dish ? foodGroup(dish) : body.category;
  if (!foodGroups.includes(category)) throw new RequestError('请选择菜品种类。');
  const key = dish?.id ?? 'manual-' + createHash('sha256')
    .update(JSON.stringify([name, place].map((value) => value.normalize('NFKC').toLowerCase()))).digest('hex');
  return { name, place, category, key };
}

function addMeal(db, account, body, today) {
  const { date, slot } = mealTime(body, today);
  const dish = body.dishId == null ? null : menuDish(db, body.dishId);
  const { name, place, category, key } = mealDetails(body, dish);
  const result = db.prepare(`
    INSERT INTO campus_meal_log
      (id, account_id, food_key, dish_id, dish_name, hall_id, place, category, meal_date, meal_slot, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(account_id, meal_date, meal_slot, food_key) DO NOTHING
  `).bind(randomUUID(), account, key, dish?.id ?? null, name, dish?.hallId ?? null,
    place, category, date, slot, Date.now()).run();
  return result.changes > 0;
}

function recordId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/.test(value)) throw new RequestError('记录编号无效。');
  return value;
}

function editMeal(db, account, body, today) {
  const id = recordId(body.id);
  const { date, slot } = mealTime(body, today);
  const existing = db.prepare(`
    SELECT dish_id, food_key AS key, dish_name AS name, place, category, meal_date AS date, meal_slot AS slot
    FROM campus_meal_log WHERE id = ? AND account_id = ?
  `).bind(id, account).first();
  if (!existing) throw new RequestError('没有找到这条用餐记录。', 404);
  const fields = existing.dish_id ? existing : mealDetails(body);
  const { key, name, place, category } = fields;
  if (date === existing.date && slot === existing.slot && name === existing.name
      && place === existing.place && category === existing.category) return false;
  const duplicate = db.prepare(`
    SELECT 1 FROM campus_meal_log WHERE account_id = ? AND meal_date = ? AND meal_slot = ?
      AND food_key = ? AND id <> ?
  `).bind(account, date, slot, key, id).first();
  if (duplicate) throw new RequestError('这顿已经记过这道菜。', 409);
  db.prepare(`
    UPDATE campus_meal_log SET food_key = ?, dish_name = ?, place = ?, category = ?, meal_date = ?, meal_slot = ?
    WHERE id = ? AND account_id = ?
  `).bind(key, name, place, category, date, slot, id, account).run();
  return true;
}

function discoverDish(db, account, id) {
  const dish = menuDish(db, id);
  const result = db.prepare(`
    INSERT INTO campus_dish_discoveries (account_id, dish_id, dish_name, hall_id, created_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(account_id, dish_id) DO NOTHING
  `).bind(account, dish.id, dish.name, dish.hallId, Date.now()).run();
  return result.changes > 0;
}

export async function handleJournal(request, db, user, action) {
  if (!user) throw new RequestError('登录后可查看和记录自己的用餐。', 401);
  const now = Date.now();
  const today = campusDate(now);
  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    if (action === 'status') {
      const dish = menuDish(db, params.get('dish'));
      const discovered = !!db.prepare('SELECT 1 AS found FROM campus_dish_discoveries WHERE account_id = ? AND dish_id = ?')
        .bind(user.id, dish.id).first();
      return { discovered };
    }
    if (action) return null;
    const parsed = params.get('days');
    const days = parsed === '7' ? 7 : parsed === 'all' ? null : 30;
    const since = days ? campusDate(now, days - 1) : '2000-01-01';
    const discoveries = db.prepare(`
      SELECT dish_id AS dishId, dish_name AS name, hall_id AS hallId
      FROM campus_dish_discoveries WHERE account_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8
    `).bind(user.id).all().results;
    return { user: user.name, today, stats: stats(db, user.id, today),
      entries: mealEntries(db, user.id, since, today), discoveries };
  }
  if (!['log', 'edit', 'discover', 'undo'].includes(action)) return null;
  const body = await readBody(request, 8 * 1024);
  return db.transaction(() => {
    const before = stats(db, user.id, today);
    let changed;
    if (action === 'log') changed = addMeal(db, user.id, body, today);
    if (action === 'edit') changed = editMeal(db, user.id, body, today);
    if (action === 'discover') changed = discoverDish(db, user.id, body.dishId);
    if (action === 'undo') {
      changed = db.prepare('DELETE FROM campus_meal_log WHERE id = ? AND account_id = ?')
        .bind(recordId(body.id), user.id).run().changes > 0;
    }
    const after = stats(db, user.id, today);
    return { changed, earned: after.points - before.points, leveledUp: after.level > before.level, stats: after };
  });
}

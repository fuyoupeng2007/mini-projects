import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openLocalEnvironment } from './local.mjs';
import { campusHallIds, imageType } from './campus-model.mjs';

const imageLimit = 25 * 1024 * 1024;
const manifestLimit = 2 * 1024 * 1024;
const entryStates = new Set(['draft', 'verified']);

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function textValue(value, label, limit, required = false) {
  if (value === null || value === undefined) value = '';
  if (typeof value !== 'string') throw new Error(label + '必须是文字。');
  const trimmed = value.trim().normalize('NFC');
  if (required && !trimmed) throw new Error('请填写' + label + '。');
  if (trimmed.length > limit) throw new Error(label + '超过 ' + limit + ' 个字符。');
  return trimmed;
}

function dateValue(value) {
  if (!value) return '';
  const date = new Date(value + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime())
      || date.toISOString().slice(0, 10) !== value) {
    throw new Error('拍摄日期请使用有效的 YYYY-MM-DD。');
  }
  return date.toISOString().slice(0, 10);
}

function normalizeEntry(raw, index) {
  const label = '第 ' + (index + 1) + ' 条';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(label + '资料的格式不正确。');
  const status = raw.status ?? 'draft';
  if (!entryStates.has(status)) throw new Error(label + '状态只能为 draft 或 verified。');
  const dish = textValue(raw.dishName, label + '菜名', 80, status === 'verified');
  const floor = textValue(raw.floor, label + '楼层', 40);
  const window = textValue(raw.window, label + '窗口', 80);
  const meal = textValue(raw.meal, label + '餐段', 40);
  const category = textValue(raw.category, label + '分类', 40);
  const unit = textValue(raw.unit, label + '计价单位', 20);
  const region = textValue(raw.region, label + '在原图上的位置', 160);
  const price = raw.price ?? null;
  if (price !== null && (!Number.isFinite(price) || price < 0 || price > 9999)) {
    throw new Error(label + '价格应为 0 至 9999 元的数字，未知时请填 null。');
  }
  const entryId = textValue(raw.entryId, label + '编号', 80, !dish);
  const key = entryId || sha256(JSON.stringify([dish, floor, window, meal, category, unit, region]));
  return {
    key, status, dish, floor, window, meal, category, unit, region,
    price: price === null ? null : Math.round(price * 100) / 100,
  };
}

async function readBounded(path, limit, label) {
  const info = await stat(path);
  if (!info.isFile()) throw new Error(label + '必须是文件。');
  if (info.size > limit) throw new Error(label + '超出大小限制。');
  const content = await readFile(path);
  if (content.length > limit) throw new Error(label + '超出大小限制。');
  return content;
}

export async function importMenu(manifestPath, dataDirectory) {
  const manifestFile = resolve(manifestPath);
  const manifestText = await readBounded(manifestFile, manifestLimit, '菜单清单');
  const manifest = JSON.parse(manifestText.toString('utf8').replace(/^\uFEFF/, ''));
  const hallId = manifest?.hallId;
  if (!campusHallIds.has(hallId)) throw new Error('食堂编号无效。');
  const image = textValue(manifest.image, '菜单原图路径', 512, true);
  const capturedAt = dateValue(textValue(manifest.capturedAt, '拍摄日期', 10));
  const source = textValue(manifest.source, '来源', 500) || '现场菜单照片';
  if (!Array.isArray(manifest.entries) || manifest.entries.length < 1 || manifest.entries.length > 500) {
    throw new Error('每张菜单照片放 1 至 500 条记录。只需保留原图时，可用一条带 entryId 的草稿。');
  }
  const entries = manifest.entries.map(normalizeEntry);
  if (new Set(entries.map(({ key }) => key)).size !== entries.length) {
    throw new Error('同一张照片的菜品编号需唯一。');
  }

  const original = await readBounded(resolve(dirname(manifestFile), image), imageLimit, '菜单原图');
  const mediaType = imageType(original);
  if (!mediaType) throw new Error('菜单照片格式应为 JPG、PNG、WebP 或 GIF。');
  const photoId = sha256(original);
  const env = await openLocalEnvironment(dataDirectory);
  try {
    return env.DB.transaction(() => {
      env.DB.prepare('INSERT OR IGNORE INTO campus_menu_photos (id, body, media_type) VALUES (?, ?, ?)')
        .bind(photoId, original, mediaType).run();
      const previous = env.DB.prepare(`
        SELECT dish_name, floor, window_name, meal, category, unit, price, source,
               captured_at, photo_region, status
        FROM campus_menu_entries WHERE hall_id = ? AND photo_id = ? AND entry_key = ?
      `);
      const upsert = env.DB.prepare(`
        INSERT INTO campus_menu_entries
          (hall_id, photo_id, entry_key, dish_name, floor, window_name, meal, category, unit,
           price, source, captured_at, photo_region, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(hall_id, photo_id, entry_key) DO UPDATE SET
          dish_name = excluded.dish_name, floor = excluded.floor, window_name = excluded.window_name,
          meal = excluded.meal, category = excluded.category, unit = excluded.unit, price = excluded.price,
          source = excluded.source, captured_at = excluded.captured_at, photo_region = excluded.photo_region,
          status = excluded.status
      `);
      const result = { photoId, hallId, created: 0, updated: 0, unchanged: 0, verified: 0, draft: 0 };
      for (const entry of entries) {
        const key = [hallId, photoId, entry.key];
        const existing = previous.bind(...key).first();
        const values = [entry.dish, entry.floor, entry.window, entry.meal, entry.category, entry.unit,
          entry.price, source, capturedAt, entry.region, entry.status];
        const unchanged = existing && Object.values(existing).every((value, i) => value === values[i]);
        if (unchanged) {
          result.unchanged += 1;
        } else {
          upsert.bind(...key, ...values).run();
          result[existing ? 'updated' : 'created'] += 1;
        }
        result[entry.status] += 1;
      }
      return result;
    });
  } finally {
    env.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [manifest, directory = process.env.FOOD_DATA_DIR ?? fileURLToPath(new URL('../../.local-food/', import.meta.url))] = process.argv.slice(2);
  if (!manifest) {
    console.error('用法：node server/import-menu.mjs <菜单清单.json> [数据目录]');
    process.exitCode = 1;
  } else {
    try {
      console.log(JSON.stringify(await importMenu(manifest, directory), null, 2));
    } catch (error) {
      console.error('菜单导入失败：' + error.message);
      process.exitCode = 1;
    }
  }
}

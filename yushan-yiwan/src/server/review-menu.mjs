import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { findDish } from './dishes.mjs';
import { openLocalEnvironment } from './local.mjs';

async function main() {
  const [action = 'list', id, path] = process.argv.slice(2);
  if (!['list', 'photo', 'approve', 'reject'].includes(action)
      || (action !== 'list' && !/^[a-f0-9-]{36}$/.test(id ?? '')) || (action === 'photo' && !path)) {
    throw new Error('用法：npm run menu-review -- list | photo <编号> <保存路径> | approve <编号> | reject <编号>');
  }
  const directory = process.env.FOOD_DATA_DIR ?? fileURLToPath(new URL('../../.local-food/', import.meta.url));
  const { DB: db, close } = await openLocalEnvironment(directory);
  try {
    if (action === 'list') {
      const { results } = db.prepare(`
        SELECT id, dish_id, kind, price, unit, floor, window_name, body, photo_type, created_at
        FROM campus_menu_reports WHERE status = 'pending' ORDER BY created_at
      `).all();
      console.log(JSON.stringify(results.map((report) => {
        const dish = findDish(db, report.dish_id);
        return { ...report, dish: dish && { name: dish.name, hall: dish.hallId, floor: dish.floor, window: dish.window, price: dish.price } };
      }), null, 2));
      return;
    }

    if (action === 'photo') {
      const row = db.prepare('SELECT photo FROM campus_menu_reports WHERE id = ?').bind(id).first();
      if (!row?.photo) throw new Error('这条反馈没有照片。');
      await writeFile(path, row.photo, { flag: 'wx' });
      return;
    }

    db.transaction(() => {
      const report = db.prepare('SELECT dish_id, status FROM campus_menu_reports WHERE id = ?').bind(id).first();
      if (!report) throw new Error('没有找到这条反馈。');
      if (report.status !== 'pending') throw new Error('这条反馈已处理。');
      if (action === 'approve' && !findDish(db, report.dish_id)) throw new Error('找不到关联菜品。');
      db.prepare('UPDATE campus_menu_reports SET status = ?, verified_at = ? WHERE id = ?')
        .bind(action === 'approve' ? 'approved' : 'rejected', Date.now(), id).run();
    });
    console.log(action === 'approve' ? '已确认' : '已驳回');
  } finally {
    close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

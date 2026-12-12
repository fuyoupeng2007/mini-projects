import { mealSlots } from './journal-rules.js';

export function groupMeals(entries) {
  const meals = new Map();
  for (const entry of entries) {
    const key = entry.date + '/' + entry.slot;
    if (!meals.has(key)) meals.set(key, { date: entry.date, slot: entry.slot, dishes: [] });
    meals.get(key).dishes.push(entry);
  }
  return [...meals.values()];
}

export function posterSummary(entries) {
  const dishes = new Map();
  for (const entry of entries) {
    const group = dishes.get(entry.category) || 0;
    dishes.set(entry.category, group + 1);
  }
  return {
    meals: groupMeals(entries),
    places: new Set(entries.map(({ place }) => place).filter(Boolean)).size,
    groups: [...dishes].sort((a, b) => b[1] - a[1]),
  };
}

export function shareCaption(title, entries) {
  const summary = posterSummary(entries);
  const examples = summary.meals.slice(0, 4).map((meal) => meal.dishes[0].name);
  const count = `记了 ${summary.meals.length} 顿，吃过 ${entries.length} 道`;
  return [`我的喻园饭卡 · ${title}`, count, examples.join('、')].filter(Boolean).join('\n');
}

export function drawPoster(canvas, { entries, title, level, name, brandMark }) {
  const { meals, places, groups } = posterSummary(entries);
  const recent = meals.slice(0, 5);
  const remaining = meals.length - recent.length;
  const lastRow = 625 + Math.max(0, recent.length - 1) * 77;
  const footer = lastRow + (remaining ? 100 : 69);
  canvas.width = 900;
  canvas.height = footer + 125;
  const ctx = canvas.getContext('2d');
  const ink = '#233e32', muted = '#5b685a', paper = '#fbf6e8', accent = '#aa4c35';
  const type = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
  const box = (x, y, w, h, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const line = (from, to, y, color) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(from, y);
    ctx.lineTo(to, y);
    ctx.stroke();
  };
  function text(value, x, y, size, color, weight = 500, width = 760) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${type}`;
    let output = String(value);
    if (ctx.measureText(output).width > width) {
      const chars = [...output];
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
      output = chars.join('') + '…';
    }
    ctx.fillText(output, x, y);
  }

  ctx.fillStyle = '#e6dfc8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  box(30, 30, 840, canvas.height - 60, 34, paper);
  box(52, 52, 796, 288, 25, ink);
  const hasBrandMark = Boolean(brandMark?.naturalWidth);
  if (hasBrandMark) ctx.drawImage(brandMark, 84, 81, 35, 35);
  text('喻山一碗', hasBrandMark ? 129 : 84, 108, 26, '#e7d9b3', 700);
  text('我的喻园饭卡', 84, 195, 62, paper, 850);
  text(name ? `${name} · ${title}` : title, 88, 250, 29, '#e7d9b3', 500);
  box(88, 273, 240, 45, 6, '#e7d9b3');
  text(level, 107, 303, 24, ink, 800, 203);
  ctx.strokeStyle = '#a4a989';
  ctx.lineWidth = 2;
  for (const radius of [21, 31, 42]) {
    ctx.beginPath();
    ctx.arc(775, 263, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const [i, label, count] of [[0, '记下的饭', meals.length + ' 顿'], [1, '吃过的菜', entries.length + ' 道'], [2, '去过的地方', places + ' 处']]) {
    const x = 52 + i * 270;
    box(x, 366, 256, 130, 16, i === 1 ? '#f2dfca' : '#eeead8');
    text(label, x + 24, 413, 25, muted, 600, 205);
    text(count, x + 24, 466, 43, ink, 850, 205);
  }

  text('最近吃过', 80, 571, 36, ink, 850);
  for (const [i, meal] of recent.entries()) {
    const y = 625 + i * 77;
    text(`${meal.date.slice(5).replace('-', '/')} · ${mealSlots[meal.slot]}`, 80, y, 21, accent, 700, 165);
    text(meal.dishes.map(({ name }) => name).join('、'), 261, y, 28, ink, 750, 534);
    const places = [...new Set(meal.dishes.map(({ place }) => place).filter(Boolean))];
    if (places.length) text(places.join(' · '), 262, y + 29, 20, muted, 500, 530);
    ctx.lineWidth = 1;
    line(80, 820, y + 42, '#dcd5bf');
  }
  if (remaining) text(`另有 ${remaining} 顿已记入饭卡`, 80, lastRow + 73, 21, muted);
  box(52, footer, 796, 72, 13, '#e9e6d1');
  const common = groups.slice(0, 3).map(([category]) => category).join(' · ');
  text(common ? `常吃  ${common}` : '喻山一碗 · 华科主校区', 80, footer + 45, 25, ink, 650, 720);
}

export function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function journalCsv(entries) {
  const field = (value) => {
    const text = String(value ?? '');
    const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const lines = [['日期', '餐段', '菜名', '种类', '地点'],
    ...entries.map(({ date, slot, name, category, place }) => [date, mealSlots[slot], name, category, place])];
  return new Blob(['\uFEFF', lines.map((row) => row.map(field).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

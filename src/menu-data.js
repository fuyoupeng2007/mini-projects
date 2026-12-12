export async function loadCampusMenus() {
  const [catalogResponse, menus, updates] = await Promise.all([
    fetch('/campus-menu.json'),
    fetch('/campus-verified-menus.json').then((response) => response.ok ? response.json() : null).catch(() => null),
    fetch('/api/campus/menu-updates').then((response) => response.ok ? response.json() : null).catch(() => null),
  ]);
  if (!catalogResponse.ok) throw new Error('Campus data unavailable');
  const catalog = await catalogResponse.json();
  const { byHall, verified } = baseCampusMenus(catalog, menus);
  for (const entry of updates?.imports || []) byHall.get(entry.hallId)?.push(entry);
  for (const rows of byHall.values()) {
    for (const entry of rows) Object.assign(entry, updates?.changes?.[entry.id], updates?.photos?.[entry.id]);
  }
  return { catalog, byHall, verified };
}

export function baseCampusMenus(catalog, menus) {
  const byHall = new Map(catalog.halls.map(({ id }) => [id, []]));
  const verified = new Set(Array.isArray(menus?.hallsWithEvidence) && Array.isArray(menus.entries) ? menus.hallsWithEvidence : []);
  for (const entry of catalog.entries) {
    if (verified.has(entry.hallId) || !entry.name || entry.status === '示例价格' || !entry.sourceUrl?.startsWith('https://')) continue;
    byHall.get(entry.hallId)?.push(entry);
  }
  for (const entry of Array.isArray(menus?.entries) ? menus.entries : []) {
    if (!verified.has(entry.hallId) || !entry.name || !entry.id) continue;
    const { sourceUrl, sourcePath, ...row } = entry;
    byHall.get(entry.hallId)?.push(row);
  }
  return { catalog, byHall, verified };
}

export function usesReferencePrice(entry) {
  return (entry.price == null || entry.price === '') && Number.isFinite(entry.referencePrice);
}

function priceUnit(entry) {
  return usesReferencePrice(entry) ? entry.referenceUnit : entry.unit;
}

export function menuPrice(entry) {
  const reference = usesReferencePrice(entry);
  const price = reference ? entry.referencePrice : entry.price;
  const unit = priceUnit(entry);
  if (price == null || price === '') return '价格待核';
  const amount = `¥${price}`;
  if (unit === '元起') return amount + ' 起';
  return amount + (unit ? ' / ' + unit : '');
}

export function mealPriceNote(entry) {
  if (!entry.priceVerifiedAt && (/(历史|活动价)/.test(entry.status || '') || /现价待核|勿用作现价|价牌标注\s*\d{4}年/.test(entry.note || ''))) {
    const years = (entry.date || '').match(/\d{4}(?:[–—~至]\d{4})?/)?.[0]
      || (entry.note || '').match(/\d{4}(?=\s*年)/)?.[0];
    return years ? `${years} 年记录 · 现价待核` : '历史价格 · 现价待核';
  }
  const unit = priceUnit(entry);
  if (/^(?:元\s*[/／]\s*)?(?:\d+(?:\.\d+)?\s*)?(?:两|斤|公斤|千克|克|kg|g|按重量)$/i.test(unit || '')) return '按重量计价 · 总价按分量';
  if (unit === '元起') return '起价 · 总价待核';
  if ((entry.price != null || usesReferencePrice(entry)) && (!unit || /待核|未明确|未知/.test(unit))) return '计价单位待核';
  return '';
}

export function fitsMealBudget(entry, budget) {
  const amount = usesReferencePrice(entry) ? entry.referencePrice : entry.price;
  const price = Number(amount);
  return amount != null && String(amount).trim() !== ''
    && Number.isFinite(price) && price >= 0 && price <= budget && !mealPriceNote(entry);
}

export function isMealDish(entry) {
  if (/^(瓶|杯|根|串)$/.test(priceUnit(entry))) return false;
  if (/^(?:(?:优质|东北|杂粮|精品|五常|白)*米饭|杂粮饭|白饭)(?:$|[（(])/.test(entry.name)) return false;
  if (/饺|馄饨|锅贴|云吞|套餐|盖饭|盖浇|盖码|炒(?:饭|面|粉|米线)|炒粉[／/]|扒饭|煲仔饭|拌饭|石锅饭/.test(entry.name)) return true;
  if (/^(特色小吃|粥点与饮品|卤味与小菜|烧烤与串串|蒸菜|小碗菜)$/.test(entry.category)) return false;
  if (entry.category === '小炒与快餐') return /饭|面|粉|米线|快餐|便当|套餐|汉堡|饼|馍/.test(entry.name);
  return true;
}

export const mealBudgets = [10, 15, 20, 30, 50];

export function mealBudgetOptions(selected = '') {
  return '<option value="">不限预算</option>' + mealBudgets.map((budget) =>
    `<option value="${budget}"${String(budget) === selected ? ' selected' : ''}>${budget} 元以内</option>`).join('');
}

export function dishLocation(entry, hallName) {
  return [hallName && hallName + '食堂', entry.floor, entry.window]
    .filter((part) => part && !/未明确|待核|未知/.test(part)).join(' · ');
}

export function realDishPhoto(entry) {
  return /^\/api\/campus\/photos\/r-[a-f0-9-]{36}$/.test(entry.dishPhoto ?? '') ? entry.dishPhoto : '';
}

export function dishPicture(entry) {
  const photo = realDishPhoto(entry);
  if (photo) return { src: photo, label: '同学实拍' };
  if (entry.photoKind === 'ai' && /^\/assets\/(?:campus-food|verified-menu-food)\/[^\s]+$/.test(entry.photo)) {
    return { src: entry.photo, label: 'AI 示意图' };
  }
  return null;
}

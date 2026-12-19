export const mealSlots = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  late: '夜宵',
};

export const foodGroups = ['饭类', '粉面与馄饨', '饺子与面点', '小炒与快餐', '汤煲与火锅', '烧烤与串串', '小吃与卤味', '饮品与甜点', '其他'];

export const levels = [
  { title: '东九冲饭选手', points: 0, color: '#50634f' },
  { title: '窗口熟面孔', points: 35, color: '#52744f' },
  { title: '紫菘食堂向导', points: 100, color: '#986031' },
  { title: '光谷饭局发起人', points: 200, color: '#a44833' },
  { title: '华科干饭活地图', points: 350, color: '#713e42' },
];

export const pointsFor = { meal: 10, category: 15, discovery: 8 };

export function levelIndex(points) {
  return levels.findLastIndex((level) => points >= level.points);
}

export function campusDate(now = Date.now(), daysAgo = 0) {
  return new Date(now + (8 - daysAgo * 24) * 3_600_000).toISOString().slice(0, 10);
}

export function currentMeal(now = Date.now()) {
  const hour = new Date(now + 8 * 3_600_000).getUTCHours();
  if (hour < 5 || hour >= 21) return 'late';
  if (hour < 10) return 'breakfast';
  return hour < 16 ? 'lunch' : 'dinner';
}

export function foodGroup(entry) {
  if (/饺|锅贴|烧麦|包子|汤包|生煎/.test(entry.name)) return '饺子与面点';
  if (foodGroups.includes(entry.category)) return entry.category;
  if (/粥点与饮品/.test(entry.category)) return '饮品与甜点';
  if (/特色小吃|卤味与小菜/.test(entry.category)) return '小吃与卤味';
  if (/蒸菜|小碗菜|自选称重/.test(entry.category)) return '小炒与快餐';
  return '其他';
}

export function mealSlotOptions(selected = currentMeal()) {
  return Object.entries(mealSlots).map(([id, label]) =>
    `<option value="${id}"${id === selected ? ' selected' : ''}>${label}</option>`).join('');
}

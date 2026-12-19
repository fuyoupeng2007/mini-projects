const visitorKey = 'hust-food-visitor';
let visitor;

function browserVisitor() {
  try {
    const stored = localStorage.getItem(visitorKey);
    if (stored) return stored;
    visitor ??= crypto.randomUUID();
    localStorage.setItem(visitorKey, visitor);
    return visitor;
  } catch {
    return visitor ??= crypto.randomUUID();
  }
}

export function recordDishActivity(id, kind, saved) {
  void fetch('/api/campus/dish-activity/' + encodeURIComponent(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitor: browserVisitor(), kind, saved, changedAt: Date.now() }),
    keepalive: true,
  }).catch(() => {});
}

import { levels } from './journal-rules.js';

export async function journalRequest(action = '', body) {
  const suffix = action && !action.startsWith('?') ? '/' + action : action;
  const response = await fetch('/api/campus/journal' + suffix, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '饭卡暂时无法加载，请重试。');
  return result;
}

export function rewardText(result, saved, duplicate) {
  if (!result.changed) return duplicate;
  return [saved, result.earned > 0 && `+${result.earned} 积分`,
    result.leveledUp && `解锁「${levels[result.stats.level].title}」`].filter(Boolean).join(' · ');
}

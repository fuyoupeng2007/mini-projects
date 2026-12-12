import { categories, seedPosts } from '../data.js';

const categoryIds = new Set(categories.filter(({ id }) => id !== 'all').map(({ id }) => id));
const zones = new Set(['东校区', '西校区', '校外周边', '线上外卖']);
const seedIds = new Set(seedPosts.map(({ id }) => id));
const colors = ['#F9D99C', '#CFE8CF', '#F4D5C0', '#DED8F6', '#F7D9DF'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const photoLimit = 560 * 1024;
export const requestLimit = 800 * 1024;

export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function visitorId(request, required = true) {
  const visitor = request.headers.get('X-Food-Visitor')?.toLowerCase();
  if (uuid.test(visitor || '')) return visitor;
  if (!required) return '';
  throw new RequestError('浏览器身份失效，请刷新后重试。');
}

export function textField(value, label, limit) {
  if (typeof value !== 'string') throw new RequestError(`请填写${label}。`);
  const trimmed = value.trim();
  if (!trimmed) throw new RequestError(`请填写${label}。`);
  if (trimmed.length > limit) throw new RequestError(`${label}最多可填写 ${limit} 个字符。`);
  return trimmed;
}

export async function readBody(request, limit = requestLimit) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('请求格式不正确。', 415);
  }
  if (Number(request.headers.get('Content-Length')) > limit) {
    throw new RequestError('提交内容太大，请压缩照片后重试。', 413);
  }
  if (!request.body) throw new RequestError('提交内容为空。');

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let content = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        await reader.cancel();
        throw new RequestError('提交内容太大，请压缩照片后重试。', 413);
      }
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  let payload;
  try {
    payload = JSON.parse(content + decoder.decode());
  } catch {
    throw new RequestError('请求格式不正确。');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RequestError('请求格式不正确。');
  }
  return payload;
}

function readPhoto(value) {
  if (typeof value !== 'string' || !value.startsWith('data:image/jpeg;base64,')) {
    throw new RequestError('请上传一张照片。');
  }
  const encoded = value.slice('data:image/jpeg;base64,'.length);
  if (encoded.length > Math.ceil(photoLimit / 3) * 4) {
    throw new RequestError('照片太大，请换一张照片。', 413);
  }
  let decoded;
  try {
    decoded = atob(encoded);
  } catch {
    throw new RequestError('照片格式不正确。');
  }
  if (decoded.length > photoLimit) throw new RequestError('照片太大，请换一张照片。', 413);
  if (!decoded.startsWith('\xff\xd8\xff') || !decoded.endsWith('\xff\xd9')) {
    throw new RequestError('照片格式不正确。');
  }
  return Uint8Array.from(decoded, (byte) => byte.charCodeAt(0));
}

function authorFields(author, visitor) {
  const color = colors[parseInt(visitor.slice(-2), 16) % colors.length];
  const name = author?.length ? textField(author, '昵称', 24) : '喻园同学';
  return { author: name, color };
}

function postView(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    zone: row.zone,
    location: row.location,
    price: row.price,
    description: row.description,
    author: row.author,
    avatar: Array.from(row.author)[0],
    color: row.color,
    photo: `/api/photos/${row.id}`,
    tags: JSON.parse(row.tags),
    likes: 0,
    rating: row.rating,
    createdAt: row.created_at,
    comments: [],
  };
}

function voteDay() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function ensurePost(db, id) {
  if (typeof id === 'string' && seedIds.has(id)) return;
  if (typeof id !== 'string' || !uuid.test(id)) {
    throw new RequestError('没有找到这条美食记录。', 404);
  }
  const exists = await db.prepare('SELECT 1 FROM posts WHERE id = ?').bind(id).first();
  if (!exists) throw new RequestError('没有找到这条美食记录。', 404);
}

async function readFeed(db, visitor) {
  const today = voteDay();
  const [posts, rows, totals, ownReactions, dailyTotals, ownVote] = await db.batch([
    db.prepare('SELECT * FROM posts ORDER BY created_at DESC'),
    db.prepare('SELECT * FROM comments ORDER BY created_at ASC'),
    db.prepare(`SELECT post_id, count(*) AS count FROM reactions
      WHERE kind = 'liked' GROUP BY post_id`),
    db.prepare('SELECT post_id, kind FROM reactions WHERE visitor = ?').bind(visitor),
    db.prepare('SELECT choice, count(*) AS count FROM daily_votes WHERE day = ? GROUP BY choice').bind(today),
    db.prepare('SELECT choice FROM daily_votes WHERE day = ? AND visitor = ?').bind(today, visitor),
  ]);

  const comments = Object.create(null);
  for (const row of rows.results) {
    comments[row.post_id] ??= [];
    comments[row.post_id].push({
      id: row.id,
      author: row.author,
      avatar: Array.from(row.author)[0],
      color: row.color,
      text: row.text,
      createdAt: row.created_at,
    });
  }
  const likes = Object.fromEntries(totals.results.map(({ post_id, count }) => [post_id, count]));
  const reactions = Object.create(null);
  for (const { post_id, kind } of ownReactions.results) {
    reactions[post_id] ??= { liked: false, saved: false };
    reactions[post_id][kind] = true;
  }
  const counts = [34, 21, 13];
  for (const { choice, count } of dailyTotals.results) {
    counts[choice] += count;
  }
  return json({
    posts: posts.results.map(postView),
    comments,
    likes,
    reactions,
    votes: { counts, choice: ownVote.results[0]?.choice ?? null },
  });
}

function photoKey(id) {
  return `food-photos/${id}.jpg`;
}

async function createPost(env, body, visitor) {
  const { category, zone, price, rating } = body;
  if (!categoryIds.has(category)) throw new RequestError('请选择美食分类。');
  if (!zones.has(zone)) throw new RequestError('请选择所在区域。');
  if (!Number.isFinite(price) || price < 0 || price > 9999) {
    throw new RequestError('请输入 0 至 9999 元之间的价格。');
  }
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new RequestError('请选择 1 至 5 星的评分。');
  }
  const submittedTags = body.tags ?? [];
  if (!Array.isArray(submittedTags) || submittedTags.length > 6) {
    throw new RequestError('最多可以添加 6 个标签。');
  }
  const tags = [...new Set(submittedTags.map((tag) => textField(tag, '标签', 16)))];
  const post = {
    id: crypto.randomUUID(),
    title: textField(body.title, '菜名', 60),
    category,
    zone,
    location: textField(body.location, '地点', 100),
    price: Math.round(price * 100) / 100,
    description: textField(body.description, '分享内容', 700),
    ...authorFields(body.author, visitor),
    tags: JSON.stringify(tags),
    rating,
    created_at: Date.now(),
  };
  const key = photoKey(post.id);
  await env.BUCKET.put(key, readPhoto(body.photo), { httpMetadata: { contentType: 'image/jpeg' } });
  try {
    await env.DB.prepare(`INSERT INTO posts
      (id, title, category, zone, location, price, description, author, color, tags, rating, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(post.id, post.title, post.category, post.zone, post.location, post.price,
        post.description, post.author, post.color, post.tags, post.rating, post.created_at).run();
  } catch (error) {
    // Preserve the photo if the database write committed before the connection failed.
    try {
      const committed = await env.DB.prepare('SELECT 1 FROM posts WHERE id = ?').bind(post.id).first();
      if (committed) return json({ post: postView(post) }, 201);
      await env.BUCKET.delete(key);
    } catch (cleanupError) {
      console.error('Could not reconcile photo upload:', cleanupError);
    }
    throw error;
  }
  return json({ post: postView(post) }, 201);
}

async function readPhotoResponse(bucket, id) {
  const object = uuid.test(id) ? await bucket.get(photoKey(id)) : null;
  if (!object) throw new RequestError('没有找到这张照片。', 404);
  const headers = new Headers({
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  if (object.httpEtag) headers.set('ETag', object.httpEtag);
  return new Response(object.body, { headers });
}

export async function handleApi(request, env) {
  const path = new URL(request.url).pathname;
  try {
    const db = env.DB;
    if (request.method === 'GET') {
      if (path === '/api/feed') return await readFeed(db, visitorId(request, false));
      if (path.startsWith('/api/photos/')) {
        return await readPhotoResponse(env.BUCKET, path.slice('/api/photos/'.length));
      }
    }
    if (request.method !== 'POST' || !['/api/posts', '/api/comments', '/api/reactions', '/api/vote'].includes(path)) {
      throw new RequestError('没有找到这个操作。', 404);
    }
    const visitor = visitorId(request);
    const body = await readBody(request);
    if (path === '/api/posts') return await createPost(env, body, visitor);
    if (path === '/api/vote') {
      const { choice } = body;
      if (![0, 1, 2].includes(choice)) throw new RequestError('请先选择一项。');
      await db.prepare(`INSERT INTO daily_votes (day, visitor, choice) VALUES (?, ?, ?)
        ON CONFLICT (day, visitor) DO UPDATE SET choice = excluded.choice`)
        .bind(voteDay(), visitor, choice).run();
      return json({ ok: true });
    }

    await ensurePost(db, body.postId);
    if (path === '/api/comments') {
      const { author, color } = authorFields(body.author, visitor);
      const comment = textField(body.text, '评论', 350);
      await db.prepare(`INSERT INTO comments (id, post_id, author, color, text, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), body.postId, author, color, comment, Date.now()).run();
      return json({ ok: true }, 201);
    }

    const { postId, kind, value } = body;
    if (!['liked', 'saved'].includes(kind) || typeof value !== 'boolean') {
      throw new RequestError('这个互动操作无效。');
    }
    if (value) {
      await db.prepare('INSERT OR IGNORE INTO reactions (visitor, post_id, kind) VALUES (?, ?, ?)')
        .bind(visitor, postId, kind).run();
    } else {
      await db.prepare('DELETE FROM reactions WHERE visitor = ? AND post_id = ? AND kind = ?')
        .bind(visitor, postId, kind).run();
    }
    return json({ ok: true });
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    console.error('Campus food API failed:', error);
    return json({ error: '服务暂时不可用，请稍后重试。' }, 500);
  }
}

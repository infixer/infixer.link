import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { titleKey } from '../title.ts';
import { todayTitle } from './date.ts';
import { appendToPage, getSource, savePage, searchTitles } from './db.ts';
import { loadSearch } from './views.ts';

/**
 * 書き込み API。編集ホスト（Cloudflare Access 配下）でのみ到達できる。
 * 認可は hooks.server.ts で済ませてから渡される。
 */
type Env = { Bindings: Cloudflare.Env };

const MAX_BODY_CHARS = 500_000;

async function readJson(req: Request): Promise<Record<string, unknown>> {
	// JSON 以外を受け付けない → クロスオリジンからは必ずプリフライトになり CSRF を防げる
	if (!req.headers.get('content-type')?.startsWith('application/json')) {
		throw new HTTPException(415, { message: 'application/json only' });
	}
	const data: unknown = await req.json().catch(() => null);
	if (typeof data !== 'object' || data === null) {
		throw new HTTPException(400, { message: 'invalid json' });
	}
	return data as Record<string, unknown>;
}

function str(value: unknown, name: string, { optional = false } = {}): string {
	if (value === undefined && optional) return '';
	if (typeof value !== 'string')
		throw new HTTPException(400, { message: `${name} must be string` });
	if (value.length > MAX_BODY_CHARS) throw new HTTPException(413, { message: `${name} too large` });
	return value;
}

export const api = new Hono<Env>()
	.basePath('/api')
	.use(csrf())
	.get('/titles', async (c) => {
		const q = c.req.query('q') ?? '';
		return c.json(await searchTitles(c.env.DB, q));
	})
	// ヘッダーの検索窓のインクリメンタル検索
	.get('/search', async (c) => {
		const limit = Math.min(Math.max(Number(c.req.query('limit')) || 8, 1), 20);
		return c.json(await loadSearch(c.env.DB, c.req.query('q') ?? '', limit));
	})
	.get('/page', async (c) => {
		const title = c.req.query('title');
		if (!title) throw new HTTPException(400, { message: 'title required' });
		const page = await getSource(c.env.DB, titleKey(title));
		return page ? c.json(page) : c.json({ error: 'not found' }, 404);
	})
	.put('/page', async (c) => {
		const data = await readJson(c.req.raw);
		const title = str(data.title, 'title');
		const body = str(data.body, 'body');
		const baseRev = data.baseRev === null ? null : str(data.baseRev, 'baseRev');
		if (!titleKey(title)) throw new HTTPException(400, { message: 'empty title' });

		const result = await savePage(c.env.DB, { title, body, baseRev });
		return result.ok ? c.json({ rev: result.rev }) : c.json({ current: result.current }, 409);
	})
	.post('/append', async (c) => {
		const data = await readJson(c.req.raw);
		const text = str(data.text, 'text');
		const title = str(data.title, 'title', { optional: true }) || todayTitle();
		if (!text.trim()) throw new HTTPException(400, { message: 'empty text' });
		return c.json(await appendToPage(c.env.DB, { title, text }));
	})
	.onError((err, c) => {
		if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
		console.error(err);
		return c.json({ error: 'internal error' }, 500);
	});

import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { titleKey, titleProblem } from '../title.ts';
import { loadGoogleFont } from '../og/font.ts';
import { isDateTitle, todayTitle } from './date.ts';
import { ogObjectKey } from './og.ts';
import { appendToPage, getSource, renamePage, savePage, searchTitles } from './db.ts';
import { loadSearch } from './views.ts';

/**
 * 書き込み API。編集ホスト（Cloudflare Access 配下）でのみ到達できる。
 * 認可は hooks.server.ts で済ませてから渡される。
 */
type Env = { Bindings: Cloudflare.Env };

const MAX_BODY_CHARS = 500_000;
const MAX_OG_BYTES = 1_000_000;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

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
	// OGP 画像用のフォント（ブラウザで作るときに使う。Google Fonts から TTF のサブセットを中継）
	.get('/og/font', async (c) => {
		const weight = c.req.query('weight') === '700' ? 700 : 400;
		const text = (c.req.query('text') ?? '').slice(0, 300);
		if (!text) throw new HTTPException(400, { message: 'text required' });
		const font = await loadGoogleFont(text, weight);
		return c.body(font, 200, {
			'content-type': 'font/ttf',
			'cache-control': 'private, max-age=86400'
		});
	})
	// ブラウザで作った OGP 画像を保存する
	.put('/og', async (c) => {
		if (c.req.header('content-type') !== 'image/png') {
			throw new HTTPException(415, { message: 'image/png only' });
		}
		const title = c.req.query('title') ?? '';
		if (!titleKey(title)) throw new HTTPException(400, { message: 'title required' });
		const png = new Uint8Array(await c.req.arrayBuffer());
		if (png.byteLength > MAX_OG_BYTES) throw new HTTPException(413, { message: 'too large' });
		if (!PNG_SIGNATURE.every((b, i) => png[i] === b)) {
			throw new HTTPException(400, { message: 'not a png' });
		}
		await c.env.MEDIA.put(ogObjectKey(title), png, {
			httpMetadata: { contentType: 'image/png' }
		});
		return c.json({ ok: true });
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
	// ページの名前を変える（ほかのページのリンクも書き換える）
	.post('/rename', async (c) => {
		const data = await readJson(c.req.raw);
		const from = str(data.from, 'from');
		const to = str(data.to, 'to');
		if (!titleKey(from)) throw new HTTPException(400, { message: 'empty title' });
		// 日付ページはカレンダーと結びついているので名前を変えない
		if (isDateTitle(from))
			throw new HTTPException(400, { message: '日付のページは名前を変えられません' });
		const problem = titleProblem(to);
		if (problem) throw new HTTPException(400, { message: problem });
		const result = await renamePage(c.env.DB, { from, to });
		if (!result.ok) return c.json({ error: result.reason }, 409);
		// 古い名前の OGP 画像は使われなくなる（新しい名前の画像は次に開いたときに作られる）
		if (titleKey(from) !== titleKey(result.title)) {
			await c.env.MEDIA.delete(ogObjectKey(from));
		}
		return c.json(result);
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

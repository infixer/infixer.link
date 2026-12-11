/**
 * Cosense（Scrapbox）のページを、このサイトの記法（Markdown + [[ ]] + #タグ）に変換する。
 * 移行スクリプト（scripts/import-cosense.ts）から使う。
 *
 * - [ページ] → [[ページ]]、[[強調]] → **強調**、[* 太字] → **太字**、[/ 斜体] → *斜体*、[- 打消し] → ~~打消し~~
 * - 行頭の [** 見出し] → 見出し（*** 以上は ##、** は ###）
 * - [URL タイトル] / [タイトル URL] → [タイトル](URL)、[URL] → <URL>、画像の URL → ![](URL)
 * - [/自分のプロジェクト/ページ] → [[ページ]]、ほかのプロジェクト → scrapbox.io へのリンク
 * - [名前.icon] → [[名前]]、[$ 数式] → `数式`
 * - インデント → 箇条書き（深さは 1 段ずつしか増やさない。急に深くなると Markdown ではコードになるため）
 * - code:名前 → ``` のコードブロック、table:名前 → 表
 * - Markdown として別の意味になってしまう文字（* _ \ ~ や行頭の # - 1.）はエスケープする
 */

export type CosenseOptions = {
	/** 自分のプロジェクト名（/project/ページ へのリンクを内部リンクにする） */
	project: string;
	/** 画像の URL を差し替える（R2 に移したものなど）。null を返せば元の URL のまま */
	image?: (url: string) => string | null;
	/** アイコン（[名前.icon]）の画像。無ければページへのリンクにする */
	icon?: (name: string) => string | null;
};

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif|svg)(?:\?\S*)?$/i;
const GYAZO_PAGE = /^https:\/\/gyazo\.com\/([0-9a-f]{32})(?:\/(?:raw|max_size\/\d+))?$/i;
/** X のポストに付いた画像（拡張子がなく ?format= で形式を指定する） */
const X_MEDIA =
	/^https:\/\/pbs\.twimg\.com\/(?:media|card_img|amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb)\//;

export function isImageUrl(url: string): boolean {
	return IMAGE_EXT.test(url) || GYAZO_PAGE.test(url) || X_MEDIA.test(url);
}

/** 行頭のインデント（スペースとタブを 1 文字 1 段と数える。Cosense と同じ） */
function indentOf(line: string): number {
	return /^[ \t]*/.exec(line)![0].length;
}

/** text[start] の [ に対応する ] の位置（入れ子を数える）。なければ -1 */
function matchBracket(text: string, start: number): number {
	let depth = 0;
	for (let i = start; i < text.length; i++) {
		if (text[i] === '[') depth++;
		else if (text[i] === ']') {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

function escapeText(ch: string): string {
	return '*_\\~'.includes(ch) ? `\\${ch}` : ch;
}

function escapeLinkText(text: string): string {
	return text.replace(/[[\]*_\\~]/g, '\\$&');
}

function escapeUrl(url: string): string {
	return url.replace(/[()<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function codeSpan(text: string): string {
	const fence = text.includes('`') ? '``' : '`';
	return `${fence}${fence.length > 1 ? ' ' : ''}${text}${fence.length > 1 ? ' ' : ''}${fence}`;
}

class Converter {
	// Node の型だけ剥がす実行（scripts/）でも動くよう、引数プロパティは使わない
	private options: CosenseOptions;

	constructor(options: CosenseOptions) {
		this.options = options;
	}

	image(url: string, alt = ''): string {
		const gyazo = GYAZO_PAGE.exec(url);
		const fallback = gyazo ? `https://i.gyazo.com/${gyazo[1]}.png` : url;
		const src = this.options.image?.(url) ?? fallback;
		return `![${escapeLinkText(alt)}](${escapeUrl(src)})`;
	}

	/** [ ] の中身 */
	bracket(inner: string): string {
		// 装飾: [* 太字] [/ 斜体] [- 打消し] [*/ 太字斜体] など
		const deco = /^([*/\-_!#%{}<>~]+)\s([\s\S]*)$/.exec(inner);
		if (deco) {
			let body = this.inline(deco[2]);
			if (!body.trim()) return '';
			if (deco[1].includes('-')) body = `~~${body}~~`;
			if (deco[1].includes('/')) body = `*${body}*`;
			if (deco[1].includes('*')) body = `**${body}**`;
			return body;
		}
		// 数式
		if (inner.startsWith('$ ')) return codeSpan(inner.slice(2));
		// アイコン（Cosense ではページへのリンクを兼ねる）
		// 画像があれば小さな画像として出す（alt が .icon で終わるものを CSS で文字の大きさにする）
		const icon = /^([^[\]]+)\.icon(?:\*\d+)?$/.exec(inner);
		if (icon) {
			const src = this.options.icon?.(icon[1]);
			return src ? `![${escapeLinkText(icon[1])}.icon](${escapeUrl(src)})` : this.pageLink(icon[1]);
		}

		// URL を含むもの
		const urlFirst = /^(https?:\/\/\S+)(?:\s+([\s\S]+))?$/.exec(inner);
		const urlLast = urlFirst ? null : /^([\s\S]+?)\s+(https?:\/\/\S+)$/.exec(inner);
		if (urlFirst || urlLast) {
			const url = urlFirst ? urlFirst[1] : urlLast![2];
			const label = (urlFirst ? urlFirst[2] : urlLast![1])?.trim();
			if (!label) return isImageUrl(url) ? this.image(url) : `<${escapeUrl(url)}>`;
			// [画像URL リンクURL] は画像のリンク
			if (/^https?:\/\/\S+$/.test(label)) {
				const [img, href] = isImageUrl(url) ? [url, label] : [label, url];
				if (isImageUrl(img)) return `[${this.image(img)}](${escapeUrl(href)})`;
			}
			return `[${escapeLinkText(label)}](${escapeUrl(url)})`;
		}

		// ほかのプロジェクトへのリンク [/project/page]
		const external = /^\/([^/\s]+)(?:\/(.*))?$/.exec(inner);
		if (external) {
			const [, project, page = ''] = external;
			if (project === this.options.project && page) return this.pageLink(page);
			const href = `https://scrapbox.io/${project}/${page ? encodeURIComponent(page) : ''}`;
			return `[${escapeLinkText(inner)}](${href})`;
		}

		return this.pageLink(inner);
	}

	pageLink(title: string): string {
		const name = cosenseTitle(title);
		if (!name) return '\\[\\]';
		return `[[${name}]]`;
	}

	/** 1 行の中身（インデント・引用記号を除いたもの） */
	inline(text: string): string {
		let out = '';
		let i = 0;
		while (i < text.length) {
			const ch = text[i];
			const rest = text.slice(i);
			if (ch === '`') {
				const end = text.indexOf('`', i + 1);
				if (end > i) {
					out += text.slice(i, end + 1);
					i = end + 1;
					continue;
				}
			}
			if (ch === '[') {
				// [[強調]]
				if (text[i + 1] === '[') {
					const end = text.indexOf(']]', i + 2);
					if (end > 0) {
						const inner = this.inline(text.slice(i + 2, end));
						out += inner.trim() ? `**${inner}**` : '';
						i = end + 2;
						continue;
					}
				}
				const end = matchBracket(text, i);
				if (end > 0) {
					out += this.bracket(text.slice(i + 1, end));
					i = end + 1;
					continue;
				}
				out += '\\[';
				i++;
				continue;
			}
			if (ch === ']') {
				out += '\\]';
				i++;
				continue;
			}
			// 生の URL（Cosense は自動でリンクにする）。エスケープすると壊れるのでそのまま
			const url = /^https?:\/\/[^\s[\]]+/.exec(rest);
			if (url && (i === 0 || /[\s(（「『]/.test(text[i - 1]))) {
				out += isImageUrl(url[0]) ? this.image(url[0]) : url[0];
				i += url[0].length;
				continue;
			}
			// #タグ（このサイトでも同じ書き方。_ をエスケープすると壊れる）
			if (ch === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
				const tag = /^#[^\s#[\]]+/.exec(rest);
				if (tag) {
					out += tag[0];
					i += tag[0].length;
					continue;
				}
			}
			out += escapeText(ch);
			i++;
		}
		return out;
	}

	/** 行頭が Markdown のブロック記法と読まれないようにする */
	escapeBlockStart(md: string): string {
		if (/^#{1,6}(?:\s|$)/.test(md)) return `\\${md}`;
		if (/^\d+[.)](?:\s|$)/.test(md)) return md.replace(/^(\d+)([.)])/, '$1\\$2');
		if (/^[-+](?:\s|$)/.test(md)) return `\\${md}`;
		if (/^(?:-{3,}|={3,})\s*$/.test(md)) return `\\${md}`;
		if (md.startsWith('>')) return `\\${md}`;
		if (/^(?: {4}|\t)/.test(md)) return md.trimStart();
		return md;
	}

	/** 1 行の中身をブロックとして（見出し・引用を見分けて） */
	lineContent(content: string, topLevel: boolean): string {
		// 行全体が [** 見出し]
		const heading = /^\[(\*{2,})\s/.exec(content);
		if (topLevel && heading && matchBracket(content, 0) === content.length - 1) {
			const text = this.inline(content.slice(heading[0].length, -1)).trim();
			if (text) return `${heading[1].length >= 3 ? '##' : '###'} ${text}`;
		}
		if (content.startsWith('>')) {
			const quoted = this.inline(content.slice(1).trimStart());
			return quoted ? `> ${this.escapeBlockStart(quoted)}` : '>';
		}
		return this.escapeBlockStart(this.inline(content));
	}

	convert(lines: string[]): string {
		const out: string[] = [];
		/** 直前に出したブロックの種類（種類が変わるところに空行を入れる） */
		let prev: 'blank' | 'para' | 'quote' | 'list' | 'block' = 'blank';
		// prev は begin() の中でも変わる（TypeScript の絞り込みに頼らないよう関数で読む）
		const inList = () => prev === 'list';
		let listDepth = 0;
		/** 直前の箇条書きが引用だったときの深さ（続く引用の行は同じ項目の中に入れる） */
		let quoteDepth = 0;

		const begin = (kind: typeof prev) => {
			if (prev !== 'blank' && (kind !== prev || kind === 'block')) out.push('');
			if (kind !== 'list') listDepth = 0;
			quoteDepth = 0;
			prev = kind;
		};

		// 1 行目はタイトル
		for (let i = 1; i < lines.length; i++) {
			const line = lines[i];
			const indent = indentOf(line);
			const content = line.slice(indent);

			if (content.trim() === '') {
				if (prev !== 'blank') out.push('');
				prev = 'blank';
				listDepth = 0;
				continue;
			}

			// code:名前 と table:名前 は、それより深い行が中身
			const block = /^(code|table):(.*)$/.exec(content);
			if (block) {
				const body: string[] = [];
				// 空白だけの行も、インデントが深ければ中身（コードの中の空行）
				while (i + 1 < lines.length && indentOf(lines[i + 1]) > indent) {
					i++;
					body.push(lines[i].slice(indent + 1));
				}
				begin('block');
				if (block[1] === 'code') out.push(...this.codeBlock(block[2].trim(), body));
				else out.push(...this.table(block[2].trim(), body));
				continue;
			}

			if (indent === 0) {
				const md = this.lineContent(content, true);
				// 見出しは前後を空行で区切る
				begin(/^#{2,3} /.test(md) ? 'block' : md.startsWith('>') ? 'quote' : 'para');
				out.push(md);
				continue;
			}

			// 深さは 1 段ずつしか増やさない
			const depth = Math.min(indent, inList() ? listDepth + 1 : 1);
			const md = this.lineContent(content, false);
			const pad = '  '.repeat(depth - 1);
			if (inList() && md.startsWith('>') && quoteDepth === depth) {
				// 複数行の引用は 1 つの項目の中の 1 つの引用にする
				out.push(`${pad}  ${md}`);
				listDepth = depth;
				continue;
			}
			begin('list');
			listDepth = depth;
			quoteDepth = md.startsWith('>') ? depth : 0;
			out.push(`${pad}- ${md}`);
		}

		return (
			out
				.join('\n')
				.replace(/\n{3,}/g, '\n\n')
				.trim() + '\n'
		);
	}

	codeBlock(name: string, body: string[]): string[] {
		const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1] ?? name;
		const lang = /^[\w+-]+$/.test(ext) ? ext.toLowerCase() : '';
		const fence = body.some((l) => l.includes('```')) ? '~~~~' : '```';
		const label = lang === name.toLowerCase() || !name ? [] : [`\`${name}\``];
		return [...label, `${fence}${lang}`, ...body, fence];
	}

	table(name: string, body: string[]): string[] {
		const rows = body.map((row) =>
			row.split('\t').map((cell) => this.inline(cell.trim()).replace(/\|/g, '\\|'))
		);
		if (rows.length === 0) return name ? [`**${escapeLinkText(name)}**`] : [];
		const width = Math.max(...rows.map((r) => r.length));
		const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
		const line = (r: string[]) => `| ${pad(r).join(' | ')} |`;
		return [
			...(name ? [`**${escapeLinkText(name)}**`, ''] : []),
			line(rows[0]),
			`|${' --- |'.repeat(width)}`,
			...rows.slice(1).map(line)
		];
	}
}

/**
 * Cosense のタイトルを、このサイトで使える名前にする。
 * [ ] | はリンクの記号とぶつかるので全角にする（ページ名とリンクの両方に同じ変換をかける）
 */
export function cosenseTitle(title: string): string {
	return title
		.trim()
		.replace(/\|/g, '｜')
		.replace(/\[/g, '［')
		.replace(/\]/g, '］')
		.replace(/\s+/g, ' ');
}

/** Cosense のページ（行の配列。1 行目はタイトル）を本文に変換する */
export function convertCosensePage(lines: string[], options: CosenseOptions): string {
	return new Converter(options).convert(lines);
}

/** 本文中の画像 URL（R2 に移すもの）を集める */
export function collectImageUrls(lines: string[]): string[] {
	const urls = new Set<string>();
	for (const line of lines.slice(1)) {
		for (const m of line.matchAll(/https?:\/\/[^\s[\]]+/g)) {
			if (isImageUrl(m[0])) urls.add(m[0]);
		}
	}
	return [...urls];
}

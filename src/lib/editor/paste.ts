/**
 * 貼り付け・ドロップ。
 * - 画像：送り終わるまで「送信中…」を出し、終わったらその場所に ![](/files/img/…) を入れる
 * - X のポストの URL だけを貼ったとき：中身を取って引用ブロック（x-post.ts の形）に置き換える
 * 待っている間に本文を書き進めても、入れる場所は編集に合わせて動く。
 */
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { parseStatusUrl, xPostMarkdown, type XPost } from '../x-post.ts';

export type PasteOptions = {
	/** 画像を送って、本文に書くパス（/files/img/…）を返す */
	uploadImage: (file: File) => Promise<string>;
	fetchXPost: (url: string) => Promise<XPost | null>;
	onError: (message: string) => void;
};

type Pending = { id: number; pos: number; label: string; assoc: -1 | 1 };

const addPending = StateEffect.define<Pending>();
const removePending = StateEffect.define<number>();

class PendingWidget extends WidgetType {
	constructor(readonly label: string) {
		super();
	}
	eq(other: PendingWidget) {
		return other.label === this.label;
	}
	toDOM() {
		const el = document.createElement('span');
		el.className = 'cm-pending';
		el.textContent = this.label;
		return el;
	}
}

const pendingField = StateField.define<Pending[]>({
	create: () => [],
	update(list, tr) {
		let next = tr.docChanged
			? list.map((p) => ({ ...p, pos: tr.changes.mapPos(p.pos, p.assoc) }))
			: list;
		for (const e of tr.effects) {
			if (e.is(addPending)) next = [...next, e.value];
			if (e.is(removePending)) next = next.filter((p) => p.id !== e.value);
		}
		return next;
	},
	provide: (field) =>
		EditorView.decorations.from(field, (list) =>
			Decoration.set(
				list.map((p) =>
					Decoration.widget({ widget: new PendingWidget(p.label), side: p.assoc }).range(p.pos)
				),
				true
			)
		)
});

let seq = 0;

function where(view: EditorView, id: number): number | null {
	return view.state.field(pendingField).find((p) => p.id === id)?.pos ?? null;
}

async function insertImage(view: EditorView, file: File, pos: number, options: PasteOptions) {
	const id = ++seq;
	view.dispatch({ effects: addPending.of({ id, pos, label: '画像を送信中…', assoc: 1 }) });
	try {
		const path = await options.uploadImage(file);
		const at = where(view, id);
		if (at === null) return;
		view.dispatch({ changes: { from: at, insert: `![](${path})` }, effects: removePending.of(id) });
	} catch (error) {
		view.dispatch({ effects: removePending.of(id) });
		options.onError(error instanceof Error ? error.message : '画像を送れませんでした');
	}
}

/** 項目の行（`- ` `1. ` など） */
const ITEM = /^[ \t]*(?:[-*+]|\d+[.)])(?:[ \t]|$)/;

/**
 * ポストの引用ブロック（block）で URL の行を置き換えるときに入れる文字と、その先頭からのカーソルの位置。
 * prefix は URL の前（字下げと `- `）、next は次の行（最後の行なら null）。
 * 引用のすぐ次の行に書いたものは Markdown では引用の続きになるので:
 * - 箇条書きの中なら、次の行を同じ深さの新しい項目にして、そこから書けるようにする
 *   （すぐ下がもう項目なら何も足さない。項目は引用の続きにならない）
 * - それ以外は空行で区切る
 */
export function xPostReplacement(
	block: string,
	prefix: string,
	next: string | null
): { insert: string; cursor: number } {
	const blank = next !== null && next.trim() === '';
	if (/[-*+]/.test(prefix)) {
		if (next !== null && ITEM.test(next)) return { insert: block, cursor: block.length };
		if (next === null || blank) {
			const insert = `${block}\n${prefix}`;
			return { insert, cursor: insert.length };
		}
		return { insert: `${block}\n`, cursor: block.length };
	}
	if (next === null) {
		const insert = `${block}\n\n`;
		return { insert, cursor: insert.length };
	}
	return { insert: blank ? block : `${block}\n`, cursor: block.length };
}

/** URL だけの行なら、行ごと引用ブロックに置き換える（リストの中なら同じ字下げで） */
async function expandXPost(view: EditorView, url: string, end: number, options: PasteOptions) {
	const id = ++seq;
	view.dispatch({ effects: addPending.of({ id, pos: end, label: 'ポストを取得中…', assoc: -1 }) });
	const post = await options.fetchXPost(url).catch(() => null);
	const at = where(view, id);
	view.dispatch({ effects: removePending.of(id) });
	if (!post || at === null) return;
	const { doc } = view.state;
	const start = at - url.length;
	if (start < 0 || doc.sliceString(start, at) !== url) return;
	const line = doc.lineAt(start);
	const before = line.text.slice(0, start - line.from);
	const after = line.text.slice(at - line.from);
	if (!/^[ \t]*(?:[-*+][ \t]+)?$/.test(before) || after.trim() !== '') return;
	const next = line.number === doc.lines ? null : doc.line(line.number + 1).text;
	const { insert, cursor } = xPostReplacement(xPostMarkdown(post, before), before, next);
	const selection = view.state.selection.main;
	const follow = selection.empty && selection.head === at;
	view.dispatch({
		changes: { from: line.from, to: line.to, insert },
		selection: follow ? { anchor: line.from + cursor } : undefined
	});
}

function imageFiles(list: FileList | undefined | null): File[] {
	return [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
}

export function pasteHandlers(options: PasteOptions): Extension {
	return [
		pendingField,
		EditorView.domEventHandlers({
			paste(event, view) {
				const files = imageFiles(event.clipboardData?.files);
				const { from, to } = view.state.selection.main;
				if (files.length > 0) {
					event.preventDefault();
					view.dispatch({ changes: { from, to }, selection: { anchor: from } });
					for (const file of files) void insertImage(view, file, from, options);
					return true;
				}
				const text = event.clipboardData?.getData('text/plain').trim() ?? '';
				if (!parseStatusUrl(text)) return false;
				event.preventDefault();
				view.dispatch({
					changes: { from, to, insert: text },
					selection: { anchor: from + text.length },
					userEvent: 'input.paste'
				});
				void expandXPost(view, text, from + text.length, options);
				return true;
			},
			drop(event, view) {
				const files = imageFiles(event.dataTransfer?.files);
				if (files.length === 0) return false;
				event.preventDefault();
				const pos =
					view.posAtCoords({ x: event.clientX, y: event.clientY }) ??
					view.state.selection.main.head;
				for (const file of files) void insertImage(view, file, pos, options);
				return true;
			}
		})
	];
}

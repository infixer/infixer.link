/**
 * Tab / Shift+Tab で箇条書きを作る・深くする・浅くする（Cosense の字下げと同じ感覚）。
 *
 * - Tab：ふつうの行は箇条書き（`- `）にする。箇条書きの行は 1 段（空白 2 つ）深くする
 * - Shift+Tab：箇条書きの行は 1 段浅くする。いちばん浅い行は `- ` を外してふつうの行に戻す
 * - 深さを変えると、その下にぶら下がっている行もいっしょに動く（Markdown の入れ子が崩れないように）
 * - すぐ上の項目より 2 段以上は深くしない（深すぎると Markdown ではコードブロックになってしまう）
 * - コードブロックの中では、ふつうの字下げ（空白 2 つ）
 *
 * Tab をエディタが受け取るので、キーボードでエディタから出るときは Esc を押してから Tab（CodeMirror の機能）。
 */
import { EditorSelection, Prec, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentLess, indentMore } from '@codemirror/commands';
import { codeLines } from './live.ts';

const UNIT = '  ';
/** 箇条書きの行（`- ` `* ` `+ ` `1. ` `1) `。中身がまだない `-` だけの行も） */
const ITEM = /^([ \t]*)([-*+]|\d+[.)])(?:[ \t]+|$)/;

/** 1 行の書き換え（行頭からの位置） */
export type LineEdit = { line: number; from: number; to: number; insert: string };

function leading(text: string): number {
	return /^[ \t]*/.exec(text)![0].length;
}

/**
 * 項目をどこまで深くできるか（行頭の空白の数）。上にある一番近い項目より 1 段深いところまで。
 * 間に字下げのない地の文があれば、入れ子にはできない（0）
 */
function maxIndent(lines: string[], n: number): number {
	for (let k = n - 1; k >= 0; k--) {
		const text = lines[k];
		if (!text.trim()) continue;
		const item = ITEM.exec(text);
		if (item) return item[1].length + UNIT.length;
		if (leading(text) === 0) return 0;
	}
	return 0;
}

/** n 行目にぶら下がっている行（より深く字下げされた、空行までの続き） */
function children(lines: string[], n: number, indent: number): number[] {
	const out: number[] = [];
	for (let k = n + 1; k < lines.length; k++) {
		const text = lines[k];
		if (!text.trim() || leading(text) <= indent) break;
		out.push(k);
	}
	return out;
}

/** 行頭の空白を最大 count 文字消す（タブは 1 つで 1 段） */
function dedentBy(text: string, count: number): number {
	if (text.startsWith('\t')) return 1;
	return Math.min(count, /^ */.exec(text)![0].length);
}

/**
 * Tab（dir = 1）・Shift+Tab（dir = -1）で各行をどう書き換えるか。
 * lines は文書の全行、targets は選択範囲にかかる行（小さい順）、code はコードブロックの行か。
 * コードブロックの外の行が 1 つもなければ null（ふつうの字下げにまかせる）
 */
export function planListIndent(
	lines: string[],
	targets: number[],
	dir: 1 | -1,
	code: (line: number) => boolean
): LineEdit[] | null {
	const prose = targets.filter((n) => !code(n));
	if (prose.length === 0) return null;

	const next = [...lines];
	const done = new Set<number>();
	const edits: LineEdit[] = [];
	const edit = (line: number, from: number, to: number, insert: string) => {
		edits.push({ line, from, to, insert });
		next[line] = next[line].slice(0, from) + insert + next[line].slice(to);
		done.add(line);
	};

	for (const n of prose) {
		if (done.has(n)) continue; // 親といっしょにもう動かした
		const text = lines[n];
		const item = ITEM.exec(text);
		const indent = leading(text);

		if (dir === 1) {
			if (!item) {
				edit(n, indent, indent, '- ');
				continue;
			}
			done.add(n);
			if (indent + UNIT.length > maxIndent(next, n)) continue;
			for (const k of [n, ...children(lines, n, indent)]) edit(k, 0, 0, UNIT);
		} else {
			done.add(n);
			if (item && indent === 0) {
				edit(n, 0, item[0].length, '');
				continue;
			}
			const remove = dedentBy(text, UNIT.length);
			if (remove === 0) continue;
			edit(n, 0, remove, '');
			if (!item) continue;
			for (const k of children(lines, n, indent)) {
				const r = dedentBy(lines[k], remove);
				if (r > 0) edit(k, 0, r, '');
			}
		}
	}
	return edits;
}

/** 選択範囲にかかる行の番号（0 始まり、重複なし、小さい順） */
function selectedLines(state: EditorState): number[] {
	const set = new Set<number>();
	for (const range of state.selection.ranges) {
		const first = state.doc.lineAt(range.from).number;
		// 次の行の頭までを選んでいるときは、その行は含めない
		const endLine = state.doc.lineAt(range.to);
		const last =
			range.to > range.from && endLine.from === range.to ? endLine.number - 1 : endLine.number;
		for (let n = first; n <= Math.max(first, last); n++) set.add(n - 1);
	}
	return [...set].toSorted((a, b) => a - b);
}

function run(view: EditorView, dir: 1 | -1): boolean {
	const { state } = view;
	const lines = state.doc.toJSON();
	const kinds = codeLines(state.doc);
	const edits = planListIndent(lines, selectedLines(state), dir, (n) => kinds[n + 1] > 0);
	if (edits === null) return dir === 1 ? indentMore(view) : indentLess(view);
	if (edits.length === 0) return true; // これ以上深く・浅くできない。Tab でフォーカスを逃がさない

	const changes = state.changes(
		edits.map((e) => {
			const line = state.doc.line(e.line + 1);
			return { from: line.from + e.from, to: line.from + e.to, insert: e.insert };
		})
	);
	// 行頭に `- ` を入れたとき、カーソルは記号の後ろ（すぐ続きを書ける）に
	const selection = EditorSelection.create(
		state.selection.ranges.map((r) =>
			EditorSelection.range(changes.mapPos(r.anchor, 1), changes.mapPos(r.head, 1))
		),
		state.selection.mainIndex
	);
	view.dispatch({
		changes,
		selection,
		userEvent: dir === 1 ? 'input.indent' : 'delete.dedent',
		scrollIntoView: true
	});
	return true;
}

export function listIndent(): Extension {
	return Prec.high(
		keymap.of([{ key: 'Tab', run: (view) => run(view, 1), shift: (view) => run(view, -1) }])
	);
}

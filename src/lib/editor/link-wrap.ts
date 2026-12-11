/**
 * 範囲を選んで [ を押すと、選んだ文字をリンク（[[…]]）にする（Cosense と同じ操作）。
 * 日本語入力中に [ を押すと「 が入力されるので、それも同じに扱う。
 */
import { EditorSelection, Prec, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

/** [ キーで入る文字（半角・日本語入力の「・全角の［） */
const OPENERS = new Set(['[', '「', '［']);

/** リンクにできる文字列か（空・改行・リンクの記号を含むものは不可） */
function linkable(text: string): boolean {
	return text.trim() !== '' && !/[\n[\]|]/.test(text);
}

/** 前後の空白はリンクの外に残す */
function wrap(text: string): string {
	const inner = text.trim();
	const start = text.indexOf(inner);
	return `${text.slice(0, start)}[[${inner}]]${text.slice(start + inner.length)}`;
}

/** 選択範囲をすべてリンクにする。選択がない・リンクにできない範囲があるときは何もしない */
function wrapSelection(view: EditorView): boolean {
	const { state } = view;
	const ranges = state.selection.ranges;
	if (ranges.some((r) => r.empty || !linkable(state.sliceDoc(r.from, r.to)))) return false;
	view.dispatch(
		state.changeByRange((range) => {
			const insert = wrap(state.sliceDoc(range.from, range.to));
			const end = range.from + insert.trimEnd().length;
			return {
				changes: { from: range.from, to: range.to, insert },
				range: EditorSelection.cursor(end)
			};
		}),
		{ userEvent: 'input.link', scrollIntoView: true }
	);
	return true;
}

/** 日本語入力が始まった時点の選択（入力が始まると選択していた文字は消える） */
function singleSelection(state: EditorState): { from: number; text: string } | null {
	if (state.selection.ranges.length !== 1) return null;
	const { from, to } = state.selection.main;
	const text = state.sliceDoc(from, to);
	return from !== to && linkable(text) ? { from, text } : null;
}

export function linkWrap(): Extension {
	let composing: { from: number; text: string } | null = null;

	return [
		// 補完や既定のキー操作より先に見る
		Prec.high(keymap.of([{ key: '[', run: wrapSelection }])),
		EditorView.domEventHandlers({
			compositionstart(_event, view) {
				composing = singleSelection(view.state);
				return false;
			},
			compositionend(event, view) {
				const selected = composing;
				composing = null;
				if (!selected || !OPENERS.has(event.data)) return false;
				// CodeMirror が確定した「を取り込んだあとで、それをリンクに置き換える
				const replace = (tries: number) => {
					const end = selected.from + event.data.length;
					if (view.state.sliceDoc(selected.from, end) !== event.data) {
						if (tries > 0) setTimeout(() => replace(tries - 1), 20);
						return;
					}
					const insert = wrap(selected.text);
					view.dispatch({
						changes: { from: selected.from, to: end, insert },
						selection: EditorSelection.cursor(selected.from + insert.trimEnd().length),
						userEvent: 'input.link',
						scrollIntoView: true
					});
				};
				setTimeout(() => replace(5), 0);
				return false;
			}
		})
	];
}

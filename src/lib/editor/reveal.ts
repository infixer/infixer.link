/**
 * 被リンクから飛んできたとき（URL が #ref-…）、このページの中でリンクしている箇所まで送り、そのリンクに印を付ける。
 * 印は公開側の :target（src/app.css）と同じ見え方で、書きはじめる（エディタにフォーカスする・本文を変える）と消える。
 * フォーカスはしない（スマホでキーボードが出て、見たかった箇所が隠れるので）
 */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { findPageLink } from './live.ts';

const setReveal = StateEffect.define<{ from: number; to: number } | null>();
const revealMark = Decoration.mark({ class: 'cm-reveal' });

const revealField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, tr) {
		for (const e of tr.effects) {
			if (e.is(setReveal)) {
				value = e.value
					? Decoration.set([revealMark.range(e.value.from, e.value.to)])
					: Decoration.none;
			}
		}
		return tr.docChanged ? Decoration.none : value;
	},
	provide: (f) => EditorView.decorations.from(f)
});

export function linkReveal() {
	return [
		revealField,
		EditorView.focusChangeEffect.of((_state, focusing) => (focusing ? setReveal.of(null) : null))
	];
}

/** key のページへ最初にリンクしている箇所を見せる。見つからなければ何もせず false */
export function revealLink(view: EditorView, key: string): boolean {
	const link = findPageLink(view.state.doc, key);
	if (!link) return false;
	view.dispatch({
		// あとでフォーカスしたとき（Tab で入ったときなど）も、その箇所から書ける
		selection: { anchor: link.from },
		effects: [setReveal.of(link), EditorView.scrollIntoView(link.from, { y: 'center' })]
	});
	return true;
}

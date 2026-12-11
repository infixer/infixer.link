import {
	Decoration,
	MatchDecorator,
	ViewPlugin,
	type DecorationSet,
	type EditorView,
	type ViewUpdate
} from '@codemirror/view';

/**
 * 軽量ハイライト。@codemirror/lang-markdown は HTML/CSS/JS のパーサーまで連れてきて重いので、
 * 書くときに見えてほしいもの（リンク・タグ・URL・見出し・引用）だけを正規表現で色付けする。
 */
const rules: [RegExp, string][] = [
	[/\[\[[^\]\n]+\]\]/, 'cm-x-link'],
	[/(?<=^|\s)#[^\s#[\]]+/, 'cm-x-tag'],
	[/https?:\/\/[^\s<>)\]]+/, 'cm-x-url'],
	[/^#{1,6} .*/, 'cm-x-heading'],
	[/^\s*>.*/, 'cm-x-quote']
];

const combined = new RegExp(rules.map(([re]) => `(${re.source})`).join('|'), 'g');
const marks = rules.map(([, cls]) => Decoration.mark({ class: cls }));

const decorator = new MatchDecorator({
	regexp: combined,
	decoration: (match) => marks[match.slice(1).findIndex((g) => g !== undefined)]
});

export const lightHighlight = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = decorator.createDeco(view);
		}
		update(update: ViewUpdate) {
			this.decorations = decorator.updateDeco(update, this.decorations);
		}
	},
	{ decorations: (v) => v.decorations }
);

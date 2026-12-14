/**
 * ⌘I（Mac 以外は Ctrl+I）で自分のアイコンを入れる。
 * 中身は Cosense の [rkasu.icon] を移したもので、移したページと同じ書き方にする。
 */
import { Prec, type Extension } from '@codemirror/state';
import { keymap, type EditorView } from '@codemirror/view';

export const MY_ICON = '![rkasu.icon](/files/gyazo/4a1fac62407101da70f1c75d95f76f47.webp)';

/** カーソルの位置に（選んでいればそこを置き換えて）アイコンを入れる */
export function insertIcon(view: EditorView): boolean {
	view.dispatch(view.state.replaceSelection(MY_ICON), {
		userEvent: 'input.icon',
		scrollIntoView: true
	});
	return true;
}

/** Mod は Mac では ⌘、ほかでは Ctrl。CodeMirror の既定の Mod-i（構文の親を選ぶ）より優先する */
export function iconKey(): Extension {
	return Prec.high(keymap.of([{ key: 'Mod-i', run: insertIcon }]));
}

import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '../markup/index.ts';
import { MY_ICON } from './icon.ts';

describe('自分のアイコン（Ctrl+I）', () => {
	it('公開側でもアイコン（名前だけの alt と icon クラス）として描かれる', () => {
		const html = renderHtml(`コメント${MY_ICON}`);
		expect(html).toContain('alt="rkasu"');
		expect(html).toContain('class="icon"');
	});

	it('選んだ範囲を置き換え、カーソルはアイコンの後ろに来る', () => {
		const state = EditorState.create({ doc: 'あいう', selection: { anchor: 1, head: 2 } });
		const next = state.update(state.replaceSelection(MY_ICON)).state;
		expect(next.doc.toString()).toBe(`あ${MY_ICON}う`);
		expect(next.selection.main.head).toBe(1 + MY_ICON.length);
	});
});

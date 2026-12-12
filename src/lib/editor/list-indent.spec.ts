import { describe, expect, it } from 'vitest';
import { planListEnter, planListIndent, type LineEdit } from './list-indent.ts';

/** 書き換えを当てた結果の本文 */
function apply(text: string, targets: number[], dir: 1 | -1, code: number[] = []): string | null {
	const lines = text.split('\n');
	const edits = planListIndent(lines, targets, dir, (n) => code.includes(n));
	if (edits === null) return null;
	const out = [...lines];
	// 同じ行の書き換えは 1 つだけなので、行ごとに当てればよい
	for (const e of edits as LineEdit[]) {
		out[e.line] = out[e.line].slice(0, e.from) + e.insert + out[e.line].slice(e.to);
	}
	return out.join('\n');
}

describe('Tab', () => {
	it('ふつうの行は箇条書きになる', () => {
		expect(apply('買い物', [0], 1)).toBe('- 買い物');
		expect(apply('', [0], 1)).toBe('- ');
	});

	it('字下げだけの続きの行は、その深さの箇条書きになる', () => {
		expect(apply('- a\n  続き', [1], 1)).toBe('- a\n  - 続き');
	});

	it('箇条書きの行は 1 段深くなる', () => {
		expect(apply('- a\n- b', [1], 1)).toBe('- a\n  - b');
		expect(apply('- a\n  - b\n  - c', [2], 1)).toBe('- a\n  - b\n    - c');
	});

	it('上の項目より 2 段以上は深くしない', () => {
		expect(apply('- a\n  - b', [1], 1)).toBe('- a\n  - b');
		// 上に項目がなければ入れ子にできない
		expect(apply('地の文\n- a', [1], 1)).toBe('地の文\n- a');
		expect(apply('- a', [0], 1)).toBe('- a');
	});

	it('ぶら下がっている行もいっしょに深くなる', () => {
		expect(apply('- a\n- b\n  - c\n  > 引用\n- d', [1], 1)).toBe(
			'- a\n  - b\n    - c\n    > 引用\n- d'
		);
	});

	it('複数行を選ぶと、それぞれ 1 段ずつ深くなる', () => {
		expect(apply('- a\n- b\n- c', [1, 2], 1)).toBe('- a\n  - b\n  - c');
		expect(apply('a\nb', [0, 1], 1)).toBe('- a\n- b');
	});

	it('コードブロックの中だけならふつうの字下げにまかせる（null）', () => {
		expect(apply('```\ncode\n```', [1], 1, [0, 1, 2])).toBeNull();
	});

	it('コードブロックの行は箇条書きにしない', () => {
		expect(apply('a\n```', [0, 1], 1, [1])).toBe('- a\n```');
	});
});

describe('Shift+Tab', () => {
	it('箇条書きの行は 1 段浅くなり、ぶら下がっている行もいっしょに動く', () => {
		expect(apply('- a\n  - b\n    - c\n- d', [1], -1)).toBe('- a\n- b\n  - c\n- d');
	});

	it('いちばん浅い項目は - を外してふつうの行に戻す', () => {
		expect(apply('- 買い物', [0], -1)).toBe('買い物');
		expect(apply('1. 一つめ', [0], -1)).toBe('一つめ');
		expect(apply('- ', [0], -1)).toBe('');
	});

	it('字下げされたふつうの行は空白を減らす。字下げのない行はそのまま', () => {
		expect(apply('    続き', [0], -1)).toBe('  続き');
		expect(apply('地の文', [0], -1)).toBe('地の文');
	});

	it('タブで字下げした行はタブを 1 つ外す', () => {
		expect(apply('- a\n\t- b', [1], -1)).toBe('- a\n- b');
	});
});

/** text の中の | にカーソルを置いて Enter を押した結果（| はカーソルの位置）。null ならふつうの改行 */
function enter(text: string, code: number[] = []): string | null {
	const offset = text.indexOf('|');
	const lines = text.replace('|', '').split('\n');
	let n = 0;
	let col = offset;
	while (col > lines[n].length) col -= lines[n++].length + 1;
	const plan = planListEnter(lines, n, col, (k) => code.includes(k));
	if (plan === null) return null;
	if (plan.kind === 'continue') {
		const line = lines[n];
		lines[n] = line.slice(0, plan.from) + plan.insert + '|' + line.slice(plan.to);
		return lines.join('\n');
	}
	const out = [...lines];
	for (const e of plan.edits) {
		out[e.line] = out[e.line].slice(0, e.from) + e.insert + out[e.line].slice(e.to);
	}
	out[n] += '|';
	return out.join('\n');
}

describe('Enter', () => {
	it('箇条書きの行なら、次の行も同じ深さの箇条書き', () => {
		expect(enter('- 牛乳|')).toBe('- 牛乳\n- |');
		expect(enter('- a\n  - 卵|')).toBe('- a\n  - 卵\n  - |');
		expect(enter('* a|')).toBe('* a\n* |');
	});

	it('番号は 1 つ進む', () => {
		expect(enter('1. 一|')).toBe('1. 一\n2. |');
		expect(enter('9) 九|')).toBe('9) 九\n10) |');
	});

	it('チェックボックスも続く（チェックは外れた状態で）', () => {
		expect(enter('- [x] 済み|')).toBe('- [x] 済み\n- [ ] |');
	});

	it('途中で押すと、後ろの文字は次の項目へ', () => {
		expect(enter('- 牛乳| 卵')).toBe('- 牛乳\n- |卵');
	});

	it('中身のない項目で押すと 1 段浅くなり、いちばん浅ければ箇条書きを抜ける', () => {
		expect(enter('- a\n  - |')).toBe('- a\n- |');
		expect(enter('- a\n- |')).toBe('- a\n|');
		expect(enter('- [ ] |')).toBe('|');
	});

	it('ふつうの行・記号の前・コードブロックの中では何もしない', () => {
		expect(enter('地の文|')).toBeNull();
		expect(enter('|- a')).toBeNull();
		expect(enter('```\n- a|\n```', [0, 1, 2])).toBeNull();
	});
});

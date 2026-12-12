import type { LayoutServerLoad } from './$types';

/** テーマは切り替えたあと invalidate('app:theme') でここだけ読み直す（編集側） */
export const load: LayoutServerLoad = ({ locals, depends }) => {
	depends('app:theme');
	return { theme: locals.theme };
};

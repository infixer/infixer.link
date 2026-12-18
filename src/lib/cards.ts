/** 画面に渡すデータの型（サーバーで作って、クライアントでは表示するだけ） */

export type Card = {
	/** タイトルの上に小さく出す（「1年前」など） */
	label?: string;
	title: string;
	excerpt: string;
	image: string | null;
	/** 更新日（2026/12/11） */
	date: string;
	/** ピン留めしている（トップの一覧でだけ付く） */
	pinned?: boolean;
};

/** 「n年前の今日」 */
export type PastDay = Card & { yearsAgo: number };

export type TwoHopGroup = {
	/** ほかのページからも張られているリンク先なので、いつも行き先がある */
	via: { title: string };
	pages: Card[];
};

export type SearchResult = {
	title: string;
	date: string;
	snippet: string;
	titleHit: boolean;
};

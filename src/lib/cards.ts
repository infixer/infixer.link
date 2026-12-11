/** 画面に渡すデータの型（サーバーで作って、クライアントでは表示するだけ） */

export type Card = {
	title: string;
	excerpt: string;
	image: string | null;
	/** 更新日（2026/12/11） */
	date: string;
};

export type TwoHopGroup = {
	via: { title: string; exists: boolean };
	pages: Card[];
};

export type SearchResult = {
	title: string;
	date: string;
	snippet: string;
	titleHit: boolean;
};

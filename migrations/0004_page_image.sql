-- カードのサムネと OGP の画像（本文のいちばん最初の画像。markup/summary.ts の firstImage）。保存のたびに作る派生データ。
-- NULL はまだ求めていない（そのページは本文の冒頭から探す）、'' は画像なし。
-- すでにあるページの分は scripts/page-images.ts で埋める。
ALTER TABLE pages ADD COLUMN image TEXT;

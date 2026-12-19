-- X のポストのカードで、取れなかったと記録したもの（ok = 0）を消す。
-- 2026-12 に syndication がサーバーからの問い合わせに 403 を返すようになり、その間に開いた X の URL は
-- 「取れなかった」と記録され、7 日間は取り直さない。FxTwitter・VxTwitter からも取るようにしたので、
-- 次にエディタで開いたときにすぐ取り直させる。取れなかった行は中身が空なので、消しても失うものはない
DELETE FROM link_cards
WHERE ok = 0
	AND (url LIKE 'http%://%x.com/%/status%' OR url LIKE 'http%://%twitter.com/%/status%');

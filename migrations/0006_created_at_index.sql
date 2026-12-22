-- RSS（新しく作ったページを新しい順に数十件）を、全ページを読まずに引くための索引。
-- created_at は作ったときにしか書かないので、保存のたびの書き込みは増えない
CREATE INDEX pages_created_at ON pages (created_at);

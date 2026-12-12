-- ピン留め。値はピンした時刻（unix ms）で、小さい順（ピンした順）にトップの先頭へ並べる。外すと NULL
ALTER TABLE pages ADD COLUMN pinned_at INTEGER;
CREATE INDEX pages_pinned_at ON pages (pinned_at) WHERE pinned_at IS NOT NULL;

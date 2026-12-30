CREATE TABLE IF NOT EXISTS sites (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  source_url TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  crawled_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS screenshots (
  id INTEGER PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE(category, name)
);
CREATE TABLE IF NOT EXISTS screenshot_tags (
  screenshot_id INTEGER NOT NULL REFERENCES screenshots(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  confidence REAL NOT NULL,
  PRIMARY KEY (screenshot_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_shots_site ON screenshots(site_id);
CREATE INDEX IF NOT EXISTS idx_st_tag ON screenshot_tags(tag_id);

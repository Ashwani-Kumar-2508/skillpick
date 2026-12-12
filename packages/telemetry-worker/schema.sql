CREATE TABLE IF NOT EXISTS batches (
  install_id TEXT NOT NULL,
  day INTEGER NOT NULL,
  events TEXT NOT NULL,
  PRIMARY KEY (install_id,day)
);

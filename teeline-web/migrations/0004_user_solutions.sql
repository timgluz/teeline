-- User-uploaded tour solutions for problem pages.
-- Stored separately from Teeline benchmark shards in R2; public listing joins
-- users for display name and ban filtering, and hides operator-hidden rows.
CREATE TABLE IF NOT EXISTS user_solutions (
  id          TEXT PRIMARY KEY,
  problem_id  TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id),
  tour        TEXT NOT NULL,          -- canonical JSON array of 1-based city IDs
  tour_cost   REAL NOT NULL,
  description TEXT,                   -- trimmed solver notes, or NULL
  created_at  INTEGER NOT NULL,
  hidden_at   INTEGER                 -- operator hide timestamp, or NULL
);
CREATE INDEX IF NOT EXISTS idx_user_solutions_problem_cost
  ON user_solutions(problem_id, tour_cost, created_at);
CREATE INDEX IF NOT EXISTS idx_user_solutions_user ON user_solutions(user_id);

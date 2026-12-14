-- One account cannot publish the same canonical tour for the same problem twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_solutions_unique_tour
  ON user_solutions(user_id, problem_id, tour);

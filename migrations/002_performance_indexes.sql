CREATE INDEX IF NOT EXISTS lead_created ON leads(created_at);
CREATE INDEX IF NOT EXISTS lead_stage ON leads(stage);
CREATE INDEX IF NOT EXISTS lead_plot ON leads(plot_id);
CREATE INDEX IF NOT EXISTS task_by_status ON tasks(status,due);
CREATE INDEX IF NOT EXISTS reservation_by_plot ON reservations(plot_id,status);
CREATE INDEX IF NOT EXISTS audit_by_time ON audit(at);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS "session_user" ON sessions(user_id);

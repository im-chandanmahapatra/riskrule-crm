CREATE INDEX IF NOT EXISTS leads_assignee_arch_created ON leads(assignee_id, archived_at, created_at);
CREATE INDEX IF NOT EXISTS leads_arch_created ON leads(archived_at, created_at);
CREATE INDEX IF NOT EXISTS leads_email_idx ON leads(email);
CREATE INDEX IF NOT EXISTS leads_phone_idx ON leads(phone);
CREATE INDEX IF NOT EXISTS staff_active_team ON staff(active, team);
CREATE INDEX IF NOT EXISTS staff_email_idx ON staff(email);
CREATE INDEX IF NOT EXISTS tickets_assignee_upd ON support_tickets(assignee_id, updated_at);
CREATE INDEX IF NOT EXISTS tickets_escalated_upd ON support_tickets(escalated_to, updated_at);
CREATE INDEX IF NOT EXISTS tickets_status_upd ON support_tickets(status, updated_at);
CREATE INDEX IF NOT EXISTS tickets_priority_upd ON support_tickets(priority, updated_at);
CREATE INDEX IF NOT EXISTS tasks_assignee_status_due ON tasks(assignee_id, status, due);
CREATE INDEX IF NOT EXISTS employee_requests_status_upd ON employee_requests(status, updated_at);
CREATE INDEX IF NOT EXISTS leave_balances_year_user ON leave_balances(year, user_id);
CREATE INDEX IF NOT EXISTS customer_merges_source_idx ON customer_merges(source_customer_id);


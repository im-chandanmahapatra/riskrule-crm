DROP INDEX IF EXISTS held_plot;
ALTER TABLE plots ADD COLUMN plan_type text NOT NULL DEFAULT 'unlimited' CHECK (plan_type IN ('unlimited', 'limited'));
ALTER TABLE plots ADD COLUMN seat_limit integer;
ALTER TABLE plots ADD COLUMN seats_used integer NOT NULL DEFAULT 0;

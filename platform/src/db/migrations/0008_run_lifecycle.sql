-- 0008_run_lifecycle.sql — M3.1 Run lifecycle (OD-41, OD-48)
-- Agent runs are queued rows executed by a background worker. A run now ends
-- as succeeded, failed or cancelled, and every failure carries a machine code.

ALTER TABLE agent_runs DROP CONSTRAINT agent_runs_status_check;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_status_check
  CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'));

ALTER TABLE agent_runs ADD COLUMN error_code text;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_error_code_check
  CHECK (
    error_code IS NULL
    OR error_code IN ('provider_error', 'invalid_output', 'timeout', 'cancelled', 'worker_lost', 'worker_shutdown', 'yard_archived')
  );

UPDATE agent_runs
SET error_code = CASE
  WHEN error LIKE 'Model output failed validation:%' THEN 'invalid_output'
  ELSE 'provider_error'
END
WHERE status = 'failed' AND error_code IS NULL;

-- Queue claim: the worker takes the oldest queued run.
CREATE INDEX agent_runs_queued_idx ON agent_runs (created_at, id) WHERE status = 'queued';
-- Restart reconciliation and in-flight inspection.
CREATE INDEX agent_runs_running_idx ON agent_runs (started_at) WHERE status = 'running';

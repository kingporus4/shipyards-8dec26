-- =====================================================================
-- 0010 — Context and data (M3.3, OD-44, OD-10)
--
-- Every run assembled after this migration records the context contract it
-- was built under: which sources and versions were read, the size of the
-- assembled context, and which redaction rules fired before anything was
-- stored or sent to the model provider. Legacy runs keep NULL.
-- =====================================================================

ALTER TABLE agent_runs ADD COLUMN context_manifest jsonb;

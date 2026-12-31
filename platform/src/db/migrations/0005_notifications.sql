-- M2.4 — Notifications and live updates (OD-38, OD-40, OD-87).
-- In-app notifications are private per-user inbox rows (INV-YARD-6): they are
-- created in the same transaction as the action that triggers them, only for
-- recipients who may already read the content it refers to. Read state is
-- personal inbox state and is never written to the shared Logbook (INV-YARD-5).

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  yard_id uuid REFERENCES yards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'review.requested',
    'review.approved',
    'review.changes_requested',
    'review.comment_added',
    'thread.comment_added',
    'thread.resolved'
  )),
  subject_type text NOT NULL CHECK (subject_type IN ('review', 'thread')),
  subject_id uuid NOT NULL,
  title text NOT NULL,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_seq_idx ON notifications (user_id, seq DESC);
CREATE INDEX notifications_user_unread_idx ON notifications (user_id, seq DESC) WHERE read_at IS NULL;
CREATE INDEX notifications_org_user_idx ON notifications (org_id, user_id, seq DESC);

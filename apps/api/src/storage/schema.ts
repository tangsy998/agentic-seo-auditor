export const schemaVersion = 1;

export const schemaSql = `
  CREATE TABLE audits (
    id TEXT PRIMARY KEY,
    source_url TEXT NOT NULL,
    final_url TEXT NOT NULL,
    created_at TEXT NOT NULL,
    page_json TEXT NOT NULL CHECK (json_valid(page_json)),
    ai_mode TEXT NOT NULL CHECK (ai_mode IN ('mock', 'live')),
    ai_status TEXT NOT NULL CHECK (ai_status IN ('completed', 'skipped', 'failed')),
    model TEXT,
    metrics_json TEXT NOT NULL CHECK (json_valid(metrics_json)),
    error_json TEXT CHECK (error_json IS NULL OR json_valid(error_json)),
    CHECK ((ai_status = 'failed') = (error_json IS NOT NULL))
  ) STRICT;

  CREATE INDEX audit_history_order ON audits (created_at DESC, id DESC);

  CREATE TABLE findings (
    audit_id TEXT NOT NULL REFERENCES audits(id),
    check_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    finding_json TEXT NOT NULL CHECK (json_valid(finding_json)),
    PRIMARY KEY (audit_id, check_id),
    UNIQUE (audit_id, position),
    CHECK (json_extract(finding_json, '$.checkId') IS check_id)
  ) STRICT;

  CREATE TABLE recommendations (
    id TEXT PRIMARY KEY,
    audit_id TEXT NOT NULL,
    check_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    original_json TEXT NOT NULL CHECK (json_valid(original_json)),
    edited_title TEXT CHECK (edited_title IS NULL OR length(trim(edited_title)) BETWEEN 1 AND 100),
    edited_action TEXT CHECK (edited_action IS NULL OR length(trim(edited_action)) BETWEEN 1 AND 500),
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    updated_at TEXT NOT NULL,
    reviewed_at TEXT,
    FOREIGN KEY (audit_id, check_id) REFERENCES findings(audit_id, check_id),
    UNIQUE (audit_id, check_id),
    UNIQUE (audit_id, position),
    CHECK (json_extract(original_json, '$.findingId') IS check_id),
    CHECK ((edited_title IS NULL) = (edited_action IS NULL)),
    CHECK ((status = 'pending') = (reviewed_at IS NULL))
  ) STRICT;

  CREATE TRIGGER recommendation_original_immutable
  BEFORE UPDATE OF id, audit_id, check_id, position, original_json ON recommendations
  BEGIN
    SELECT RAISE(ABORT, 'Original recommendation is immutable');
  END;

  CREATE TABLE review_events (
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id),
    revision INTEGER NOT NULL CHECK (revision >= 2),
    action TEXT NOT NULL CHECK (action IN ('edit', 'approve', 'reject', 'reopen')),
    from_status TEXT NOT NULL CHECK (from_status IN ('pending', 'approved', 'rejected')),
    to_status TEXT NOT NULL CHECK (to_status IN ('pending', 'approved', 'rejected')),
    content_json TEXT CHECK (content_json IS NULL OR json_valid(content_json)),
    occurred_at TEXT NOT NULL,
    PRIMARY KEY (recommendation_id, revision),
    CHECK ((action = 'edit') = (content_json IS NOT NULL)),
    CHECK ((action = 'edit' AND to_status = 'pending')
        OR (action = 'reopen' AND from_status <> 'pending' AND to_status = 'pending')
        OR (action = 'approve' AND from_status = 'pending' AND to_status = 'approved')
        OR (action = 'reject' AND from_status = 'pending' AND to_status = 'rejected'))
  ) STRICT;
`;

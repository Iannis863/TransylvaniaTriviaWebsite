-- Christmas 2026. A single locked row orders receipts, moderation and redemption.
CREATE TABLE IF NOT EXISTS christmas_campaign (
  campaign text PRIMARY KEY CHECK (campaign = 'christmas-2026'),
  reference_value text CHECK (reference_value ~ '^[1-9][0-9]{0,31}$'),
  rules text,
  version text,
  state jsonb NOT NULL DEFAULT '{}',
  CHECK ((reference_value IS NULL) = (rules IS NULL) AND (rules IS NULL) = (version IS NULL))
);
INSERT INTO christmas_campaign (campaign) VALUES ('christmas-2026') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS christmas_entries (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign text NOT NULL DEFAULT 'christmas-2026' REFERENCES christmas_campaign,
  receipt uuid NOT NULL UNIQUE,
  received_at timestamptz NOT NULL,
  platform text NOT NULL CHECK (platform IN ('instagram','tiktok','facebook')),
  handle text NOT NULL,
  canonical text NOT NULL CHECK (canonical <> ''),
  estimate text NOT NULL CHECK (estimate ~ '^[1-9][0-9]{0,31}$'),
  source text NOT NULL CHECK (source IN ('instagram','tiktok','facebook','unknown')),
  rules_version text NOT NULL,
  accepted_at timestamptz NOT NULL,
  notice_version text NOT NULL,
  opt_in boolean NOT NULL,
  choice_at timestamptz NOT NULL,
  excluded boolean NOT NULL DEFAULT false,
  review jsonb NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX IF NOT EXISTS christmas_active_identity
  ON christmas_entries(campaign, platform, canonical) WHERE NOT excluded;
CREATE TABLE IF NOT EXISTS christmas_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  logged_at timestamptz NOT NULL,
  event jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS christmas_outstanding (
  seq bigint PRIMARY KEY,
  details jsonb NOT NULL
);

CREATE OR REPLACE FUNCTION christmas_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'christmas_campaign' THEN
    IF OLD.reference_value IS NOT NULL AND (to_jsonb(OLD) - 'state') IS DISTINCT FROM (to_jsonb(NEW) - 'state') THEN
      RAISE EXCEPTION 'Frozen campaign';
    END IF;
  ELSIF (to_jsonb(OLD) - ARRAY['handle','canonical','excluded','review'])
      IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['handle','canonical','excluded','review']) THEN
    RAISE EXCEPTION 'Immutable receipt';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER christmas_reference BEFORE UPDATE ON christmas_campaign
  FOR EACH ROW EXECUTE FUNCTION christmas_freeze();
CREATE OR REPLACE TRIGGER christmas_receipt BEFORE UPDATE ON christmas_entries
  FOR EACH ROW EXECUTE FUNCTION christmas_freeze();

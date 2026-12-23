-- Transylvania Trivia Database Schema (PostgreSQL)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users Table
CREATE TABLE IF NOT EXISTS app_users (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT,
    role VARCHAR NOT NULL DEFAULT 'MEMBER',
    avatar TEXT,
    team_id VARCHAR,
    phone_number TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2. Teams Table
CREATE TABLE IF NOT EXISTS app_teams (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    name TEXT NOT NULL UNIQUE,
    leader_id VARCHAR NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    invite_code VARCHAR(12) NOT NULL UNIQUE,
    tagline TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Add foreign key back to users for team_id
-- We must safely handle adding this constraint since IF NOT EXISTS doesn't support adding constraints directly easily in all postgres versions, but Drizzle push handles this better. We'll skip adding this circularly in the raw SQL and let Drizzle or manual steps handle it if needed.
-- But since it's just schema.sql, we can keep the ALTER TABLE.
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_app_user_team') THEN
        ALTER TABLE app_users ADD CONSTRAINT fk_app_user_team FOREIGN KEY (team_id) REFERENCES app_teams(id) ON DELETE SET NULL;
    END IF;
END $$;

-- 3. Seasons Table
CREATE TABLE IF NOT EXISTS app_seasons (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    number INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    total_editions INTEGER NOT NULL DEFAULT 15,
    start_date TIMESTAMP WITH TIME ZONE NOT NULL,
    end_date TIMESTAMP WITH TIME ZONE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 4. Editions Table
CREATE TABLE IF NOT EXISTS app_editions (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    season_id VARCHAR NOT NULL REFERENCES app_seasons(id) ON DELETE CASCADE,
    edition_number INTEGER NOT NULL,
    event_date TIMESTAMP WITH TIME ZONE NOT NULL,
    theme TEXT,
    is_completed BOOLEAN NOT NULL DEFAULT false,
    max_teams INTEGER NOT NULL DEFAULT 25,
    secret_clue TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT app_unique_season_edition UNIQUE (season_id, edition_number)
);

-- 5. Registrations Table
CREATE TABLE IF NOT EXISTS app_registrations (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    team_id VARCHAR REFERENCES app_teams(id) ON DELETE SET NULL,
    edition_id VARCHAR NOT NULL,
    team_name TEXT NOT NULL,
    captain_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone_number TEXT,
    member_count INTEGER NOT NULL CHECK (member_count >= 1 AND member_count <= 6),
    reminder_sent BOOLEAN NOT NULL DEFAULT false,
    registered_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 6. Weekly Puzzle Progress Table
CREATE TABLE IF NOT EXISTS app_weekly_puzzle_progress (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    team_id VARCHAR NOT NULL REFERENCES app_teams(id) ON DELETE CASCADE,
    edition_id VARCHAR NOT NULL,
    game_type VARCHAR NOT NULL,
    is_solved BOOLEAN NOT NULL DEFAULT false,
    solved_by_user_id VARCHAR REFERENCES app_users(id) ON DELETE SET NULL,
    data JSONB,
    solved_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT app_unique_team_edition_game UNIQUE (team_id, edition_id, game_type)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_app_users_email ON app_users(email);
CREATE INDEX IF NOT EXISTS idx_app_teams_invite_code ON app_teams(invite_code);
CREATE INDEX IF NOT EXISTS idx_app_editions_event_date ON app_editions(event_date);
CREATE INDEX IF NOT EXISTS idx_app_registrations_edition ON app_registrations(edition_id);
CREATE INDEX IF NOT EXISTS idx_app_puzzle_progress_team ON app_weekly_puzzle_progress(team_id, edition_id);

-- Additive upgrades for existing installations.
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS event_date TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_app_users_team ON app_users(team_id);
CREATE INDEX IF NOT EXISTS idx_app_users_email_normalized ON app_users(lower(trim(email)));
CREATE TABLE IF NOT EXISTS app_password_reset_codes (
    id VARCHAR PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    email TEXT NOT NULL,
    code VARCHAR(6) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS app_edition_capacity (
    edition_id VARCHAR PRIMARY KEY,
    max_teams INTEGER NOT NULL CHECK (max_teams > 0)
);
CREATE TABLE IF NOT EXISTS app_email_deliveries (
    id VARCHAR PRIMARY KEY,
    registration_id VARCHAR NOT NULL REFERENCES app_registrations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    email TEXT NOT NULL,
    payload JSONB NOT NULL,
    event_date TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    locked_until TIMESTAMPTZ,
    UNIQUE (registration_id, kind, email)
);
CREATE INDEX IF NOT EXISTS idx_app_email_pending ON app_email_deliveries(event_date) WHERE sent_at IS NULL;

-- Existing registrations already had a confirmation attempt; do not resend historical mail.
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS confirmation_queued BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE app_registrations ALTER COLUMN confirmation_queued SET DEFAULT false;

CREATE TABLE IF NOT EXISTS app_sessions (
    sid VARCHAR PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS "IDX_app_sessions_expire" ON app_sessions(expire);

-- Existing bookings remain confirmed. New overflow bookings require explicit approval.
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'WAITLISTED'));
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS waitlist_queued BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS app_edition_clues (
    edition_id VARCHAR PRIMARY KEY,
    clue TEXT NOT NULL
);
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS last_error TEXT;

-- Preserve the registration language for every recipient and later notification.
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'ro';

-- The /admin login is separate from player accounts. Only a salted password hash is stored.
CREATE TABLE IF NOT EXISTS app_admin_credentials (
    id VARCHAR PRIMARY KEY,
    password_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Generated server configuration shared by all instances; never sent to browsers.
CREATE TABLE IF NOT EXISTS app_runtime_settings (
    key VARCHAR PRIMARY KEY,
    value TEXT NOT NULL
);

-- Only accounts created after this migration should receive the welcome email.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'ro';
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS welcome_queued BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE app_users ALTER COLUMN welcome_queued SET DEFAULT false;

-- Share the durable delivery queue with account and weekly game notifications.
ALTER TABLE app_email_deliveries ALTER COLUMN registration_id DROP NOT NULL;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS scope_key TEXT;
UPDATE app_email_deliveries SET scope_key = registration_id WHERE scope_key IS NULL;
-- Leave scope_key nullable so an in-flight request from the prior deployment can
-- still enqueue registration mail; readers fall back to registration_id.
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS user_id VARCHAR REFERENCES app_users(id) ON DELETE CASCADE;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS team_id VARCHAR REFERENCES app_teams(id) ON DELETE CASCADE;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS week_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS app_email_deliveries_scope_kind_email_key ON app_email_deliveries(scope_key, kind, email);

-- Leaderboard history is independent of registrations and player accounts.
CREATE TABLE IF NOT EXISTS app_leaderboard_identities (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    team_id VARCHAR REFERENCES app_teams(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS app_leaderboard_seasons (
    id VARCHAR PRIMARY KEY,
    start_year INTEGER NOT NULL,
    number INTEGER NOT NULL,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bespoke events are separate from the season calendar. Registrations use event:<id>.
CREATE TABLE IF NOT EXISTS app_custom_events (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    event_date TIMESTAMPTZ NOT NULL,
    venue TEXT NOT NULL,
    address TEXT NOT NULL,
    fee_label TEXT NOT NULL,
    max_teams INTEGER NOT NULL DEFAULT 10 CHECK (max_teams BETWEEN 1 AND 1000),
    is_published BOOLEAN NOT NULL DEFAULT false,
    registration_open BOOLEAN NOT NULL DEFAULT true,
    notification_revision INTEGER NOT NULL DEFAULT 0,
    prizes JSONB NOT NULL DEFAULT '{"first":{"title":"Sticlă de Vin","description":"Sărbătoriți victoria cu vinul preferat: alb, roșu sau rosé."},"second":{"title":"Găleată de Bere","description":"O găleată cu beri reci pentru toți membrii echipei de pe locul secund."},"third":{"title":"Rând de shoturi","description":"Un rând de shoturi pentru a sărbători bronzul."}}',
    is_collaboration BOOLEAN NOT NULL DEFAULT false,
    collaborator_name TEXT NOT NULL DEFAULT '',
    collaborator_logo_data TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE app_custom_events ADD COLUMN IF NOT EXISTS notification_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_custom_events ADD COLUMN IF NOT EXISTS prizes JSONB NOT NULL DEFAULT '{"first":{"title":"Sticlă de Vin","description":"Sărbătoriți victoria cu vinul preferat: alb, roșu sau rosé."},"second":{"title":"Găleată de Bere","description":"O găleată cu beri reci pentru toți membrii echipei de pe locul secund."},"third":{"title":"Rând de shoturi","description":"Un rând de shoturi pentru a sărbători bronzul."}}';
ALTER TABLE app_custom_events ADD COLUMN IF NOT EXISTS is_collaboration BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE app_custom_events ADD COLUMN IF NOT EXISTS collaborator_name TEXT NOT NULL DEFAULT '';
ALTER TABLE app_custom_events ADD COLUMN IF NOT EXISTS collaborator_logo_data TEXT;

-- Revisioned custom-event scopes allow a rescheduled event to notify its teams again.
-- The scope/kind/email unique index above still prevents duplicate deliveries.
ALTER TABLE app_email_deliveries DROP CONSTRAINT IF EXISTS app_email_deliveries_registration_id_kind_email_key;

-- Keep old guest/account responses intact, including any collisions by name.
-- database-init copies the earliest valid answer per name under the schema lock.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'app_team_acquisitions'
                 AND column_name = 'guest_key') THEN
        ALTER TABLE app_team_acquisitions RENAME TO app_team_acquisitions_legacy;
    END IF;
END $$;

-- Snapshot references survive registration deletion. Only completed answers are stored.
CREATE TABLE IF NOT EXISTS app_team_acquisitions (
    registration_id VARCHAR CONSTRAINT acquisition_registration_pk PRIMARY KEY,
    edition_id VARCHAR NOT NULL,
    team_name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE CHECK (length(normalized_name) > 0),
    source TEXT NOT NULL,
    referrer TEXT CHECK (referrer IS NULL OR (source = 'team' AND length(referrer) BETWEEN 1 AND 100)),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Extend the existing source check without rewriting historical answers.
ALTER TABLE app_team_acquisitions DROP CONSTRAINT IF EXISTS app_team_acquisitions_source_check;
ALTER TABLE app_team_acquisitions ADD CONSTRAINT app_team_acquisitions_source_check
    CHECK (source IN ('instagram','tiktok','facebook','youtube','friends','team','posters','venue','google','other','university'));
ALTER TABLE app_team_acquisitions ADD COLUMN IF NOT EXISTS source_details TEXT
    CHECK (source_details IS NULL OR (source = 'other' AND length(source_details) <= 200 AND length(trim(source_details)) > 0));

-- Optional, short-lived weekly analytics. Replay only clears app_weekly_puzzle_progress.
CREATE TABLE IF NOT EXISTS app_game_activity (
    week_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('team','solo','guest')),
    actor_id TEXT NOT NULL,
    game_type TEXT NOT NULL CHECK (game_type IN ('WORDLE','TARGET','TIMELINE','CONNECTIONS','GLOBLE')),
    started BOOLEAN NOT NULL DEFAULT FALSE,
    solved BOOLEAN NOT NULL DEFAULT FALSE,
    solver_id TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (week_id, kind, actor_id, game_type)
);
CREATE INDEX IF NOT EXISTS app_game_expiry ON app_game_activity(expires_at);

-- Booking versions and delivery metadata. Existing scope keys and acceptance history stay intact.
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS booking_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS schedule_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS access_epoch INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_registrations ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
UPDATE app_registrations r SET confirmed_at = COALESCE(
  (SELECT min(d.sent_at) FROM app_email_deliveries d WHERE d.registration_id=r.id AND d.kind='confirmation'), registered_at)
WHERE confirmed_at IS NULL AND status='CONFIRMED';
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS context JSONB;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS outcome TEXT;
ALTER TABLE app_email_deliveries ADD COLUMN IF NOT EXISTS attempt_started_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS app_booking_mail_idx ON app_email_deliveries(registration_id, email, kind);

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

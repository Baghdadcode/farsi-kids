-- Inloggning med Google eller Apple. Ett sådant konto har inget lösenord; i stället
-- skyddas vuxenvyn av en PIN (som kontoinnehavaren väljer) eller en ny inloggning.
ALTER TABLE parents ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE parents ADD COLUMN pin_hash TEXT;
-- Spärr mot gissning av PIN/lösenord i vuxenspärren: efter 5 fel låses den i 5 minuter.
ALTER TABLE parents ADD COLUMN gate_failures INT NOT NULL DEFAULT 0;
ALTER TABLE parents ADD COLUMN gate_locked_until TIMESTAMPTZ;

-- Kopplar ett konto hos Google/Apple (leverantörens stabila användar-id, "sub") till kontot.
CREATE TABLE identities (
    provider    TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
    subject     TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
    parent_id   UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_parent ON identities (parent_id);

-- Pågående inloggningar (giltiga i 10 minuter). Bara hash av state sparas.
CREATE TABLE oauth_states (
    state_hash     BYTEA PRIMARY KEY,
    provider       TEXT NOT NULL,
    nonce          TEXT NOT NULL,
    code_verifier  TEXT NOT NULL,
    consent        BOOLEAN NOT NULL,
    help_language  TEXT NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL
);

-- Issue #2 — verified login by one-time code (sandbox SMS). FIN is never an input here (ADR-0002).
-- Phone numbers are stored only as a keyed HMAC plus the last three digits for display.
create table auth_identity (
    user_id      uuid primary key references app_user(id),
    phone_hmac   bytea not null unique,
    phone_last3  char(3) not null,
    verified_by  uuid references app_user(id),
    created_at   timestamptz not null default now()
);

create table otp_challenge (
    id          uuid primary key,
    phone_hmac  bytea not null,
    user_id     uuid references app_user(id),          -- null when no account matches (response is identical)
    code_hmac   bytea not null,
    expires_at  timestamptz not null,
    attempts    int not null default 0 check (attempts >= 0),
    consumed_at timestamptz,
    created_at  timestamptz not null default now()
);
create index otp_challenge_phone_idx on otp_challenge (phone_hmac, created_at desc);

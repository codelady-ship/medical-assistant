-- Issue #5 — family accounts, invitations, consent-based sharing, subscriptions (B116–B129).
-- Rule B127: nothing in this file grants record access. Only the patient's own consent (table consent) does.

-- Who granted the consent (the patient themself; a legal representative later, B122).
alter table consent add column granted_by uuid references app_user(id);

create table family_group (
    id          uuid primary key,
    name        text not null check (length(name) between 1 and 80),
    owner_id    uuid not null references app_user(id),
    created_at  timestamptz not null default now()
);

create table family_membership (
    group_id    uuid not null references family_group(id),
    user_id     uuid not null references app_user(id),
    relation    varchar(24) not null check (relation in ('self','parent','child','spouse','sibling','grandparent','grandchild','relative','carer')),
    member_role varchar(8) not null check (member_role in ('owner','member')),
    joined_at   timestamptz not null default now(),
    left_at     timestamptz,
    primary key (group_id, user_id)
);
create index family_membership_user_idx on family_membership (user_id) where left_at is null;

-- One-time invitation; only a SHA-256 of the token is stored, the token is shown once to the inviter.
create table family_invitation (
    id           uuid primary key,
    group_id     uuid not null references family_group(id),
    inviter_id   uuid not null references app_user(id),
    relation     varchar(24) not null,
    token_sha256 char(64) not null unique,
    status       varchar(10) not null default 'pending' check (status in ('pending','accepted','declined','revoked')),
    expires_at   timestamptz not null,
    accepted_by  uuid references app_user(id),
    created_at   timestamptz not null default now(),
    decided_at   timestamptz
);

-- Plans: entitlements are configuration, prices come from the owner (B128). A null price means
-- "not set" and is shown as such; the system never invents one.
create table subscription_plan (
    code          varchar(16) primary key check (code in ('individual','family','professional','clinic')),
    entitlements  jsonb not null,
    price_minor   int check (price_minor >= 0),
    currency      char(3) not null default 'AZN',
    trial_days    int not null default 0 check (trial_days between 0 and 90),
    period_months int not null default 1 check (period_months in (1, 12)),
    active        boolean not null default true,
    updated_at    timestamptz not null default now(),
    -- Entitlements are product features only; a plan can never carry clinical access (B127).
    constraint plan_has_no_clinical_access check (not (entitlements ?| array['recordAccess','clinicalAccess','patientAccess']))
);

insert into subscription_plan (code, entitlements, trial_days, period_months) values
 ('individual',   '{"maxFamilyMembers":1,"profiles":1}', 14, 1),
 ('family',       '{"maxFamilyMembers":6,"profiles":6,"sharedCalendar":true}', 14, 1),
 ('professional', '{"maxFamilyMembers":1,"profiles":1,"practiceTools":true}', 14, 1),
 ('clinic',       '{"maxFamilyMembers":1,"profiles":1,"practiceTools":true,"staffSeats":5}', 0, 12);

create table subscription (
    id                    uuid primary key,
    owner_id              uuid not null references app_user(id),
    plan_code             varchar(16) not null references subscription_plan(code),
    status                varchar(10) not null check (status in ('trial','active','cancelled','expired')),
    period_start          timestamptz not null,
    period_end            timestamptz not null,
    cancel_at_period_end  boolean not null default false,
    created_at            timestamptz not null default now(),
    check (period_end > period_start)
);
-- At most one current subscription per user.
create unique index subscription_one_current on subscription (owner_id) where status in ('trial','active');

-- Billing history (B125). Sandbox only (B126): no card data, no real provider.
create table billing_event (
    id               uuid primary key,
    subscription_id  uuid not null references subscription(id),
    kind             varchar(12) not null check (kind in ('trial-start','renewal','cancel','resume')),
    amount_minor     int check (amount_minor >= 0),
    currency         char(3) not null default 'AZN',
    provider         varchar(8) not null default 'sandbox' check (provider = 'sandbox'),
    at               timestamptz not null default now()
);
create trigger billing_event_immutable before update or delete on billing_event
    for each row execute function audit_is_append_only();

-- Issue #18 — pharmacy directory, supply requests, QR dispensing of approved prescriptions (mock).
-- No parallel state e-prescription system: dispensing works only on this platform's approved prescriptions.

create table pharmacy (
    id            uuid primary key,
    name          text not null check (length(name) between 2 and 120),
    address       text not null check (length(address) between 3 and 200),
    lat           numeric(9,6) check (lat between -90 and 90),
    lng           numeric(9,6) check (lng between -180 and 180),
    hours         text not null check (length(hours) between 3 and 200),
    phone         varchar(20) not null,
    chain         text check (chain is null or length(chain) between 2 and 80),
    accepts_rx    boolean not null default true,
    order_channel varchar(12) not null default 'in-store' check (order_channel in ('in-store','phone','online')),
    licence_ref   text not null check (length(licence_ref) between 3 and 60),
    status        varchar(12) not null default 'under-review' check (status in ('under-review','verified','suspended')),
    verified_by   uuid references app_user(id),
    verified_at   timestamptz,
    created_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    check ((status = 'verified') = (verified_by is not null))
);

create table pharmacy_staff (
    pharmacy_id  uuid not null references pharmacy(id),
    user_id      uuid not null references app_user(id),
    primary key (pharmacy_id, user_id)
);

-- A260: "available" is shown only while a pharmacy confirmation is fresh; no price column exists (A261)
create table pharmacy_stock (
    pharmacy_id   uuid not null references pharmacy(id),
    drug          text not null check (drug = lower(drug) and length(drug) between 2 and 120),
    available     boolean not null,
    confirmed_at  timestamptz not null default now(),
    confirmed_by  uuid not null references app_user(id),
    primary key (pharmacy_id, drug)
);

create table supply_request (
    id           uuid primary key,
    patient_id   uuid not null references patient(id),
    pharmacy_id  uuid not null references pharmacy(id),
    drug         text not null check (length(drug) between 2 and 120),
    quantity     int not null check (quantity between 1 and 1000),
    status       varchar(10) not null default 'REQUESTED'
                 check (status in ('REQUESTED','ACCEPTED','IN_TRANSIT','AVAILABLE','REJECTED','CANCELLED')),
    created_by   uuid not null references app_user(id),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);
create table supply_event (
    id          bigserial primary key,
    request_id  uuid not null references supply_request(id),
    from_status varchar(10),
    to_status   varchar(10) not null,
    by_user     uuid not null references app_user(id),
    at          timestamptz not null default now()
);
create trigger supply_event_immutable before update or delete on supply_event
    for each row execute function audit_is_append_only();

-- A263/A264: only a SHA-256 of a random token is stored; the QR carries the token alone — no FIN,
-- name, diagnosis or drug. Tokens expire and are revoked when the prescription is revoked or re-issued.
create table rx_token (
    id               uuid primary key,
    prescription_id  uuid not null references prescription(id),
    token_hash       bytea not null unique,
    expires_at       timestamptz not null,
    revoked_at       timestamptz,
    created_by       uuid not null references app_user(id),
    created_at       timestamptz not null default now()
);
create unique index rx_token_one_live on rx_token (prescription_id) where revoked_at is null;

-- A266/A273: every dispense is recorded, append-only; remaining = quantity × (1 + refills) − Σ dispensed
create table rx_dispense (
    id               uuid primary key,
    prescription_id  uuid not null references prescription(id),
    pharmacy_id      uuid not null references pharmacy(id),
    pharmacist_id    uuid not null references app_user(id),
    quantity         int not null check (quantity > 0),
    dispensed_at     timestamptz not null default now()
);
create trigger rx_dispense_immutable before update or delete on rx_dispense
    for each row execute function audit_is_append_only();

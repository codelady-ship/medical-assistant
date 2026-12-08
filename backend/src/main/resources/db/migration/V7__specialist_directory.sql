-- Issue #17 — specialist directory, credential verification, booking with SANDBOX payment (A235–A253, B252–B255).
-- Only verified specialists are listed or bookable; ranking is never paid; reviews only after an attended booking.

create table specialist_profile (
    id                    uuid primary key,
    user_id               uuid not null unique references app_user(id),
    kind                  varchar(16) not null check (kind in ('doctor','psychologist','psychotherapist')),
    display_name          text not null check (length(display_name) between 2 and 120),
    specialty             text not null check (length(specialty) between 2 and 120),
    city                  text not null check (length(city) between 2 and 80),
    clinic_id             uuid references organization(id),
    languages             text[] not null default '{}',
    online                boolean not null default false,
    in_person             boolean not null default true,
    experience_years      int check (experience_years between 0 and 70),
    price_minor           int check (price_minor >= 0),          -- set by the specialist; null = not set (never invented)
    first_session         varchar(10) not null default 'paid' check (first_session in ('free','discounted','paid')),
    first_session_price_minor int check (first_session_price_minor >= 0),
    session_minutes       int not null default 30 check (session_minutes between 10 and 180),
    license_ref           text not null check (length(license_ref) between 3 and 60),
    credential_status     varchar(12) not null default 'under-review' check (credential_status in ('under-review','verified','suspended')),
    verified_by           uuid references app_user(id),
    verified_at           timestamptz,
    bio                   text check (bio is null or length(bio) <= 2000),
    updated_at            timestamptz not null default now(),
    check ((credential_status = 'verified') = (verified_by is not null and verified_at is not null) or credential_status = 'suspended'),
    check (first_session <> 'discounted' or first_session_price_minor is not null)
);

create table credential_event (
    id          bigserial primary key,
    profile_id  uuid not null references specialist_profile(id),
    from_status varchar(12),
    to_status   varchar(12) not null,
    by_user     uuid not null references app_user(id),
    reason      text not null check (length(reason) between 3 and 500),
    at          timestamptz not null default now()
);
create trigger credential_event_immutable before update or delete on credential_event
    for each row execute function audit_is_append_only();

create table availability_slot (
    id          uuid primary key,
    profile_id  uuid not null references specialist_profile(id),
    starts_at   timestamptz not null,
    ends_at     timestamptz not null,
    mode        varchar(10) not null check (mode in ('online','in-person')),
    check (ends_at > starts_at),
    unique (profile_id, starts_at)
);

create table booking (
    id              uuid primary key,
    slot_id         uuid not null references availability_slot(id),
    patient_user    uuid not null references app_user(id),
    status          varchar(16) not null check (status in ('pending-payment','confirmed','cancelled')),
    amount_minor    int not null default 0 check (amount_minor >= 0),
    payment_status  varchar(10) not null default 'none' check (payment_status in ('none','held','released')),
    provider        varchar(8) not null default 'sandbox' check (provider = 'sandbox'),
    created_at      timestamptz not null default now()
);
-- a slot can be held by at most one live booking
create unique index booking_one_live on booking (slot_id) where status <> 'cancelled';

create table specialist_review (
    id          uuid primary key,
    booking_id  uuid not null unique references booking(id),
    profile_id  uuid not null references specialist_profile(id),
    stars       int not null check (stars between 1 and 5),
    text        text check (text is null or length(text) <= 1000),
    created_at  timestamptz not null default now()
);

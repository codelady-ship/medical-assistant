-- Issue #13 — appointment calendar completion, clinician-approved prescriptions, FHIR import boundary (sandbox only).

-- ---- appointments (A188–A198) ----------------------------------------------------------------
-- Statuses: pending-payment = temporary hold (expires), confirmed, cancelled (by patient),
-- cancelled-by-specialist, expired (hold lapsed), completed, no-show.
alter table booking drop constraint booking_status_check;
alter table booking alter column status type varchar(24);
alter table booking add constraint booking_status_check check (status in
    ('pending-payment','confirmed','cancelled','cancelled-by-specialist','expired','completed','no-show'));
alter table booking add column channel varchar(8) not null default 'online' check (channel in ('online','phone','walk-in'));
alter table booking add column hold_expires_at timestamptz;
-- an offline (phone / walk-in) booking blocks the slot without a platform account; the label holds no identifier
alter table booking add column offline_label text check (offline_label is null or length(offline_label) between 2 and 80);
alter table booking alter column patient_user drop not null;
alter table booking add constraint booking_party check ((channel = 'online') = (patient_user is not null));
alter table booking add constraint booking_hold check (status <> 'pending-payment' or hold_expires_at is not null);
-- A194: at most one live booking per slot, enforced by the database
drop index booking_one_live;
create unique index booking_one_live on booking (slot_id) where status not in ('cancelled','cancelled-by-specialist','expired');

-- ---- prescriptions (A200–A203, B211) ---------------------------------------------------------
-- A draft becomes immutable once approved; only revocation (with a reason) is possible afterwards.
-- The signature is a MOCK: a SHA-256 over the canonical content — not a legally valid e-signature.
create table prescription (
    id                 uuid primary key,
    patient_id         uuid not null references patient(id),
    prescriber_id      uuid not null references app_user(id),
    drug               text not null check (length(drug) between 2 and 120),
    active_ingredient  text not null check (length(active_ingredient) between 2 and 120),
    dose               text not null check (length(dose) between 1 and 60),
    regimen            text not null check (length(regimen) between 2 and 200),
    duration_days      int not null check (duration_days between 1 and 365),
    quantity           int not null check (quantity between 1 and 1000),
    refills            int not null default 0 check (refills between 0 and 12),
    valid_until        date not null,
    controlled         boolean not null default false,
    status             varchar(8) not null default 'draft' check (status in ('draft','approved','revoked')),
    approved_at        timestamptz,
    signature_mock     text,
    revoked_at         timestamptz,
    revoke_reason      text,
    created_at         timestamptz not null default now(),
    check ((status = 'draft') = (approved_at is null)),
    check ((status = 'draft') = (signature_mock is null)),
    check ((status = 'revoked') = (revoked_at is not null and revoke_reason is not null))
);
create index prescription_patient_idx on prescription (patient_id, created_at desc);

create function prescription_guard() returns trigger language plpgsql as $$
begin
    if tg_op = 'DELETE' then
        if old.status <> 'draft' then raise exception 'an approved prescription cannot be deleted'; end if;
        return old;
    end if;
    if old.status = 'revoked' then raise exception 'a revoked prescription cannot change'; end if;
    if old.status = 'approved' and (new.status <> 'revoked'
        or (new.drug, new.active_ingredient, new.dose, new.regimen, new.duration_days, new.quantity, new.refills,
            new.valid_until, new.controlled, new.approved_at, new.signature_mock, new.prescriber_id, new.patient_id)
        is distinct from
           (old.drug, old.active_ingredient, old.dose, old.regimen, old.duration_days, old.quantity, old.refills,
            old.valid_until, old.controlled, old.approved_at, old.signature_mock, old.prescriber_id, old.patient_id)) then
        raise exception 'an approved prescription is immutable; revoke it and write a new one';
    end if;
    return new;
end $$;
create trigger prescription_immutable before update or delete on prescription
    for each row execute function prescription_guard();

-- ---- FHIR import (A207, A208, A210) — sandbox adapters only -----------------------------------
-- external_ref = adapter + bundle entry id; makes re-import idempotent (dedupe).
alter table observation add column external_ref text;
create unique index observation_external_ref on observation (patient_id, external_ref) where external_ref is not null;

create table integration_sync (
    id          uuid primary key,
    adapter     varchar(16) not null check (adapter in ('mygov','tebib','tras','e-resept')),
    mode        varchar(8) not null check (mode = 'sandbox'),
    patient_id  uuid not null references patient(id),
    actor_id    uuid not null references app_user(id),
    imported    int not null,
    duplicates  int not null,
    rejected    int not null,
    errors      text[] not null default '{}',
    at          timestamptz not null default now()
);
create trigger integration_sync_immutable before update or delete on integration_sync
    for each row execute function audit_is_append_only();

-- a specialist's cancellation is its own notification kind (the confirmation already used 'appointment' for this booking)
alter table notification drop constraint notification_kind_check;
alter table notification add constraint notification_kind_check check (kind in ('alert','alert-escalation','medication-reminder',
    'dose-missed','measurements-missed','lab-result','follow-up','appointment','appointment-cancelled','supply-request'));

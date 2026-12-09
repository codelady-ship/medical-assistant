-- Issue #21 — research workspace: aggregate-only analytics over consented participants of an ethics-approved study.
-- Researchers never get row-level access: there is no endpoint that returns a participant record.

create table research_study (
    id               uuid primary key,
    title            text not null check (length(title) between 3 and 200),
    ethics_ref       text not null check (length(ethics_ref) between 3 and 80),
    status           varchar(10) not null default 'draft' check (status in ('draft','approved','closed')),
    approved_by      uuid references app_user(id),
    approved_at      timestamptz,
    created_by       uuid not null references app_user(id),
    created_at       timestamptz not null default now(),
    check ((status = 'draft') = (approved_by is null)),
    check (approved_by is null or approved_by <> created_by)
);

create table research_member (
    study_id   uuid not null references research_study(id),
    user_id    uuid not null references app_user(id),
    primary key (study_id, user_id)
);

-- the patient's own opt-in; withdrawal removes them from every later aggregate
create table research_participation (
    study_id      uuid not null references research_study(id),
    patient_id    uuid not null references patient(id),
    consented_at  timestamptz not null default now(),
    withdrawn_at  timestamptz,
    primary key (study_id, patient_id)
);

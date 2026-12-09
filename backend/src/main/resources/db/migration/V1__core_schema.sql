-- Issue #3 — core relational, auditable data model (A069, B048–B052).
-- Every clinical row carries provenance: source, verification, entered_by, timestamps, version (A066, B052).

create table app_user (
    id            uuid primary key,
    role          varchar(32) not null check (role in ('patient','caregiver','doctor','psychologist','pharmacist','lab','researcher','admin','auditor')),
    display_name  text not null,
    created_at    timestamptz not null default now()
);

create table organization (
    id    uuid primary key,
    name  text not null,
    kind  varchar(32) not null check (kind in ('clinic','hospital','laboratory','pharmacy','dialysis-centre'))
);

create table patient (
    id                         uuid primary key,
    user_id                    uuid unique references app_user(id),
    display_name               text not null,
    birth_year                 int check (birth_year between 1900 and 2100),
    sex                        varchar(1) check (sex in ('F','M','X')),
    -- FIN: keyed HMAC for lookup + ciphertext (filled by issue #2). Plain FIN is never stored.
    fin_hmac                   bytea unique,
    fin_ciphertext             bytea,
    fin_masked                 varchar(16),
    phone                      varchar(20),
    emergency_contact_name     text,
    emergency_contact_phone    varchar(20),
    emergency_contact_consent  boolean not null default false,
    created_at                 timestamptz not null default now(),
    updated_at                 timestamptz not null default now(),
    version                    int not null default 0,
    constraint emergency_contact_needs_consent
        check (emergency_contact_name is null or emergency_contact_consent)
);

create table care_relationship (
    practitioner_id  uuid not null references app_user(id),
    patient_id       uuid not null references patient(id),
    kind             varchar(32) not null check (kind in ('treating','family-doctor','dialysis-team')),
    organization_id  uuid references organization(id),
    active           boolean not null default true,
    since            date not null default current_date,
    primary key (practitioner_id, patient_id)
);

create table consent (
    id          uuid primary key,
    patient_id  uuid not null references patient(id),
    grantee_id  uuid not null references app_user(id),
    scopes      text[] not null check (cardinality(scopes) > 0),
    purpose     varchar(32) not null check (purpose in ('care','family-monitoring','research')),
    expires_at  timestamptz not null,
    revoked_at  timestamptz,
    created_at  timestamptz not null default now()
);
create index consent_grantee_idx on consent (grantee_id, patient_id);

-- Shared provenance enums (A067, A068).
create domain data_source as varchar(16) check (value in ('GOVERNMENT','CLINIC','PATIENT','DEVICE','MEDICAL_AI'));
create domain verification_status as varchar(24) check (value in ('UNVERIFIED','CLINICIAN_CONFIRMED','SOURCE_VERIFIED'));

create table condition (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    display       text not null,
    code          varchar(32),
    category      varchar(16) not null check (category in ('diagnosis','chronic','screening','biopsy')),
    status        varchar(16) not null check (status in ('active','resolved','history')),
    onset_date    date,
    abated_date   date,
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    version       int not null default 0
);

create table procedure_history (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    display       text not null,
    performed_on  date,
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    version       int not null default 0
);

-- Allergy, contraindication and side effect are distinct concepts (A059).
create table allergy_intolerance (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    kind          varchar(24) not null check (kind in ('allergy','contraindication','side-effect')),
    substance     text not null,
    reaction      text,
    severity      varchar(16) check (severity in ('mild','moderate','severe','unknown')),
    recorded_on   date,
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    version       int not null default 0
);

create table medication_statement (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    medication    text not null,
    dose_text     text,
    status        varchar(16) not null check (status in ('active','stopped','completed')),
    start_date    date,
    end_date      date,
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    version       int not null default 0
);

create table observation (
    id             uuid primary key,
    patient_id     uuid not null references patient(id),
    category       varchar(16) not null check (category in ('vital','lab','lifestyle','symptom','wellbeing','reproductive')),
    code           varchar(48) not null,
    value_num      numeric(12,3),
    value_text     text,
    unit           varchar(16),
    effective_at   timestamptz not null,
    source         data_source not null,
    verification   verification_status not null default 'UNVERIFIED',
    needs_review   boolean not null default false,
    review_reason  text,
    entered_by     uuid not null references app_user(id),
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now(),
    version        int not null default 0,
    check (value_num is not null or value_text is not null)
);
create index observation_patient_time_idx on observation (patient_id, effective_at desc);

create table clinical_note (
    id             uuid primary key,
    patient_id     uuid not null references patient(id),
    author_id      uuid not null references app_user(id),  -- only the author may edit (A038)
    encounter_type varchar(24) not null check (encounter_type in ('exam','consultation','follow-up','dialysis')),
    note_text      text not null,
    encounter_at   timestamptz not null,
    source         data_source not null default 'CLINIC',
    verification   verification_status not null default 'CLINICIAN_CONFIRMED',
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now(),
    version        int not null default 0
);

create table dialysis_session (
    id              uuid primary key,
    patient_id      uuid not null references patient(id),
    session_date    date not null,
    pre_weight_kg   numeric(5,1),
    post_weight_kg  numeric(5,1),
    pre_systolic    int, pre_diastolic int, post_systolic int, post_diastolic int,
    duration_min    int check (duration_min between 0 and 720),
    notes           text,
    source          data_source not null,
    verification    verification_status not null default 'UNVERIFIED',
    entered_by      uuid not null references app_user(id),
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    version         int not null default 0
);

-- Files live in encrypted object storage; the DB keeps only metadata (A074, A075).
create table medical_document (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    title         text not null,
    media_type    varchar(64) not null,
    object_key    text not null unique,
    sha256        char(64) not null,
    encrypted     boolean not null default true check (encrypted),
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now()
);

-- Edit history for every clinical table (A066 "edit history").
create table record_history (
    id          bigserial primary key,
    table_name  text not null,
    record_id   uuid not null,
    operation   char(1) not null,
    changed_at  timestamptz not null default now(),
    old_row     jsonb
);

create function track_history() returns trigger language plpgsql as $$
begin
    insert into record_history (table_name, record_id, operation, old_row)
    values (TG_TABLE_NAME, OLD.id, left(TG_OP, 1), to_jsonb(OLD));
    if TG_OP = 'UPDATE' then
        NEW.updated_at := now();
        NEW.version := OLD.version + 1;
        return NEW;
    end if;
    return OLD;
end $$;

do $$
declare t text;
begin
    foreach t in array array['patient','condition','procedure_history','allergy_intolerance','medication_statement',
                             'observation','clinical_note','dialysis_session'] loop
        execute format('create trigger %I_history before update or delete on %I for each row execute function track_history()', t, t);
    end loop;
end $$;

-- Append-only audit (A039, B037).
create table audit_event (
    id             bigserial primary key,
    at             timestamptz not null default now(),
    actor_id       uuid,
    actor_role     varchar(32),
    action         varchar(24) not null,
    resource_type  varchar(32) not null,
    resource_id    uuid,
    patient_id     uuid,
    outcome        varchar(8) not null check (outcome in ('allowed','denied')),
    legal_basis    varchar(32)
);
create index audit_patient_idx on audit_event (patient_id, at desc);
create function audit_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'audit_event is append-only'; end $$;
create trigger audit_event_immutable before update or delete on audit_event
    for each row execute function audit_is_append_only();

-- Sensitive categories in their own schemas with separate grants (A049, A050, B050).
create schema mental_health;
create table mental_health.session_note (
    id            uuid primary key,
    patient_id    uuid not null references public.patient(id),
    author_id     uuid not null references public.app_user(id),
    note_text     text not null,
    session_at    timestamptz not null,
    created_at    timestamptz not null default now()
);
create schema genetics;
create table genetics.test_result (
    id            uuid primary key,
    patient_id    uuid not null references public.patient(id),
    test_name     text not null,
    summary       text,
    lab_org_id    uuid references public.organization(id),
    reported_on   date,
    source        public.data_source not null,
    verification  public.verification_status not null default 'UNVERIFIED',
    created_at    timestamptz not null default now()
);

-- Unified chronological timeline (A064, A065). Sensitive schemas are deliberately excluded.
create view patient_timeline as
    select patient_id, id, 'condition' as kind, display as title, coalesce(onset_date::timestamptz, created_at) as occurred_at, source, verification, entered_by from condition
    union all
    select patient_id, id, 'procedure', display, coalesce(performed_on::timestamptz, created_at), source, verification, entered_by from procedure_history
    union all
    select patient_id, id, kind, substance, coalesce(recorded_on::timestamptz, created_at), source, verification, entered_by from allergy_intolerance
    union all
    select patient_id, id, 'medication', medication, coalesce(start_date::timestamptz, created_at), source, verification, entered_by from medication_statement
    union all
    select patient_id, id, 'observation', code || coalesce(' ' || value_num::text, ' ' || value_text) || coalesce(' ' || unit, ''), effective_at, source, verification, entered_by from observation
    union all
    select patient_id, id, 'note', encounter_type, encounter_at, source, verification, author_id from clinical_note
    union all
    select patient_id, id, 'dialysis', 'dialysis session', session_date::timestamptz, source, verification, entered_by from dialysis_session
    union all
    select patient_id, id, 'document', title, created_at, source, verification, entered_by from medical_document;

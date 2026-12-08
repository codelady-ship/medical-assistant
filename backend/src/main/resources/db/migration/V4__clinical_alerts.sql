-- Issue #8 — clinical alert engine (A095–A097, A107–A109, B142–B149).
-- Rules are deterministic, versioned, patient-specific and clinician-approved; nothing here is an LLM.
-- No default thresholds exist (B145): a patient without approved rules gets no threshold alerts.

create table alert_rule (
    id           uuid primary key,
    patient_id   uuid not null references patient(id),
    rule_key     uuid not null,          -- groups the versions of one rule
    version      int not null check (version >= 1),
    metric       varchar(32) not null check (metric in
                   ('pre_systolic','post_systolic','pre_diastolic','post_diastolic','pre_pulse','post_pulse',
                    'pre_weight_kg','interdialytic_gain_kg')),
    comparator   varchar(2) not null check (comparator in ('>=','<=')),
    threshold    numeric(8,2) not null,
    severity     varchar(8) not null check (severity in ('low','medium','high','critical')),
    rationale    text not null check (length(rationale) between 3 and 1000),  -- source / limitations (A108)
    demo         boolean not null default false,  -- demo rules are ignored unless explicitly enabled (B146)
    status       varchar(8) not null default 'draft' check (status in ('draft','active','retired')),
    created_by   uuid not null references app_user(id),
    created_at   timestamptz not null default now(),
    approved_by  uuid references app_user(id),
    approved_at  timestamptz,
    retired_at   timestamptz,
    unique (rule_key, version),
    -- an active rule always has a clinician approval by someone other than its author (four-eyes)
    constraint rule_active_is_approved check (status <> 'active' or (approved_by is not null and approved_at is not null)),
    constraint rule_four_eyes check (approved_by is null or approved_by <> created_by)
);
create unique index alert_rule_one_active on alert_rule (rule_key) where status = 'active';
create index alert_rule_patient_idx on alert_rule (patient_id) where status = 'active';

create table clinical_alert (
    id               uuid primary key,
    patient_id       uuid not null references patient(id),
    kind             varchar(20) not null check (kind in ('threshold','emergency-symptom')),
    rule_id          uuid references alert_rule(id),
    rule_version     int,
    severity         varchar(8) not null check (severity in ('low','medium','high','critical')),
    reason           text not null,
    observed_value   numeric(10,2),
    source_type      varchar(24) not null check (source_type in ('dialysis_session')),
    source_id        uuid not null,
    status           varchar(12) not null default 'open' check (status in ('open','acknowledged')),
    created_at       timestamptz not null default now(),
    acknowledged_by  uuid references app_user(id),
    acknowledged_at  timestamptz,
    ack_note         text check (ack_note is null or length(ack_note) <= 500),
    constraint alert_rule_provenance check ((kind = 'threshold') = (rule_id is not null and rule_version is not null)),
    constraint alert_ack_complete check ((status = 'acknowledged') = (acknowledged_by is not null and acknowledged_at is not null)),
    -- one alert per rule (or emergency) per source record, so re-evaluating an edited session does not duplicate
    unique (source_id, kind, rule_id)
);
create unique index clinical_alert_one_emergency on clinical_alert (source_id) where kind = 'emergency-symptom';
create index clinical_alert_patient_idx on clinical_alert (patient_id, created_at desc);

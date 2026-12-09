-- Issue #10 — notifications, escalation, medication reminders and adherence (A128–A140, B163–B169).
-- In-app content may name the alert; SMS/push bodies NEVER contain health content (sandbox only).

create table notification (
    id               uuid primary key,
    recipient_id     uuid not null references app_user(id),
    patient_id       uuid references patient(id),
    kind             varchar(24) not null check (kind in ('alert','alert-escalation','medication-reminder','dose-missed',
                       'measurements-missed','lab-result','follow-up','appointment')),
    severity         varchar(8) not null check (severity in ('info','low','medium','high','critical')),
    title            text not null check (length(title) between 1 and 300),
    ref_type         varchar(24),
    ref_id           uuid,
    created_at       timestamptz not null default now(),
    read_at          timestamptz,
    acknowledged_at  timestamptz
);
create index notification_inbox_idx on notification (recipient_id, created_at desc);
-- one notification per recipient per referenced event
create unique index notification_once on notification (recipient_id, kind, ref_id) where ref_id is not null;

create table notification_preference (
    user_id       uuid primary key references app_user(id),
    sms_consent   boolean not null default false,
    push_consent  boolean not null default false,
    updated_at    timestamptz not null default now()
);

-- Mock outbox. provider is always 'sandbox'; the body is generic and short by construction.
create table notification_delivery (
    id               uuid primary key,
    notification_id  uuid not null references notification(id),
    channel          varchar(5) not null check (channel in ('sms','push')),
    body             text not null check (length(body) <= 160),
    provider         varchar(8) not null default 'sandbox' check (provider = 'sandbox'),
    status           varchar(8) not null default 'pending' check (status in ('pending','sent','failed')),
    attempts         int not null default 0 check (attempts between 0 and 10),
    next_attempt_at  timestamptz not null default now(),
    last_error       text,
    created_at       timestamptz not null default now(),
    sent_at          timestamptz
);
create index notification_delivery_due_idx on notification_delivery (next_attempt_at) where status = 'pending';

alter table clinical_alert add column escalated_at timestamptz;

-- Medication schedule set by a treating clinician, and the resulting doses.
create table medication_schedule (
    id          uuid primary key,
    patient_id  uuid not null references patient(id),
    medication  text not null check (length(medication) between 2 and 120),
    dose_text   text not null check (length(dose_text) between 1 and 120),
    times       time[] not null check (cardinality(times) between 1 and 8),
    start_date  date not null,
    end_date    date,
    created_by  uuid not null references app_user(id),
    created_at  timestamptz not null default now(),
    active      boolean not null default true,
    check (end_date is null or end_date >= start_date)
);

create table medication_dose (
    id             uuid primary key,
    schedule_id    uuid not null references medication_schedule(id),
    patient_id     uuid not null references patient(id),
    due_at         timestamptz not null,
    -- 'taken' is the patient's own report (A134): it is never proof the drug was taken
    status         varchar(8) not null default 'due' check (status in ('due','taken','missed')),
    reported_at    timestamptz,
    reported_by    uuid references app_user(id),
    delay_minutes  int check (delay_minutes between 0 and 1440),
    note           text check (note is null or length(note) <= 300),
    unique (schedule_id, due_at)
);
create index medication_dose_patient_idx on medication_dose (patient_id, due_at);

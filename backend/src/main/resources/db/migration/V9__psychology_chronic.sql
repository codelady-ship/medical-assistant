-- Issue #12 — psychology workspace (restricted) and chronic-disease tracking templates.
-- Psychological data lives in the mental_health schema (B200) and is never part of patient_timeline.
-- Screening is not diagnosis (B202); instruments stay disabled until AZ validation + licence (B199).

create table mental_health.psych_session (
    id               uuid primary key,
    patient_id       uuid not null references public.patient(id),
    psychologist_id  uuid not null references public.app_user(id),
    kind             varchar(8) not null check (kind in ('first','repeat')),
    scheduled_at     timestamptz not null,
    status           varchar(10) not null default 'scheduled' check (status in ('scheduled','attended','missed','cancelled')),
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
);
create index psych_session_patient_idx on mental_health.psych_session (patient_id, scheduled_at desc);

-- A162: one row per note, its tier decides who may ever read it. Notes are append-only.
create table mental_health.psych_note (
    id          uuid primary key,
    patient_id  uuid not null references public.patient(id),
    session_id  uuid references mental_health.psych_session(id),
    author_id   uuid not null references public.app_user(id),
    tier        varchar(16) not null check (tier in ('private','shared-summary','safety')),
    body        text not null check (length(body) between 1 and 8000),
    created_at  timestamptz not null default now()
);
create function mental_health.note_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'psych_note is append-only'; end $$;
create trigger psych_note_immutable before update or delete on mental_health.psych_note
    for each row execute function mental_health.note_is_append_only();

create table mental_health.homework (
    id               uuid primary key,
    patient_id       uuid not null references public.patient(id),
    psychologist_id  uuid not null references public.app_user(id),
    title            text not null check (length(title) between 2 and 200),
    instructions     text check (instructions is null or length(instructions) <= 2000),
    due_on           date,
    done_at          timestamptz,
    created_at       timestamptz not null default now()
);

-- B199: an instrument may be used only once it has an AZ validation reference AND a licence reference.
create table mental_health.screening_instrument (
    code               varchar(16) primary key,
    name               text not null,
    items              int not null check (items between 1 and 60),
    max_item_score     int not null check (max_item_score between 1 and 10),
    validated          boolean not null default false,
    az_validation_ref  text,
    licence_ref        text,
    check (not validated or (az_validation_ref is not null and licence_ref is not null))
);
insert into mental_health.screening_instrument (code, name, items, max_item_score) values
    ('PHQ-9', 'Patient Health Questionnaire-9 (depressiya skrininqi)', 9, 3),
    ('GAD-7', 'Generalized Anxiety Disorder-7 (narahatlıq skrininqi)', 7, 3),
    ('WHO-5', 'WHO-5 Well-Being Index (rifah)', 5, 5);

-- A raw score only: no label, no cut-off, no diagnosis (B202). Skipped items are counted, never imputed (A168).
create table mental_health.screening_result (
    id           uuid primary key,
    patient_id   uuid not null references public.patient(id),
    instrument   varchar(16) not null references mental_health.screening_instrument(code),
    raw_score    int not null check (raw_score >= 0),
    answered     int not null check (answered >= 0),
    skipped      int not null check (skipped >= 0),
    entered_by   uuid not null references public.app_user(id),
    created_at   timestamptz not null default now()
);

-- B203–B205: a patient follows a chronic tracking template. Templates define what is recorded,
-- never a clinical threshold (thresholds are clinician-configured alert rules, #8).
create table chronic_program (
    patient_id    uuid not null references patient(id),
    template_key  varchar(24) not null check (template_key in ('hypertension','diabetes','cardiac')),
    enrolled_by   uuid not null references app_user(id),
    enrolled_at   timestamptz not null default now(),
    primary key (patient_id, template_key)
);

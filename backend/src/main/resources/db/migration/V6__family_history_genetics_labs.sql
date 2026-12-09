-- Issue #11 — family pedigree, restricted genetics, laboratory results (A141–A155, B170–B188).
-- Nothing here computes a risk score or infers a mutation (B173, B188).

create table family_history_entry (
    id                uuid primary key,
    patient_id        uuid not null references patient(id),
    relative          varchar(24) not null check (relative in ('mother','father','sister','brother','daughter','son',
                        'maternal-grandmother','maternal-grandfather','paternal-grandmother','paternal-grandfather',
                        'maternal-aunt','maternal-uncle','paternal-aunt','paternal-uncle','maternal-cousin','paternal-cousin',
                        'half-sister','half-brother','granddaughter','grandson','niece','nephew')),
    side              varchar(8) not null check (side in ('maternal','paternal','both','own')),
    degree            int not null check (degree between 1 and 3),
    generation        int not null check (generation between -2 and 2),   -- 0 = patient's own, -1 parents, -2 grandparents
    condition         text not null check (length(condition) between 2 and 200),
    age_at_diagnosis  int check (age_at_diagnosis between 0 and 120),
    deceased          boolean,
    note              text check (note is null or length(note) <= 500),
    source            data_source not null default 'PATIENT',
    verification      verification_status not null default 'UNVERIFIED',
    entered_by        uuid not null references app_user(id),
    created_at        timestamptz not null default now()
);
create index family_history_patient_idx on family_history_entry (patient_id);

-- Genetic results stay in the restricted schema (A049/B174) and are never part of patient_timeline.
alter table genetics.test_result
    add column origin          varchar(8) not null default 'germline' check (origin in ('germline','somatic')),
    add column gene            varchar(16),
    add column variant         text,
    add column classification varchar(20) check (classification in ('pathogenic','likely-pathogenic','vus','likely-benign','benign')),
    add column interpretation_source text,   -- e.g. ClinVar accession + date (B178)
    add column entered_by      uuid references public.app_user(id);

create table lab_result (
    id            uuid primary key,
    patient_id    uuid not null references patient(id),
    test_code     varchar(32) not null,
    test_name     text not null,
    value_num     numeric(14,4),
    value_text    text,
    unit          varchar(16),
    ref_low       numeric(14,4),
    ref_high      numeric(14,4),
    ref_text      text,
    collected_at  timestamptz not null,
    reported_at   timestamptz,
    status        varchar(12) not null check (status in ('preliminary','confirmed','amended')),
    lab_name      text not null check (length(lab_name) between 2 and 120),
    entry         varchar(16) not null check (entry in ('lab-push','pdf-confirmed','manual')),
    amends        uuid references lab_result(id),
    source        data_source not null,
    verification  verification_status not null default 'UNVERIFIED',
    entered_by    uuid not null references app_user(id),
    created_at    timestamptz not null default now(),
    check (value_num is not null or value_text is not null),
    check (ref_low is null or ref_high is null or ref_low <= ref_high),
    check ((status = 'amended') = (amends is not null))
);
create index lab_result_patient_idx on lab_result (patient_id, test_code, collected_at);

-- A152: a lab value is never altered. Corrections are new 'amended' rows pointing at the original.
create function lab_result_is_immutable() returns trigger language plpgsql as $$
begin raise exception 'lab_result is immutable; add an amended result instead'; end $$;
create trigger lab_result_no_update before update or delete on lab_result
    for each row execute function lab_result_is_immutable();

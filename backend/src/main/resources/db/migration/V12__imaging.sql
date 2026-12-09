-- Issue #22 — imaging (DICOM) foundation: anonymised, encrypted storage + minimal metadata. No AI, no reading.
create table imaging_study (
    id           uuid primary key,
    patient_id   uuid not null references patient(id),
    modality     varchar(4) not null check (modality in ('CR','CT','MR','US','DX','MG','XA','PT','NM','OT')),
    study_month  char(7) check (study_month ~ '^[0-9]{4}-[0-9]{2}$'),   -- year-month only, never the full date
    rows_px      int check (rows_px between 1 and 65535),
    cols_px      int check (cols_px between 1 and 65535),
    size_bytes   int not null check (size_bytes > 0),
    -- AES-256-GCM: 12-byte nonce, ciphertext with tag; the plaintext is the anonymised file
    nonce        bytea not null check (length(nonce) = 12),
    ciphertext   bytea not null,
    key_id       varchar(16) not null,
    uploaded_by  uuid not null references app_user(id),
    created_at   timestamptz not null default now()
);
create index imaging_patient_idx on imaging_study (patient_id, created_at desc);

-- Issue #6 — dialysis session fields, validation and mock device import (B130–B136).
-- Manual entry only. Nothing here controls a dialysis machine (B135).

alter table dialysis_session
    add column started_at                 timestamptz,
    add column pre_pulse                  int,
    add column post_pulse                 int,
    -- Fluid removal as MEASURED by the dialysis team/machine. Never derived from weight change (B136).
    add column measured_fluid_removal_ml  int,
    add column symptoms                   text[] not null default '{}',
    -- Set only for (mock) device imports; identifies the import batch, not a real device.
    add column device_ref                 varchar(64),
    add constraint dialysis_weight_range  check (pre_weight_kg between 20 and 300 and post_weight_kg between 20 and 300),
    add constraint dialysis_bp_range      check (
        (pre_systolic  is null or pre_systolic  between 40 and 300) and (pre_diastolic  is null or pre_diastolic  between 20 and 200) and
        (post_systolic is null or post_systolic between 40 and 300) and (post_diastolic is null or post_diastolic between 20 and 200)),
    add constraint dialysis_pulse_range   check ((pre_pulse is null or pre_pulse between 20 and 250) and (post_pulse is null or post_pulse between 20 and 250)),
    add constraint dialysis_fluid_range   check (measured_fluid_removal_ml is null or measured_fluid_removal_ml between 0 and 10000),
    add constraint dialysis_device_ref    check ((source = 'DEVICE') = (device_ref is not null));

create index dialysis_session_patient_date_idx on dialysis_session (patient_id, session_date desc);

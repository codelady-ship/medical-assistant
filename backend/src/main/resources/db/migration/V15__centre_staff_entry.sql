-- Issue #68 — partner dialysis-centre staff enter sessions with the patient's separate consent
-- (scope "dialysis-entry"). Manual entry only; nothing here controls a dialysis machine.

-- A distinct role: centre staff are neither family (caregiver) nor treating clinicians (doctor).
alter table app_user drop constraint app_user_role_check;
alter table app_user add constraint app_user_role_check
    check (role in ('patient','caregiver','doctor','psychologist','pharmacist','lab','researcher','admin','auditor','centre_staff'));

-- Provenance: rows entered by centre staff are shown as source "CENTRE" (AZ "mərkəz").
alter domain data_source drop constraint data_source_check;
alter domain data_source add constraint data_source_check
    check (value in ('GOVERNMENT','CLINIC','PATIENT','DEVICE','MEDICAL_AI','CENTRE'));

-- The audit row of a centre write (allowed or refused) records the entry source. Nullable: other events have none.
alter table audit_event add column entry_source varchar(16);

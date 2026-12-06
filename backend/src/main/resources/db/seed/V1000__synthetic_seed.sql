-- SYNTHETIC demo data only (ADR-0003). Mirrors fixtures/synthetic/*.json. Never real people.
insert into app_user (id, role, display_name) values
 ('00000000-0000-4000-8000-00000000a001','patient','Demo Pasiyent Bir'),
 ('00000000-0000-4000-8000-00000000a002','patient','Demo Pasiyent İki'),
 ('00000000-0000-4000-8000-00000000a003','patient','Demo Pasiyent Üç'),
 ('00000000-0000-4000-8000-00000000d001','doctor','Demo Həkim'),
 ('00000000-0000-4000-8000-00000000d002','doctor','Demo Həkim İki'),
 ('00000000-0000-4000-8000-00000000f001','caregiver','Demo Ailə Üzvü'),
 ('00000000-0000-4000-8000-00000000e001','admin','Demo Admin');

insert into organization (id, name, kind) values
 ('00000000-0000-4000-8000-0000000c0001','Demo Dializ Mərkəzi','dialysis-centre');

insert into patient (id, user_id, display_name, birth_year, sex, fin_masked, phone) values
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-00000000a001','Demo Pasiyent Bir',1958,'F','SYN***01','+994000000001'),
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-00000000a002','Demo Pasiyent İki',1964,'M','SYN***02','+994000000002'),
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-00000000a003','Demo Pasiyent Üç',1990,'F','SYN***03','+994000000003');

-- Demo doctor treats patients 1 and 2; doctor 2 treats nobody.
insert into care_relationship (practitioner_id, patient_id, kind, organization_id) values
 ('00000000-0000-4000-8000-00000000d001','00000000-0000-4000-8000-000000000001','dialysis-team','00000000-0000-4000-8000-0000000c0001'),
 ('00000000-0000-4000-8000-00000000d001','00000000-0000-4000-8000-000000000002','treating',null);

-- Family member: consent for patient 1 only.
insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at) values
 ('00000000-0000-4000-8000-0000000b0001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-00000000f001',
  array['summary','dialysis'],'family-monitoring', now() + interval '365 days');

insert into condition (id, patient_id, display, category, status, onset_date, source, verification, entered_by) values
 ('00000000-0000-4000-8000-000000100001','00000000-0000-4000-8000-000000000001','Chronic kidney disease (demo)','chronic','active','2019-03-01','CLINIC','CLINICIAN_CONFIRMED','00000000-0000-4000-8000-00000000d001');

insert into allergy_intolerance (id, patient_id, kind, substance, reaction, severity, source, entered_by) values
 ('00000000-0000-4000-8000-000000200001','00000000-0000-4000-8000-000000000001','allergy','Demo substance A','rash','mild','PATIENT','00000000-0000-4000-8000-00000000a001');

insert into medication_statement (id, patient_id, medication, dose_text, status, start_date, source, verification, entered_by) values
 ('00000000-0000-4000-8000-000000300001','00000000-0000-4000-8000-000000000001','Demo medication X','as prescribed','active','2024-01-10','CLINIC','CLINICIAN_CONFIRMED','00000000-0000-4000-8000-00000000d001');

insert into dialysis_session (id, patient_id, session_date, pre_weight_kg, post_weight_kg, pre_systolic, pre_diastolic, post_systolic, post_diastolic, duration_min, source, entered_by) values
 ('00000000-0000-4000-8000-000000400001','00000000-0000-4000-8000-000000000001','2026-11-30',63.4,61.2,142,86,128,78,240,'CLINIC','00000000-0000-4000-8000-00000000d001'),
 ('00000000-0000-4000-8000-000000400002','00000000-0000-4000-8000-000000000001','2026-12-02',63.9,61.5,150,90,131,80,240,'CLINIC','00000000-0000-4000-8000-00000000d001'),
 ('00000000-0000-4000-8000-000000400003','00000000-0000-4000-8000-000000000002','2026-12-01',78.0,75.6,138,84,124,76,225,'CLINIC','00000000-0000-4000-8000-00000000d001');

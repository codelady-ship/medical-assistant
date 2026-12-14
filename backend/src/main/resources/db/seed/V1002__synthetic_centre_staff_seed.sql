-- SYNTHETIC demo data only (ADR-0003), issue #68. A partner dialysis-centre staff member and
-- patient 1's separate, revocable consent for "dialysis-entry" only (no read scope).
insert into app_user (id, role, display_name) values
 ('00000000-0000-4000-8000-00000000c001','centre_staff','Demo Mərkəz İşçisi');

insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by) values
 ('00000000-0000-4000-8000-0000000b0068','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-00000000c001',
  array['dialysis-entry'],'care', now() + interval '365 days','00000000-0000-4000-8000-00000000a001');

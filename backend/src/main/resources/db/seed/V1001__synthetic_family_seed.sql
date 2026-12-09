-- SYNTHETIC demo data only (ADR-0003). Issue #5: one demo family; no subscription, no prices.
insert into family_group (id, name, owner_id) values
 ('00000000-0000-4000-8000-0000000fa001','Demo Ailə','00000000-0000-4000-8000-00000000a001');

insert into family_membership (group_id, user_id, relation, member_role) values
 ('00000000-0000-4000-8000-0000000fa001','00000000-0000-4000-8000-00000000a001','self','owner'),
 ('00000000-0000-4000-8000-0000000fa001','00000000-0000-4000-8000-00000000f001','child','member');

update consent set granted_by = '00000000-0000-4000-8000-00000000a001'
 where id = '00000000-0000-4000-8000-0000000b0001';

-- An edited session that adds an emergency symptom or a worse value must raise a new alert, and the earlier
-- alert must keep its acknowledgement. So: one alert per finding, no longer one per session.
-- AlertService decides what is new or worse; these indexes only stop exact duplicates.
alter table clinical_alert drop constraint clinical_alert_source_id_kind_rule_id_key;
drop index clinical_alert_one_emergency;
create unique index clinical_alert_one_per_value on clinical_alert (source_id, rule_id, observed_value) where kind = 'threshold';
create unique index clinical_alert_one_per_symptoms on clinical_alert (source_id, reason) where kind = 'emergency-symptom';

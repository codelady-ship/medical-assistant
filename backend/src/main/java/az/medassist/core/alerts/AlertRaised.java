package az.medassist.core.alerts;

import java.util.UUID;

/** Published inside the transaction that stored a new clinical alert (#10 listens and notifies). */
public record AlertRaised(UUID alertId, UUID patientId, String kind, String severity, String reason) {}

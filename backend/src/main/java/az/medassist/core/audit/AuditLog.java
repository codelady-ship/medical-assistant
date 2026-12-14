package az.medassist.core.audit;

import az.medassist.core.access.CurrentUser;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Append-only audit of every read, write and denial (A039, B037). Never stores record contents. */
@Service
public class AuditLog {

    private final JdbcClient jdbc;

    public AuditLog(JdbcClient jdbc) { this.jdbc = jdbc; }

    // REQUIRES_NEW: a denial is recorded even when the surrounding request fails.
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(CurrentUser actor, String action, String resourceType, UUID resourceId,
                       UUID patientId, boolean allowed, String legalBasis) {
        record(actor, action, resourceType, resourceId, patientId, allowed, legalBasis, null);
    }

    /** #68: {@code entrySource} (e.g. "CENTRE") says where a written entry came from; null for other events. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(CurrentUser actor, String action, String resourceType, UUID resourceId,
                       UUID patientId, boolean allowed, String legalBasis, String entrySource) {
        jdbc.sql("""
                insert into audit_event (actor_id, actor_role, action, resource_type, resource_id, patient_id, outcome, legal_basis, entry_source)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)""")
            .params(actor.id(), actor.role(), action, resourceType, resourceId, patientId,
                allowed ? "allowed" : "denied", legalBasis, entrySource)
            .update();
    }
}

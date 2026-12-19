package az.medassist.core.prescription;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #13 clinician-approved prescriptions (A200–A203, B211). This is NOT a parallel state e-prescription system
 * (A205): it is a draft → clinician approval → mock signature workflow whose only exit is the sandbox
 * e-Resept adapter. Only a doctor with an active treating relationship writes or approves; psychologists
 * never prescribe (A181). The prescriber is the only approver. Approved prescriptions are immutable
 * (database trigger); a change means revoke + new draft. Controlled drugs (A270, A271) need a configured
 * maximum validity — with none configured they cannot be approved at all.
 */
@Service
public class PrescriptionService {

    public record Draft(String drug, String activeIngredient, String dose, String regimen, int durationDays, int quantity,
                        int refills, LocalDate validUntil, boolean controlled) {}

    public record Rx(UUID id, UUID patientId, UUID prescriberId, String prescriberName, String drug, String activeIngredient, String dose,
                     String regimen, int durationDays, int quantity, int refills, LocalDate validUntil, boolean controlled, String status,
                     OffsetDateTime approvedAt, String signatureMock, OffsetDateTime revokedAt, String revokeReason, int dispensed) {}

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final int controlledMaxDays;

    public PrescriptionService(JdbcClient jdbc, AccessPolicy access, AuditLog audit,
                               @Value("${medassist.rx.controlled-max-validity-days:0}") int controlledMaxDays) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.controlledMaxDays = controlledMaxDays;
    }

    @Transactional
    public Rx draft(CurrentUser user, UUID patientId, Draft d) {
        requireTreatingDoctor(user, patientId, "prescribe");
        LocalDate today = LocalDate.now(BAKU);
        if (d.validUntil() == null || !d.validUntil().isAfter(today) || d.validUntil().isAfter(today.plusDays(365))) {
            throw new IllegalArgumentException("validUntil must be in the future and within one year");
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into prescription (id, patient_id, prescriber_id, drug, active_ingredient, dose, regimen, duration_days, quantity,
                  refills, valid_until, controlled) values (?,?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, user.id(), d.drug().strip(), d.activeIngredient().strip(), d.dose().strip(), d.regimen().strip(),
                d.durationDays(), d.quantity(), d.refills(), d.validUntil(), d.controlled())
            .update();
        audit.record(user, "draft", "prescription", id, patientId, true, "TREATMENT_RELATIONSHIP");
        return get(id);
    }

    /** A202 (mock): the prescriber approves; the signature is a hash of the canonical content, not a legal e-signature. */
    @Transactional
    public Rx approve(CurrentUser user, UUID id) {
        Rx rx = get(id);
        if (!user.id().equals(rx.prescriberId())) {
            audit.record(user, "approve", "prescription", id, rx.patientId(), false, "NOT-PRESCRIBER");
            throw new NotFoundException();
        }
        requireTreatingDoctor(user, rx.patientId(), "approve");
        if (!"draft".equals(rx.status())) throw new ConflictException("Prescription is " + rx.status());
        if (rx.controlled()) {
            if (controlledMaxDays < 1) {
                throw new ConflictException("Controlled-drug rules (maximum validity) are not configured; controlled prescriptions cannot be approved");
            }
            if (rx.validUntil().isAfter(LocalDate.now(BAKU).plusDays(controlledMaxDays))) {
                throw new IllegalArgumentException("A controlled prescription may be valid for at most " + controlledMaxDays + " days");
            }
        }
        OffsetDateTime now = OffsetDateTime.now();
        String signature = "MOCK-SHA256:" + sha256(String.join("|", id.toString(), rx.patientId().toString(), user.id().toString(),
            rx.drug(), rx.activeIngredient(), rx.dose(), rx.regimen(), String.valueOf(rx.durationDays()), String.valueOf(rx.quantity()),
            String.valueOf(rx.refills()), rx.validUntil().toString(), String.valueOf(rx.controlled()), now.toString()));
        jdbc.sql("update prescription set status = 'approved', approved_at = ?, signature_mock = ? where id = ?").params(now, signature, id).update();
        audit.record(user, "approve", "prescription", id, rx.patientId(), true, "TREATMENT_RELATIONSHIP");
        return get(id);
    }

    @Transactional
    public Rx revoke(CurrentUser user, UUID id, String reason) {
        Rx rx = get(id);
        if (!user.id().equals(rx.prescriberId())) throw new NotFoundException();
        if (!"approved".equals(rx.status())) throw new ConflictException("Only an approved prescription can be revoked");
        jdbc.sql("update prescription set status = 'revoked', revoked_at = now(), revoke_reason = ? where id = ?").params(reason.strip(), id).update();
        // #18: any QR for it stops working at once
        jdbc.sql("update rx_token set revoked_at = now() where prescription_id = ? and revoked_at is null").param(id).update();
        audit.record(user, "revoke", "prescription", id, rx.patientId(), true, "TREATMENT_RELATIONSHIP");
        return get(id);
    }

    /** A203: the patient (and consented/treating clinicians) see approved and revoked ones; drafts only their author. */
    @Transactional(readOnly = true)
    public List<Rx> list(CurrentUser user, UUID patientId) {
        Basis b = access.canRead(user, patientId, "medications").orElseThrow(() -> {
            audit.record(user, "view", "prescription", null, patientId, false, "NONE");
            return new NotFoundException();
        });
        audit.record(user, "view", "prescription", null, patientId, true, b.name());
        return query("r.patient_id = ? and (r.status <> 'draft' or r.prescriber_id = ?)", patientId, user.id());
    }

    /** A203 status endpoint. Same visibility as the list. */
    @Transactional(readOnly = true)
    public Rx status(CurrentUser user, UUID id) {
        Rx rx = get(id);
        if ("draft".equals(rx.status()) && !user.id().equals(rx.prescriberId())) throw new NotFoundException();
        if (access.canRead(user, rx.patientId(), "medications").isEmpty()) throw new NotFoundException();
        return rx;
    }

    public Rx get(UUID id) {
        List<Rx> l = query("r.id = ?", id);
        if (l.isEmpty()) throw new NotFoundException();
        return l.get(0);
    }

    private void requireTreatingDoctor(CurrentUser user, UUID patientId, String action) {
        if (!user.is("doctor")) {
            audit.record(user, action, "prescription", null, patientId, false, "ROLE-" + user.role());
            throw new ForbiddenException("Only a treating doctor can prescribe");
        }
        if (access.canWrite(user, patientId).filter(b -> b == Basis.TREATMENT_RELATIONSHIP).isEmpty()) {
            audit.record(user, action, "prescription", null, patientId, false, "NO-RELATIONSHIP");
            throw new NotFoundException();
        }
    }

    // `where` is always a constant; every value goes in as a bound parameter (B240)
    private List<Rx> query(String where, Object... params) {
        return jdbc.sql("""
                select r.*, u.display_name as prescriber_name,
                  coalesce((select sum(d.quantity) from rx_dispense d where d.prescription_id = r.id), 0) as dispensed
                from prescription r join app_user u on u.id = r.prescriber_id where %s order by r.created_at desc""".formatted(where))
            .params(params)
            .query((rs, i) -> new Rx(rs.getObject("id", UUID.class), rs.getObject("patient_id", UUID.class),
                rs.getObject("prescriber_id", UUID.class), rs.getString("prescriber_name"), rs.getString("drug"),
                rs.getString("active_ingredient"), rs.getString("dose"), rs.getString("regimen"), rs.getInt("duration_days"),
                rs.getInt("quantity"), rs.getInt("refills"), rs.getObject("valid_until", LocalDate.class), rs.getBoolean("controlled"),
                rs.getString("status"), rs.getObject("approved_at", OffsetDateTime.class), rs.getString("signature_mock"),
                rs.getObject("revoked_at", OffsetDateTime.class), rs.getString("revoke_reason"), rs.getInt("dispensed")))
            .list();
    }

    static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

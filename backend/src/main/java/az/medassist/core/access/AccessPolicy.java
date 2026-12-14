package az.medassist.core.access;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Object-level authorization for patient records (A022, A036, B030, B031, B034).
 * Evaluated on every request against the database; grants are never cached, so a revoked or
 * expired consent stops access immediately (B034). Admins have no record access (B040).
 * Family membership and subscriptions are deliberately NOT inputs here (B127): only consent is.
 */
@Service
public class AccessPolicy {

    public enum Basis { SELF, TREATMENT_RELATIONSHIP, CONSENT }

    private final JdbcClient jdbc;

    public AccessPolicy(JdbcClient jdbc) { this.jdbc = jdbc; }

    /** Returns the legal basis that permits {@code user} to read {@code scope} of the patient, if any. */
    public Optional<Basis> canRead(CurrentUser user, UUID patientId, String scope) {
        switch (user.role()) {
            case "patient":
                // A patient may also be a family member of another patient: only that patient's consent counts.
                if (isOwnRecord(user, patientId)) return Optional.of(Basis.SELF);
                return hasActiveConsent(user, patientId, scope) ? Optional.of(Basis.CONSENT) : Optional.empty();
            case "doctor":
                if (hasCareRelationship(user, patientId)) return Optional.of(Basis.TREATMENT_RELATIONSHIP);
                // #9: a patient may also consent to a specific clinician (e.g. a consultant) for chosen scopes.
                return hasActiveConsent(user, patientId, scope) ? Optional.of(Basis.CONSENT) : Optional.empty();
            case "caregiver":
            case "psychologist":   // #12: never implicit access — only the patient's consent
                return hasActiveConsent(user, patientId, scope) ? Optional.of(Basis.CONSENT) : Optional.empty();
            default:
                return Optional.empty();
        }
    }

    /** Writing clinical entries: the patient (self-reported) or a treating clinician. */
    public Optional<Basis> canWrite(CurrentUser user, UUID patientId) {
        if (user.is("patient") && isOwnRecord(user, patientId)) return Optional.of(Basis.SELF);
        if (user.is("doctor") && hasCareRelationship(user, patientId)) return Optional.of(Basis.TREATMENT_RELATIONSHIP);
        return Optional.empty();
    }

    /**
     * Writing with a consent: a family member/caregiver may enter data on the patient's behalf only
     * when the patient granted a write scope such as "dialysis-entry" (B130). Clinicians and the
     * patient use {@link #canWrite}. #68: partner dialysis-centre staff may only write dialysis sessions,
     * and only with the patient's separate "dialysis-entry" consent; they get no read access (canRead).
     */
    public Optional<Basis> canWriteFor(CurrentUser user, UUID patientId, String writeScope) {
        Optional<Basis> direct = canWrite(user, patientId);
        if (direct.isPresent()) return direct;
        if ((user.is("caregiver") || user.is("patient") || (user.is("lab") && "lab-entry".equals(writeScope))
                || (user.is("centre_staff") && "dialysis-entry".equals(writeScope)))
            && hasActiveConsent(user, patientId, writeScope)) {
            return Optional.of(Basis.CONSENT);
        }
        return Optional.empty();
    }

    /**
     * An explicit, unexpired, unrevoked consent for exactly this scope — a care relationship does NOT count.
     * Used for restricted categories (#12 mental-health safety notes, psychology) where the patient decides.
     */
    public boolean hasExplicitConsent(CurrentUser user, UUID patientId, String scope) {
        return hasActiveConsent(user, patientId, scope);
    }

    public boolean isPatientSelf(CurrentUser user, UUID patientId) {
        return user.is("patient") && isOwnRecord(user, patientId);
    }

    private boolean isOwnRecord(CurrentUser user, UUID patientId) {
        return jdbc.sql("select count(*) from patient where id = ? and user_id = ?")
            .params(patientId, user.id()).query(Integer.class).single() > 0;
    }

    private boolean hasCareRelationship(CurrentUser user, UUID patientId) {
        return jdbc.sql("select count(*) from care_relationship where practitioner_id = ? and patient_id = ? and active")
            .params(user.id(), patientId).query(Integer.class).single() > 0;
    }

    private boolean hasActiveConsent(CurrentUser user, UUID patientId, String scope) {
        return jdbc.sql("""
                select count(*) from consent
                where grantee_id = ? and patient_id = ? and revoked_at is null
                  and expires_at > now() and ? = any(scopes)""")
            .params(user.id(), patientId, scope).query(Integer.class).single() > 0;
    }
}

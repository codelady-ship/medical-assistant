package az.medassist.core.consent;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Scoped, time-limited, revocable consent (B030–B034, B122). Only the patient grants access to
 * their own record; family membership or a subscription never does (B127).
 */
@Service
public class ConsentService {

    public static final Set<String> SCOPES = Set.of("summary", "dialysis", "dialysis-entry", "vitals", "timeline", "alerts", "notes", "medications", "medication-entry", "family-history", "genetics", "labs", "lab-entry",
        "psychology", "mental-health-safety", "imaging");
    static final Duration MAX_DURATION = Duration.ofDays(366);

    public record Grant(UUID granteeId, List<String> scopes, String purpose, OffsetDateTime expiresAt) {}

    public record View(UUID id, UUID patientId, UUID granteeId, String granteeName, List<String> scopes,
                       String purpose, OffsetDateTime expiresAt, OffsetDateTime revokedAt, String status) {}

    private final JdbcClient jdbc;
    private final AuditLog audit;

    public ConsentService(JdbcClient jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<View> list(CurrentUser user) {
        return jdbc.sql("""
                select c.id, c.patient_id, c.grantee_id, u.display_name, c.scopes, c.purpose, c.expires_at, c.revoked_at
                from consent c join app_user u on u.id = c.grantee_id
                left join patient p on p.id = c.patient_id
                where p.user_id = ? or c.grantee_id = ?
                order by c.created_at desc, c.id""")
            .params(user.id(), user.id())
            .query((rs, i) -> {
                var revoked = rs.getObject("revoked_at", OffsetDateTime.class);
                var expires = rs.getObject("expires_at", OffsetDateTime.class);
                String status = revoked != null ? "revoked" : expires.isAfter(OffsetDateTime.now()) ? "active" : "expired";
                return new View(rs.getObject("id", UUID.class), rs.getObject("patient_id", UUID.class),
                    rs.getObject("grantee_id", UUID.class), rs.getString("display_name"),
                    List.of((String[]) rs.getArray("scopes").getArray()), rs.getString("purpose"), expires, revoked, status);
            })
            .list();
    }

    @Transactional
    public View grant(CurrentUser user, Grant g) {
        UUID patientId = ownPatientId(user)
            .orElseThrow(() -> new ForbiddenException("Only the patient can grant access to their record"));
        if (g.granteeId().equals(user.id())) throw new IllegalArgumentException("Cannot grant consent to yourself");
        if (g.scopes() == null || g.scopes().isEmpty()) throw new IllegalArgumentException("At least one scope is required");
        if (g.scopes().stream().anyMatch(s -> !SCOPES.contains(s))) throw new IllegalArgumentException("Unknown scope");
        OffsetDateTime now = OffsetDateTime.now();
        if (!g.expiresAt().isAfter(now) || g.expiresAt().isAfter(now.plus(MAX_DURATION))) {
            throw new IllegalArgumentException("expiresAt must be in the future and within one year");
        }
        String granteeRole = jdbc.sql("select role from app_user where id = ?").param(g.granteeId())
            .query(String.class).optional().orElseThrow(NotFoundException::new);
        // #11 B174: genetic records are restricted — never shared for family monitoring, only for care
        if (g.scopes().contains("genetics") && !"care".equals(g.purpose())) {
            throw new ForbiddenException("Genetic records can only be shared with clinicians for care");
        }
        // #12 B200: psychological records are shared only for care, and only with the matching profession
        if (g.scopes().contains("psychology") && !("care".equals(g.purpose()) && "psychologist".equals(granteeRole))) {
            throw new ForbiddenException("Psychology records can only be shared with a psychologist for care");
        }
        if (g.scopes().contains("mental-health-safety") && !("care".equals(g.purpose()) && "doctor".equals(granteeRole))) {
            throw new ForbiddenException("Mental-health safety information can only be shared with a doctor for care");
        }
        // #68: partner dialysis-centre staff only ever enter sessions; they never read the record
        if ("centre_staff".equals(granteeRole)
            && !("care".equals(g.purpose()) && g.scopes().stream().allMatch("dialysis-entry"::equals))) {
            throw new ForbiddenException("Dialysis-centre staff can only be given dialysis-entry for care");
        }
        switch (g.purpose()) {
            case "family-monitoring" -> {
                if (!shareFamily(user.id(), g.granteeId())) {
                    throw new ForbiddenException("Family sharing is only possible with a member of your family");
                }
            }
            case "care" -> {
                if (!Set.of("doctor", "psychologist", "lab", "centre_staff").contains(granteeRole)) {
                    throw new ForbiddenException("Care consent is only for clinicians");
                }
                // #11: a laboratory may only push results; it never reads the record
                if ("lab".equals(granteeRole) && !g.scopes().stream().allMatch("lab-entry"::equals)) {
                    throw new ForbiddenException("A laboratory can only be given lab-entry");
                }
            }
            // Research consent has its own flow and ethics review (#21).
            default -> throw new ForbiddenException("Purpose not available");
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
                values (?, ?, ?, ?, ?, ?, ?)""")
            .params(id, patientId, g.granteeId(), g.scopes().stream().distinct().toArray(String[]::new), g.purpose(),
                g.expiresAt(), user.id())
            .update();
        audit.record(user, "grant", "consent", id, patientId, true, "SELF");
        return list(user).stream().filter(v -> v.id().equals(id)).findFirst().orElseThrow();
    }

    /** The patient or the grantee may end a consent; access stops on the next request. */
    @Transactional
    public void revoke(CurrentUser user, UUID consentId) {
        var row = jdbc.sql("""
                select c.patient_id from consent c join patient p on p.id = c.patient_id
                where c.id = ? and (p.user_id = ? or c.grantee_id = ?)""")
            .params(consentId, user.id(), user.id()).query(UUID.class).optional();
        if (row.isEmpty()) {
            audit.record(user, "revoke", "consent", consentId, null, false, null);
            throw new NotFoundException();
        }
        jdbc.sql("update consent set revoked_at = now() where id = ? and revoked_at is null").param(consentId).update();
        audit.record(user, "revoke", "consent", consentId, row.get(), true, "SELF");
    }

    /** Ends every family-monitoring consent between two people (used when someone leaves a family). */
    @Transactional
    public int revokeFamilyConsentsBetween(UUID userA, UUID userB) {
        return jdbc.sql("""
                update consent c set revoked_at = now()
                from patient p
                where p.id = c.patient_id and c.revoked_at is null and c.purpose = 'family-monitoring'
                  and ((p.user_id = ? and c.grantee_id = ?) or (p.user_id = ? and c.grantee_id = ?))""")
            .params(userA, userB, userB, userA).update();
    }

    private java.util.Optional<UUID> ownPatientId(CurrentUser user) {
        if (!user.is("patient")) return java.util.Optional.empty();
        return jdbc.sql("select id from patient where user_id = ?").param(user.id()).query(UUID.class).optional();
    }

    private boolean shareFamily(UUID a, UUID b) {
        return jdbc.sql("""
                select count(*) from family_membership m1 join family_membership m2 on m1.group_id = m2.group_id
                where m1.user_id = ? and m2.user_id = ? and m1.left_at is null and m2.left_at is null""")
            .params(a, b).query(Integer.class).single() > 0;
    }
}

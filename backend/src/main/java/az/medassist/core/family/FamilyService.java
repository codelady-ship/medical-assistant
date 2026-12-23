package az.medassist.core.family;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.billing.SubscriptionService;
import az.medassist.core.consent.ConsentService;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Family groups, invitations and the family dashboard (B116–B119). Membership is social only:
 * the dashboard shows another member's record link only when that member has given the caller
 * an active consent (B122, B127).
 */
@Service
public class FamilyService {

    public static final List<String> RELATIONS =
        List.of("parent", "child", "spouse", "sibling", "grandparent", "grandchild", "relative", "carer");
    static final int INVITATION_DAYS = 7;

    public record SharedWithMe(UUID consentId, UUID patientId, List<String> scopes, OffsetDateTime expiresAt) {}

    public record Member(UUID userId, String displayName, String relation, String role, boolean isMe,
                         SharedWithMe sharedWithMe) {}

    public record Group(UUID id, String name, String myRole, int memberLimit, List<Member> members) {}

    public record Invitation(UUID id, String token, String relation, OffsetDateTime expiresAt) {}

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final SubscriptionService subscriptions;
    private final ConsentService consents;
    private final SecureRandom random = new SecureRandom();

    public FamilyService(JdbcClient jdbc, AuditLog audit, SubscriptionService subscriptions, ConsentService consents) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.subscriptions = subscriptions;
        this.consents = consents;
    }

    /** Family dashboard: my groups, members and what each member has chosen to share with me. */
    @Transactional
    public List<Group> myFamilies(CurrentUser user) {
        List<UUID> ids = jdbc.sql("""
                select g.id from family_group g join family_membership m on m.group_id = g.id
                where m.user_id = ? and m.left_at is null order by g.created_at, g.id""")
            .param(user.id()).query(UUID.class).list();
        return ids.stream().map(id -> group(user, id)).toList();
    }

    @Transactional
    public Group create(CurrentUser user, String name) {
        noAdmin(user);
        int owned = jdbc.sql("select count(*) from family_group where owner_id = ?").param(user.id())
            .query(Integer.class).single();
        if (owned > 0) throw new ConflictException("You already own a family");
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into family_group (id, name, owner_id) values (?, ?, ?)").params(id, name.strip(), user.id()).update();
        jdbc.sql("insert into family_membership (group_id, user_id, relation, member_role) values (?, ?, 'self', 'owner')")
            .params(id, user.id()).update();
        audit.record(user, "create", "family_group", id, null, true, null);
        return group(user, id);
    }

    /** Owner invites; the plan's member limit counts members plus pending invitations (B123). */
    @Transactional
    public Invitation invite(CurrentUser user, UUID groupId, String relation) {
        requireOwner(user, groupId);
        if (!RELATIONS.contains(relation)) throw new IllegalArgumentException("Unknown relation");
        int limit = subscriptions.entitlement(user.id(), "maxFamilyMembers");
        int used = jdbc.sql("""
                select (select count(*) from family_membership where group_id = ? and left_at is null)
                     + (select count(*) from family_invitation where group_id = ? and status = 'pending' and expires_at > now())""")
            .params(groupId, groupId).query(Integer.class).single();
        if (used >= limit) {
            audit.record(user, "invite", "family_group", groupId, null, false, null);
            throw new ForbiddenException(limit <= 1
                ? "A family plan is required to invite members"
                : "Family member limit of your plan reached");
        }
        byte[] raw = new byte[32];
        random.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        UUID id = UUID.randomUUID();
        OffsetDateTime expires = OffsetDateTime.now().plusDays(INVITATION_DAYS);
        jdbc.sql("""
                insert into family_invitation (id, group_id, inviter_id, relation, token_sha256, expires_at)
                values (?, ?, ?, ?, ?, ?)""")
            .params(id, groupId, user.id(), relation, sha256(token), expires).update();
        audit.record(user, "invite", "family_group", groupId, null, true, null);
        return new Invitation(id, token, relation, expires);
    }

    @Transactional
    public Group accept(CurrentUser user, String token) {
        noAdmin(user);
        var inv = pending(token);
        int already = jdbc.sql("select count(*) from family_membership where group_id = ? and user_id = ? and left_at is null")
            .params(inv.groupId, user.id()).query(Integer.class).single();
        if (already > 0) throw new ConflictException("Already a member");
        jdbc.sql("""
                insert into family_membership (group_id, user_id, relation, member_role) values (?, ?, ?, 'member')
                on conflict (group_id, user_id) do update set relation = excluded.relation, left_at = null, joined_at = now()""")
            .params(inv.groupId, user.id(), inv.relation).update();
        decide(inv.id, "accepted", user.id());
        audit.record(user, "join", "family_group", inv.groupId, null, true, null);
        return group(user, inv.groupId);
    }

    @Transactional
    public void decline(CurrentUser user, String token) {
        var inv = pending(token);
        decide(inv.id, "declined", null);
        audit.record(user, "decline", "family_invitation", inv.id, null, true, null);
    }

    @Transactional
    public void revokeInvitation(CurrentUser user, UUID groupId, UUID invitationId) {
        requireOwner(user, groupId);
        int n = jdbc.sql("""
                update family_invitation set status = 'revoked', decided_at = now()
                where id = ? and group_id = ? and status = 'pending'""")
            .params(invitationId, groupId).update();
        if (n == 0) throw new NotFoundException();
        audit.record(user, "revoke", "family_invitation", invitationId, null, true, null);
    }

    /**
     * The owner removes a member, or a member leaves. Every family-monitoring consent between the
     * leaving person and the remaining members ends at once, in both directions.
     */
    @Transactional
    public void removeMember(CurrentUser user, UUID groupId, UUID memberId) {
        String myRole = role(user.id(), groupId);
        if (myRole == null) throw new NotFoundException();
        boolean self = memberId.equals(user.id());
        if (!self && !"owner".equals(myRole)) throw new ForbiddenException("Only the family owner can remove members");
        if (self && "owner".equals(myRole)) throw new ConflictException("The owner cannot leave the family");
        if (role(memberId, groupId) == null) throw new NotFoundException();
        jdbc.sql("update family_membership set left_at = now() where group_id = ? and user_id = ?")
            .params(groupId, memberId).update();
        List<UUID> others = jdbc.sql("select user_id from family_membership where group_id = ? and left_at is null")
            .param(groupId).query(UUID.class).list();
        others.forEach(o -> consents.revokeFamilyConsentsBetween(memberId, o));
        audit.record(user, self ? "leave" : "remove", "family_group", groupId, null, true, null);
    }

    // ---- helpers -------------------------------------------------------------

    private record PendingInvitation(UUID id, UUID groupId, String relation) {}

    private PendingInvitation pending(String token) {
        var row = jdbc.sql("select id, group_id, relation, status, expires_at from family_invitation where token_sha256 = ?")
            .param(sha256(token))
            .query((rs, i) -> new Object[] {rs.getObject("id", UUID.class), rs.getObject("group_id", UUID.class),
                rs.getString("relation"), rs.getString("status"), rs.getObject("expires_at", OffsetDateTime.class)})
            .optional().orElseThrow(NotFoundException::new);
        if (!"pending".equals(row[3]) || !((OffsetDateTime) row[4]).isAfter(OffsetDateTime.now())) {
            throw new ConflictException("Invitation is no longer valid");
        }
        return new PendingInvitation((UUID) row[0], (UUID) row[1], (String) row[2]);
    }

    private void decide(UUID invitationId, String status, UUID acceptedBy) {
        // One-time even when two people answer at once: the second finds no pending row and its transaction rolls back.
        int n = jdbc.sql("update family_invitation set status = ?, accepted_by = ?, decided_at = now() where id = ? and status = 'pending'")
            .params(status, acceptedBy, invitationId).update();
        if (n == 0) throw new ConflictException("Invitation is no longer valid");
    }

    private Group group(CurrentUser user, UUID groupId) {
        String myRole = role(user.id(), groupId);
        if (myRole == null) throw new NotFoundException();
        var head = jdbc.sql("select name, owner_id from family_group where id = ?").param(groupId)
            .query((rs, i) -> new Object[] {rs.getString("name"), rs.getObject("owner_id", UUID.class)}).single();
        int limit = Math.max(1, subscriptions.entitlement((UUID) head[1], "maxFamilyMembers"));
        List<Member> members = jdbc.sql("""
                select m.user_id, u.display_name, m.relation, m.member_role,
                       c.id as consent_id, c.patient_id, c.scopes, c.expires_at
                from family_membership m join app_user u on u.id = m.user_id
                left join patient p on p.user_id = m.user_id
                left join lateral (
                    select id, patient_id, scopes, expires_at from consent
                    where patient_id = p.id and grantee_id = ? and revoked_at is null
                      and expires_at > now() and purpose = 'family-monitoring'
                    order by expires_at desc limit 1) c on true
                where m.group_id = ? and m.left_at is null
                order by m.member_role desc, m.joined_at, m.user_id""")
            .params(user.id(), groupId)
            .query((rs, i) -> {
                UUID consentId = rs.getObject("consent_id", UUID.class);
                SharedWithMe shared = consentId == null ? null : new SharedWithMe(consentId,
                    rs.getObject("patient_id", UUID.class), List.of((String[]) rs.getArray("scopes").getArray()),
                    rs.getObject("expires_at", OffsetDateTime.class));
                UUID uid = rs.getObject("user_id", UUID.class);
                return new Member(uid, rs.getString("display_name"), rs.getString("relation"),
                    rs.getString("member_role"), uid.equals(user.id()), shared);
            })
            .list();
        return new Group(groupId, (String) head[0], myRole, limit, members);
    }

    private String role(UUID userId, UUID groupId) {
        return jdbc.sql("select member_role from family_membership where group_id = ? and user_id = ? and left_at is null")
            .params(groupId, userId).query(String.class).optional().orElse(null);
    }

    private void requireOwner(CurrentUser user, UUID groupId) {
        String r = role(user.id(), groupId);
        if (r == null) throw new NotFoundException();
        if (!"owner".equals(r)) throw new ForbiddenException("Only the family owner can do this");
    }

    private static void noAdmin(CurrentUser user) {
        if (user.is("admin")) throw new ForbiddenException("Administrators cannot join families");
    }

    static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

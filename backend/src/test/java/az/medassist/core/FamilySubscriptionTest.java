package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Issue #5 — family accounts, invitations, consent-based sharing, subscriptions (B116–B129).
 * Each test creates its own synthetic users so tests stay independent of each other and of the seed.
 */
@IntegrationTest
@TestPropertySource(properties = "medassist.features.flags[family-accounts]=true")
class FamilySubscriptionTest {

    static final String SEED_GROUP = "00000000-0000-4000-8000-0000000fa001";
    static final String P1 = "00000000-0000-4000-8000-000000000001";
    static final RequestPostProcessor PATIENT1 = user("00000000-0000-4000-8000-00000000a001").roles("PATIENT");
    static final RequestPostProcessor FAMILY = user("00000000-0000-4000-8000-00000000f001").roles("CAREGIVER");
    static final RequestPostProcessor ADMIN = user("00000000-0000-4000-8000-00000000e001").roles("ADMIN");
    static final RequestPostProcessor DOCTOR = user("00000000-0000-4000-8000-00000000d001").roles("DOCTOR");

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    /** A fresh synthetic patient (user + patient row). */
    record Person(UUID userId, UUID patientId, RequestPostProcessor auth) {}

    Person newPatient(String name) {
        UUID u = UUID.randomUUID();
        UUID p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', ?)").params(u, name).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, ?)").params(p, u, name).update();
        return new Person(u, p, user(u.toString()).roles("PATIENT"));
    }

    Person newCaregiver(String name) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'caregiver', ?)").params(u, name).update();
        return new Person(u, null, user(u.toString()).roles("CAREGIVER"));
    }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String body(ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    String createFamily(Person owner) throws Exception {
        return JsonPath.read(body(postJson("/api/v1/family", owner.auth(), "{\"name\":\"Demo Test Ailə\"}")
            .andExpect(status().isCreated())), "$.id");
    }

    String invite(Person owner, String groupId) throws Exception {
        return JsonPath.read(body(postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(),
            "{\"relation\":\"parent\"}").andExpect(status().isCreated())), "$.token");
    }

    void startPlan(Person who, String plan) throws Exception {
        postJson("/api/v1/subscription", who.auth(), "{\"planCode\":\"" + plan + "\"}").andExpect(status().isCreated());
    }

    String grant(Person patient, UUID grantee, String scopes) throws Exception {
        String expires = OffsetDateTime.now().plusDays(30).toString();
        return JsonPath.read(body(postJson("/api/v1/consents", patient.auth(), """
            {"granteeId":"%s","scopes":[%s],"purpose":"family-monitoring","expiresAt":"%s"}"""
            .formatted(grantee, scopes, expires)).andExpect(status().isCreated())), "$.id");
    }

    String familyPlan;

    @BeforeEach
    void rememberPlan() {
        familyPlan = jdbc.sql("select to_jsonb(p)::text from subscription_plan p where code = 'family'").query(String.class).single();
    }

    @AfterEach
    void restorePlan() {
        jdbc.sql("""
            update subscription_plan p set entitlements = o.entitlements, price_minor = o.price_minor,
              trial_days = o.trial_days, active = o.active
            from jsonb_populate_record(null::subscription_plan, ?::jsonb) o where p.code = 'family'""")
            .param(familyPlan).update();
    }

    // ---- family dashboard ----------------------------------------------------

    @Test
    void seededFamilyDashboardShowsOnlyWhatWasShared() throws Exception {
        // The caregiver sees the patient's record link because the patient consented (summary + dialysis).
        mvc.perform(get("/api/v1/family").with(FAMILY)).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(SEED_GROUP))
            .andExpect(jsonPath("$[0].myRole").value("member"))
            .andExpect(jsonPath("$[0].members[?(@.role=='owner')].sharedWithMe.patientId").value(P1))
            .andExpect(jsonPath("$[0].members[?(@.role=='owner')].sharedWithMe.scopes[*]").value(
                org.hamcrest.Matchers.containsInAnyOrder("summary", "dialysis")));
        // The patient owner sees the caregiver, who has no patient record and shared nothing.
        mvc.perform(get("/api/v1/family").with(PATIENT1)).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].myRole").value("owner"))
            .andExpect(jsonPath("$[0].members[?(@.role=='member')].sharedWithMe").value(org.hamcrest.Matchers.contains(nullValue())));
    }

    // ---- invitations ---------------------------------------------------------

    @Test
    void inviteNeedsFamilyPlanAndInvitationIsOneTime() throws Exception {
        Person owner = newPatient("Demo Ana");
        Person child = newPatient("Demo Övlad");
        String groupId = createFamily(owner);

        // No subscription → no invitations (entitlement, not access).
        postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(), "{\"relation\":\"child\"}")
            .andExpect(status().isForbidden());
        startPlan(owner, "individual");
        postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(), "{\"relation\":\"child\"}")
            .andExpect(status().isForbidden());

        postJson("/api/v1/subscription/cancel", owner.auth(), "").andExpect(status().isOk());
        jdbc.sql("update subscription set period_start = now() - interval '2 days', period_end = now() - interval '1 second' where owner_id = ?").param(owner.userId()).update();
        startPlan(owner, "family");
        String token = invite(owner, groupId);
        // only the hash is stored
        assertThat(jdbc.sql("select count(*) from family_invitation where token_sha256 = ?").param(token)
            .query(Integer.class).single()).isZero();

        postJson("/api/v1/family/invitations/accept", child.auth(), "{\"token\":\"" + token + "\"}")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.myRole").value("member"))
            .andExpect(jsonPath("$.members", hasSize(2)));
        // reuse is refused
        Person other = newPatient("Demo Başqa");
        postJson("/api/v1/family/invitations/accept", other.auth(), "{\"token\":\"" + token + "\"}")
            .andExpect(status().isConflict());
        postJson("/api/v1/family/invitations/accept", other.auth(), "{\"token\":\"not-a-real-token\"}")
            .andExpect(status().isNotFound());
    }

    @Test
    void memberLimitCountsPendingInvitationsAndOnlyOwnerInvites() throws Exception {
        Person owner = newPatient("Demo Limit");
        String groupId = createFamily(owner);
        startPlan(owner, "family");
        jdbc.sql("update subscription_plan set entitlements = jsonb_set(entitlements, '{maxFamilyMembers}', '2') where code = 'family'").update();
        {
                String token = invite(owner, groupId);
            postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(), "{\"relation\":\"child\"}")
                .andExpect(status().isForbidden());
            Person member = newPatient("Demo Üzv");
            postJson("/api/v1/family/invitations/accept", member.auth(), "{\"token\":\"" + token + "\"}").andExpect(status().isOk());
            // a member cannot invite; an outsider cannot even see the group
            postJson("/api/v1/family/" + groupId + "/invitations", member.auth(), "{\"relation\":\"child\"}")
                .andExpect(status().isForbidden());
            postJson("/api/v1/family/" + groupId + "/invitations", newPatient("Demo Kənar").auth(), "{\"relation\":\"child\"}")
                .andExpect(status().isNotFound());
        }
    }

    @Test
    void declinedAndRevokedInvitationsCannotBeUsed() throws Exception {
        Person owner = newPatient("Demo Rədd");
        String groupId = createFamily(owner);
        startPlan(owner, "family");
        Person invitee = newPatient("Demo Dəvətli");

        String t1 = invite(owner, groupId);
        postJson("/api/v1/family/invitations/decline", invitee.auth(), "{\"token\":\"" + t1 + "\"}").andExpect(status().isNoContent());
        postJson("/api/v1/family/invitations/accept", invitee.auth(), "{\"token\":\"" + t1 + "\"}").andExpect(status().isConflict());

        String body = body(postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(), "{\"relation\":\"spouse\"}"));
        String id = JsonPath.read(body, "$.id");
        String t2 = JsonPath.read(body, "$.token");
        postJson("/api/v1/family/" + groupId + "/invitations/" + id + "/revoke", owner.auth(), "").andExpect(status().isNoContent());
        postJson("/api/v1/family/invitations/accept", invitee.auth(), "{\"token\":\"" + t2 + "\"}").andExpect(status().isConflict());

        String t3 = invite(owner, groupId);
        jdbc.sql("update family_invitation set expires_at = now() - interval '1 minute' where status = 'pending' and group_id = ?::uuid")
            .param(groupId).update();
        postJson("/api/v1/family/invitations/accept", invitee.auth(), "{\"token\":\"" + t3 + "\"}").andExpect(status().isConflict());
    }

    @Test
    void invalidRelationAndAdminAreRejected() throws Exception {
        Person owner = newPatient("Demo Yoxla");
        String groupId = createFamily(owner);
        startPlan(owner, "family");
        postJson("/api/v1/family/" + groupId + "/invitations", owner.auth(), "{\"relation\":\"boss\"}")
            .andExpect(status().isBadRequest());
        String token = invite(owner, groupId);
        postJson("/api/v1/family/invitations/accept", ADMIN, "{\"token\":\"" + token + "\"}").andExpect(status().isForbidden());
        postJson("/api/v1/family", ADMIN, "{\"name\":\"x\"}").andExpect(status().isForbidden());
        // one owned family per user
        postJson("/api/v1/family", owner.auth(), "{\"name\":\"İkinci\"}").andExpect(status().isConflict());
    }

    // ---- B127: membership and subscription never grant record access ---------

    @Test
    void subscriptionAndMembershipNeverGrantRecordAccess() throws Exception {
        Person payer = newPatient("Demo Ödəyən");
        Person grandparent = newPatient("Demo Nənə");
        String groupId = createFamily(payer);
        startPlan(payer, "family");
        String token = invite(payer, groupId);
        postJson("/api/v1/family/invitations/accept", grandparent.auth(), "{\"token\":\"" + token + "\"}").andExpect(status().isOk());

        // Paying owner of a family plan, same family, no consent → nothing.
        mvc.perform(get("/api/v1/patients/" + grandparent.patientId()).with(payer.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/patients/" + grandparent.patientId() + "/timeline").with(payer.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/family").with(payer.auth())).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].members[?(@.role=='member')].sharedWithMe").value(org.hamcrest.Matchers.contains(nullValue())));
        // The reverse holds too: the member does not see the payer.
        mvc.perform(get("/api/v1/patients/" + payer.patientId()).with(grandparent.auth())).andExpect(status().isNotFound());

        // Only the grandparent's own consent opens their summary, and only within its scope.
        String consentId = grant(grandparent, payer.userId(), "\"summary\"");
        mvc.perform(get("/api/v1/patients/" + grandparent.patientId()).with(payer.auth())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/patients/" + grandparent.patientId() + "/timeline").with(payer.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/family").with(payer.auth()))
            .andExpect(jsonPath("$[0].members[?(@.role=='member')].sharedWithMe.consentId").value(consentId));

        // Cancelling the subscription does not change record access either way.
        postJson("/api/v1/subscription/cancel", payer.auth(), "").andExpect(status().isOk());
        mvc.perform(get("/api/v1/patients/" + grandparent.patientId()).with(payer.auth())).andExpect(status().isOk());
    }

    @Test
    void plansCannotBeConfiguredWithRecordAccess() throws Exception {
        mvc.perform(put("/api/v1/admin/plans/family").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":6,\"recordAccess\":true},\"trialDays\":14,\"active\":true}"))
            .andExpect(status().isBadRequest());
        // Defence in depth: the database refuses it as well.
        assertThatThrownBy(() -> jdbc.sql("update subscription_plan set entitlements = '{\"clinicalAccess\":true}' where code = 'family'").update())
            .hasMessageContaining("plan_has_no_clinical_access");
    }

    // ---- consent grant / revoke ---------------------------------------------

    @Test
    void familyConsentOnlyBetweenMembersAndOnlyByThePatient() throws Exception {
        Person patient = newPatient("Demo Razılıq");
        Person stranger = newCaregiver("Demo Yad");
        String expires = OffsetDateTime.now().plusDays(10).toString();
        String req = "{\"granteeId\":\"%s\",\"scopes\":[\"summary\"],\"purpose\":\"%s\",\"expiresAt\":\"%s\"}";

        postJson("/api/v1/consents", patient.auth(), req.formatted(stranger.userId(), "family-monitoring", expires))
            .andExpect(status().isForbidden());
        // A caregiver has no record to share.
        postJson("/api/v1/consents", stranger.auth(), req.formatted(patient.userId(), "family-monitoring", expires))
            .andExpect(status().isForbidden());
        postJson("/api/v1/consents", patient.auth(), req.formatted(stranger.userId(), "research", expires))
            .andExpect(status().isForbidden());
        postJson("/api/v1/consents", patient.auth(), req.formatted(stranger.userId(), "care", expires))
            .andExpect(status().isForbidden());
        postJson("/api/v1/consents", patient.auth(),
                req.formatted(stranger.userId(), "family-monitoring", OffsetDateTime.now().plusYears(3)))
            .andExpect(status().isBadRequest());
        postJson("/api/v1/consents", patient.auth(),
                "{\"granteeId\":\"%s\",\"scopes\":[\"everything\"],\"purpose\":\"family-monitoring\",\"expiresAt\":\"%s\"}"
                    .formatted(stranger.userId(), expires))
            .andExpect(status().isBadRequest());
        // Care consent to a clinician is allowed.
        postJson("/api/v1/consents", patient.auth(),
                req.formatted("00000000-0000-4000-8000-00000000d002", "care", expires))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("active"));
    }

    @Test
    void granteeCanRelinquishAndStrangerCannotRevoke() throws Exception {
        Person owner = newPatient("Demo Sahib");
        Person member = newCaregiver("Demo Qohum");
        String groupId = createFamily(owner);
        startPlan(owner, "family");
        postJson("/api/v1/family/invitations/accept", member.auth(), "{\"token\":\"" + invite(owner, groupId) + "\"}")
            .andExpect(status().isOk());
        String consentId = grant(owner, member.userId(), "\"summary\",\"dialysis\"");
        mvc.perform(get("/api/v1/patients/" + owner.patientId()).with(member.auth())).andExpect(status().isOk());

        postJson("/api/v1/consents/" + consentId + "/revoke", newPatient("Demo Kənar").auth(), "").andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/consents").with(member.auth())).andExpect(jsonPath("$[0].status").value("active"));
        postJson("/api/v1/consents/" + consentId + "/revoke", member.auth(), "").andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/patients/" + owner.patientId()).with(member.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/consents").with(owner.auth())).andExpect(jsonPath("$[0].status").value("revoked"));
    }

    @Test
    void leavingOrRemovalEndsFamilyConsentsBothWays() throws Exception {
        Person owner = newPatient("Demo Baş");
        Person member = newPatient("Demo Getdi");
        String groupId = createFamily(owner);
        startPlan(owner, "family");
        postJson("/api/v1/family/invitations/accept", member.auth(), "{\"token\":\"" + invite(owner, groupId) + "\"}")
            .andExpect(status().isOk());
        grant(owner, member.userId(), "\"summary\"");
        grant(member, owner.userId(), "\"summary\"");
        mvc.perform(get("/api/v1/patients/" + owner.patientId()).with(member.auth())).andExpect(status().isOk());

        // the owner cannot leave; a member cannot remove someone else
        mvc.perform(delete("/api/v1/family/" + groupId + "/members/" + owner.userId()).with(owner.auth())).andExpect(status().isConflict());
        mvc.perform(delete("/api/v1/family/" + groupId + "/members/" + owner.userId()).with(member.auth())).andExpect(status().isForbidden());

        mvc.perform(delete("/api/v1/family/" + groupId + "/members/" + member.userId()).with(member.auth())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/patients/" + owner.patientId()).with(member.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/patients/" + member.patientId()).with(owner.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/family").with(member.auth())).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void dialysisEndpointsAreHiddenWhileDialysisFlagIsOff() throws Exception {
        // This context leaves medassist.features.flags.dialysis at its default (false).
        mvc.perform(get("/api/v1/patients/" + P1 + "/dialysis-sessions").with(PATIENT1)).andExpect(status().isNotFound());
        postJson("/api/v1/patients/" + P1 + "/dialysis-sessions", PATIENT1, "{}").andExpect(status().isNotFound());
    }

    // ---- subscriptions -------------------------------------------------------

    @Test
    void plansNeverShowInventedPrices() throws Exception {
        mvc.perform(get("/api/v1/plans").with(PATIENT1)).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(4)))
            .andExpect(jsonPath("$[?(@.priceSet == true)]", hasSize(0)))
            .andExpect(jsonPath("$[*].priceMinor").value(org.hamcrest.Matchers.everyItem(nullValue())));
    }

    @Test
    void trialRenewCancelResumeWithSandboxBillingHistory() throws Exception {
        Person p = newPatient("Demo Abunə");
        mvc.perform(get("/api/v1/subscription").with(p.auth())).andExpect(status().isNotFound());
        postJson("/api/v1/subscription", p.auth(), "{\"planCode\":\"family\"}").andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("trial"))
            .andExpect(jsonPath("$.entitlements.maxFamilyMembers").value(6));
        postJson("/api/v1/subscription", p.auth(), "{\"planCode\":\"individual\"}").andExpect(status().isConflict());

        // No owner price → no charge possible (B128).
        postJson("/api/v1/subscription/renew", p.auth(), "").andExpect(status().isConflict());

        // Owner sets a price through the admin page (value here is a test value, not a real price).
        mvc.perform(put("/api/v1/admin/plans/family").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":6,\"profiles\":6,\"sharedCalendar\":true},\"priceMinor\":100,\"trialDays\":14,\"active\":true}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.priceSet").value(true));
        postJson("/api/v1/subscription/renew", p.auth(), "").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("active"));

        postJson("/api/v1/subscription/cancel", p.auth(), "").andExpect(status().isOk())
            .andExpect(jsonPath("$.cancelAtPeriodEnd").value(true))
            .andExpect(jsonPath("$.status").value("active")); // features stay until period end
        postJson("/api/v1/subscription/renew", p.auth(), "").andExpect(status().isConflict());
        postJson("/api/v1/subscription/cancel", p.auth(), "").andExpect(status().isConflict());
        postJson("/api/v1/subscription/resume", p.auth(), "").andExpect(status().isOk())
            .andExpect(jsonPath("$.cancelAtPeriodEnd").value(false));

        mvc.perform(get("/api/v1/subscription/billing").with(p.auth())).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(4)))
            .andExpect(jsonPath("$[*].provider").value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("sandbox"))))
            .andExpect(jsonPath("$[?(@.kind=='renewal')].amountMinor").value(org.hamcrest.Matchers.contains(100)));
        // another user sees none of it
        mvc.perform(get("/api/v1/subscription/billing").with(newPatient("Demo Digər").auth())).andExpect(jsonPath("$", hasSize(0)));
        // billing history is append-only
        assertThatThrownBy(() -> jdbc.sql("delete from billing_event").update()).hasMessageContaining("append-only");
    }

    @Test
    void endedPeriodExpiresOrCancels() throws Exception {
        Person p = newPatient("Demo Bitən");
        startPlan(p, "individual");
        jdbc.sql("update subscription set period_start = now() - interval '2 days', period_end = now() - interval '1 second' where owner_id = ?").param(p.userId()).update();
        mvc.perform(get("/api/v1/subscription").with(p.auth())).andExpect(status().isNotFound());
        assertThat(jdbc.sql("select status from subscription where owner_id = ?").param(p.userId()).query(String.class).single())
            .isEqualTo("expired");
        // a new one can start afterwards
        startPlan(p, "individual");
    }

    @Test
    void adminPlanPageIsAdminOnlyAndValidated() throws Exception {
        mvc.perform(get("/api/v1/admin/plans").with(PATIENT1)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/plans").with(DOCTOR)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/plans").with(ADMIN)).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(4)));
        mvc.perform(put("/api/v1/admin/plans/family").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":\"many\"},\"trialDays\":14,\"active\":true}"))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/v1/admin/plans/family").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":6},\"priceMinor\":-5,\"trialDays\":14,\"active\":true}"))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/v1/admin/plans/gold").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":6},\"trialDays\":14,\"active\":true}"))
            .andExpect(status().isNotFound());
        // An inactive plan is hidden from users and cannot be started.
        mvc.perform(put("/api/v1/admin/plans/family").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"entitlements\":{\"maxFamilyMembers\":6,\"profiles\":6,\"sharedCalendar\":true},\"trialDays\":14,\"active\":false}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/v1/plans").with(PATIENT1)).andExpect(jsonPath("$", hasSize(3)));
        postJson("/api/v1/subscription", newPatient("Demo Qeyri-aktiv").auth(), "{\"planCode\":\"family\"}")
            .andExpect(status().isNotFound());
        // admins do not subscribe
        postJson("/api/v1/subscription", ADMIN, "{\"planCode\":\"individual\"}").andExpect(status().isNotFound());
    }

    @Test
    void actionsAreAudited() throws Exception {
        int before = jdbc.sql("select count(*) from audit_event where resource_type in ('family_group','consent','subscription')")
            .query(Integer.class).single();
        Person p = newPatient("Demo Audit");
        createFamily(p);
        startPlan(p, "family");
        int after = jdbc.sql("select count(*) from audit_event where resource_type in ('family_group','consent','subscription')")
            .query(Integer.class).single();
        assertThat(after).isEqualTo(before + 2);
    }

    @Test
    void oneInvitationAcceptedByTwoPeopleAtOnceAdmitsOnlyOne() throws Exception {
        for (int round = 0; round < 6; round++) {
            Person owner = newPatient("Demo Yarış"), a = newPatient("Demo A"), b = newPatient("Demo B");
            String groupId = createFamily(owner);
            startPlan(owner, "family");
            String body = "{\"token\":\"" + invite(owner, groupId) + "\"}";
            assertThat(Together.statuses(List.of(
                () -> postJson("/api/v1/family/invitations/accept", a.auth(), body).andReturn().getResponse().getStatus(),
                () -> postJson("/api/v1/family/invitations/accept", b.auth(), body).andReturn().getResponse().getStatus())))
                .containsExactly(200, 409);
            assertThat(jdbc.sql("select count(*) from family_membership where group_id = ?::uuid and left_at is null").param(groupId)
                .query(Integer.class).single()).isEqualTo(2);   // owner + one
        }
    }
}

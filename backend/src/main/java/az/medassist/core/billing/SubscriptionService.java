package az.medassist.core.billing;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Plans, trial, renewal, cancellation and billing history (B123–B126, B128). Payments are
 * sandbox records only. A subscription only unlocks product features; it never grants access
 * to anybody's health record (B127) — AccessPolicy does not read this table.
 */
@Service
public class SubscriptionService {

    public record Plan(String code, Map<String, Object> entitlements, Integer priceMinor, boolean priceSet,
                       String currency, int trialDays, int periodMonths, boolean active) {}

    public record Subscription(UUID id, String planCode, String status, OffsetDateTime periodStart,
                               OffsetDateTime periodEnd, boolean cancelAtPeriodEnd, Map<String, Object> entitlements) {}

    public record BillingEvent(UUID id, String kind, Integer amountMinor, String currency, String provider,
                               OffsetDateTime at) {}

    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final ObjectMapper json;

    public SubscriptionService(JdbcClient jdbc, AuditLog audit, ObjectMapper json) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.json = json;
    }

    @Transactional(readOnly = true)
    public List<Plan> plans(boolean includeInactive) {
        return jdbc.sql("select * from subscription_plan where active or ? order by code")
            .param(includeInactive).query(this::plan).list();
    }

    @Transactional
    public Optional<Subscription> current(UUID userId) {
        expireEnded(userId);
        return jdbc.sql("""
                select s.*, p.entitlements from subscription s join subscription_plan p on p.code = s.plan_code
                where s.owner_id = ? and s.status in ('trial','active')""")
            .param(userId).query(this::subscription).optional();
    }

    @Transactional
    public Subscription start(CurrentUser user, String planCode) {
        if (user.is("admin")) throw new NotFoundException();
        Plan plan = plans(false).stream().filter(p -> p.code().equals(planCode)).findFirst()
            .orElseThrow(NotFoundException::new);
        if (current(user.id()).isPresent()) throw new ConflictException("A subscription is already active");
        UUID id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        if (plan.trialDays() > 0) {
            insert(id, user.id(), plan.code(), "trial", now, now.plusDays(plan.trialDays()));
            event(id, "trial-start", null, plan.currency());
        } else {
            requirePrice(plan);
            insert(id, user.id(), plan.code(), "active", now, now.plusMonths(plan.periodMonths()));
            event(id, "renewal", plan.priceMinor(), plan.currency());
        }
        audit.record(user, "start", "subscription", id, null, true, null);
        return current(user.id()).orElseThrow();
    }

    /** Sandbox renewal: records a charge of the owner-set price and extends the period. */
    @Transactional
    public Subscription renew(CurrentUser user) {
        Subscription s = current(user.id()).orElseThrow(NotFoundException::new);
        if (s.cancelAtPeriodEnd()) throw new ConflictException("Subscription is cancelled; resume it first");
        Plan plan = plans(true).stream().filter(p -> p.code().equals(s.planCode())).findFirst().orElseThrow();
        requirePrice(plan);
        OffsetDateTime now = OffsetDateTime.now();
        if (s.status().equals("trial")) {
            jdbc.sql("update subscription set status = 'active', period_start = ?, period_end = ? where id = ?")
                .params(now, now.plusMonths(plan.periodMonths()), s.id()).update();
        } else {
            jdbc.sql("update subscription set period_end = ? where id = ?")
                .params(s.periodEnd().plusMonths(plan.periodMonths()), s.id()).update();
        }
        event(s.id(), "renewal", plan.priceMinor(), plan.currency());
        audit.record(user, "renew", "subscription", s.id(), null, true, null);
        return current(user.id()).orElseThrow();
    }

    /** Cancellation keeps access to features until the end of the paid or trial period. */
    @Transactional
    public Subscription cancel(CurrentUser user) {
        return setCancel(user, true, "cancel");
    }

    @Transactional
    public Subscription resume(CurrentUser user) {
        return setCancel(user, false, "resume");
    }

    @Transactional(readOnly = true)
    public List<BillingEvent> billing(CurrentUser user) {
        return jdbc.sql("""
                select b.* from billing_event b join subscription s on s.id = b.subscription_id
                where s.owner_id = ? order by b.at desc, b.id""")
            .param(user.id())
            .query((rs, i) -> new BillingEvent(rs.getObject("id", UUID.class), rs.getString("kind"),
                (Integer) rs.getObject("amount_minor"), rs.getString("currency"), rs.getString("provider"),
                rs.getObject("at", OffsetDateTime.class)))
            .list();
    }

    /** Current entitlement value as an int (0 when there is no current subscription). */
    public int entitlement(UUID userId, String key) {
        return current(userId).map(s -> s.entitlements().get(key))
            .filter(Number.class::isInstance).map(v -> ((Number) v).intValue()).orElse(0);
    }

    @Transactional
    public Plan updatePlan(CurrentUser admin, String code, Map<String, Object> entitlements, Integer priceMinor,
                           int trialDays, boolean active) {
        Entitlements.validate(entitlements);
        int n = jdbc.sql("""
                update subscription_plan set entitlements = ?::jsonb, price_minor = ?, trial_days = ?, active = ?,
                  updated_at = now() where code = ?""")
            .params(write(entitlements), priceMinor, trialDays, active, code).update();
        if (n == 0) throw new NotFoundException();
        audit.record(admin, "update", "subscription_plan", null, null, true, null);
        return plans(true).stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
    }

    private Subscription setCancel(CurrentUser user, boolean cancel, String kind) {
        Subscription s = current(user.id()).orElseThrow(NotFoundException::new);
        if (s.cancelAtPeriodEnd() == cancel) throw new ConflictException("No change");
        jdbc.sql("update subscription set cancel_at_period_end = ? where id = ?").params(cancel, s.id()).update();
        event(s.id(), kind, null, "AZN");
        audit.record(user, kind, "subscription", s.id(), null, true, null);
        return current(user.id()).orElseThrow();
    }

    private void expireEnded(UUID userId) {
        jdbc.sql("""
                update subscription set status = case when cancel_at_period_end then 'cancelled' else 'expired' end
                where owner_id = ? and status in ('trial','active') and period_end <= now()""")
            .param(userId).update();
    }

    private static void requirePrice(Plan plan) {
        // B128: the price comes from the owner; without one the plan cannot be paid for.
        if (!plan.priceSet()) throw new ConflictException("Price not set by the owner yet");
    }

    private void insert(UUID id, UUID owner, String plan, String status, OffsetDateTime start, OffsetDateTime end) {
        jdbc.sql("insert into subscription (id, owner_id, plan_code, status, period_start, period_end) values (?,?,?,?,?,?)")
            .params(id, owner, plan, status, start, end).update();
    }

    private void event(UUID subscriptionId, String kind, Integer amount, String currency) {
        jdbc.sql("insert into billing_event (id, subscription_id, kind, amount_minor, currency) values (?,?,?,?,?)")
            .params(UUID.randomUUID(), subscriptionId, kind, amount, currency).update();
    }

    private Plan plan(ResultSet rs, int i) throws SQLException {
        Integer price = (Integer) rs.getObject("price_minor");
        return new Plan(rs.getString("code"), read(rs.getString("entitlements")), price, price != null,
            rs.getString("currency"), rs.getInt("trial_days"), rs.getInt("period_months"), rs.getBoolean("active"));
    }

    private Subscription subscription(ResultSet rs, int i) throws SQLException {
        return new Subscription(rs.getObject("id", UUID.class), rs.getString("plan_code"), rs.getString("status"),
            rs.getObject("period_start", OffsetDateTime.class), rs.getObject("period_end", OffsetDateTime.class),
            rs.getBoolean("cancel_at_period_end"), read(rs.getString("entitlements")));
    }

    private Map<String, Object> read(String s) {
        try { return json.readValue(s, MAP); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private String write(Map<String, Object> m) {
        try { return json.writeValueAsString(m); } catch (Exception e) { throw new IllegalStateException(e); }
    }
}

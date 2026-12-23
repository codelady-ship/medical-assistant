package az.medassist.core.pharmacy;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.config.FeatureFlags;
import az.medassist.core.notify.NotificationService;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.GoneException;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #18 pharmacy network (mock). Rules enforced here and tested in PharmacyTest:
 * <ul>
 *   <li>Only admin-verified pharmacies are listed or may dispense (A256).</li>
 *   <li>Stock shows "available" only while the pharmacy's confirmation is fresh; otherwise "unknown" (A260). No prices (A261).</li>
 *   <li>Supply requests follow a fixed state machine; the patient is notified at every step (A258, A259).</li>
 *   <li>A QR holds only an opaque random token — no FIN, name, diagnosis or drug; only its SHA-256 is stored;
 *       it expires and is revoked with the prescription (A263, A264).</li>
 *   <li>Dispensing never exceeds quantity × (1 + refills); every dispense is append-only (A266, A273).</li>
 *   <li>There is no FIN lookup for pharmacy staff at all (A269).</li>
 * </ul>
 */
@Service
public class PharmacyService {

    public record PharmacyInput(String name, String address, BigDecimal lat, BigDecimal lng, String hours, String phone, String chain,
                                boolean acceptsRx, String orderChannel, String licenceRef) {}
    public record Pharmacy(UUID id, String name, String address, BigDecimal lat, BigDecimal lng, String hours, String phone, String chain,
                           boolean acceptsRx, String orderChannel, String status, String stock) {}
    public record Supply(UUID id, UUID pharmacyId, String pharmacyName, String drug, int quantity, String status, OffsetDateTime updatedAt) {}
    public record Qr(String token, String qrText, OffsetDateTime expiresAt) {}
    public record Scan(UUID prescriptionId, String drug, String activeIngredient, String dose, String regimen, int quantity, int refills,
                       int dispensed, int remaining, boolean controlled, LocalDate validUntil) {}
    public record Dispense(OffsetDateTime at, int quantity, String pharmacy) {}

    static final String QR_PREFIX = "MA1:";
    static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    /** who may move a request from → to */
    static final Map<String, Set<String>> PHARMACY_MOVES = Map.of(
        "REQUESTED", Set.of("ACCEPTED", "REJECTED"), "ACCEPTED", Set.of("IN_TRANSIT", "REJECTED", "AVAILABLE"), "IN_TRANSIT", Set.of("AVAILABLE"));
    static final Set<String> PATIENT_CANCELLABLE = Set.of("REQUESTED", "ACCEPTED", "IN_TRANSIT");

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final NotificationService notifications;
    private final FeatureFlags flags;
    private final int stockFreshHours;
    private final int qrTtlHours;
    private final SecureRandom random = new SecureRandom();

    public PharmacyService(JdbcClient jdbc, AuditLog audit, NotificationService notifications, FeatureFlags flags,
                           @Value("${medassist.pharmacy.stock-fresh-hours:24}") int stockFreshHours,
                           @Value("${medassist.pharmacy.qr-ttl-hours:72}") int qrTtlHours) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.notifications = notifications;
        this.flags = flags;
        this.stockFreshHours = stockFreshHours;
        this.qrTtlHours = qrTtlHours;
    }

    // ---- directory -------------------------------------------------------------------------------

    @Transactional
    public Pharmacy register(CurrentUser user, PharmacyInput in) {
        if (!user.is("pharmacist")) throw new NotFoundException();
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into pharmacy (id, name, address, lat, lng, hours, phone, chain, accepts_rx, order_channel, licence_ref, created_by)
                values (?,?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, in.name().strip(), in.address().strip(), in.lat(), in.lng(), in.hours().strip(), in.phone().strip(),
                in.chain() == null ? null : in.chain().strip(), in.acceptsRx(), in.orderChannel(), in.licenceRef().strip(), user.id())
            .update();
        jdbc.sql("insert into pharmacy_staff (pharmacy_id, user_id) values (?,?)").params(id, user.id()).update();
        audit.record(user, "register", "pharmacy", id, null, true, "SELF");
        return pharmacy(id, null);
    }

    /** A256: an admin verifies against the licence and real activity; suspension removes it from every list. */
    @Transactional
    public Pharmacy setStatus(CurrentUser admin, UUID id, String status) {
        if (!admin.is("admin")) throw new NotFoundException();
        int n = jdbc.sql("""
                update pharmacy set status = ?, verified_by = case when ? = 'verified' then ? else null end,
                  verified_at = case when ? = 'verified' then now() else null end where id = ?""")
            .params(status, status, admin.id(), status, id).update();
        if (n == 0) throw new NotFoundException();
        audit.record(admin, "pharmacy-" + status, "pharmacy", id, null, true, "ADMIN");
        return pharmacy(id, null);
    }

    @Transactional(readOnly = true)
    public List<Pharmacy> search(String drug) {
        String d = drug == null || drug.isBlank() ? null : drug.strip().toLowerCase();
        return jdbc.sql("select id from pharmacy where status = 'verified' order by name").query(UUID.class).list()
            .stream().map(id -> pharmacy(id, d)).toList();
    }

    @Transactional
    public Pharmacy confirmStock(CurrentUser user, UUID pharmacyId, String drug, boolean available) {
        requireStaff(user, pharmacyId);
        jdbc.sql("""
                insert into pharmacy_stock (pharmacy_id, drug, available, confirmed_by) values (?,?,?,?)
                on conflict (pharmacy_id, drug) do update set available = excluded.available, confirmed_at = now(), confirmed_by = excluded.confirmed_by""")
            .params(pharmacyId, drug.strip().toLowerCase(), available, user.id()).update();
        return pharmacy(pharmacyId, drug.strip().toLowerCase());
    }

    // ---- supply requests (A258, A259) --------------------------------------------------------------

    @Transactional
    public Supply request(CurrentUser user, UUID pharmacyId, String drug, int quantity) {
        UUID patientId = jdbc.sql("select id from patient where user_id = ?").param(user.id()).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
        boolean verified = jdbc.sql("select count(*) from pharmacy where id = ? and status = 'verified'").param(pharmacyId)
            .query(Integer.class).single() > 0;
        if (!verified) throw new NotFoundException();
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into supply_request (id, patient_id, pharmacy_id, drug, quantity, created_by) values (?,?,?,?,?,?)")
            .params(id, patientId, pharmacyId, drug.strip(), quantity, user.id()).update();
        event(id, null, "REQUESTED", user);
        audit.record(user, "supply-request", "supply_request", id, patientId, true, "SELF");
        return supply(id);
    }

    @Transactional
    public Supply move(CurrentUser user, UUID id, String to) {
        record Row(UUID pharmacyId, UUID patientId, UUID patientUser, String status) {}
        Row r = jdbc.sql("""
                select s.pharmacy_id, s.patient_id, p.user_id, s.status from supply_request s join patient p on p.id = s.patient_id
                where s.id = ? for update of s""").param(id)
            .query((rs, i) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4)))
            .optional().orElseThrow(NotFoundException::new);
        boolean patient = user.id().equals(r.patientUser());
        boolean staff = isStaff(user, r.pharmacyId());
        if (!patient && !staff) throw new NotFoundException();
        boolean allowed = "CANCELLED".equals(to) ? patient && PATIENT_CANCELLABLE.contains(r.status())
            : staff && PHARMACY_MOVES.getOrDefault(r.status(), Set.of()).contains(to);
        if (!allowed) throw new ConflictException("Cannot move a " + r.status() + " request to " + to);
        jdbc.sql("update supply_request set status = ?, updated_at = now() where id = ?").params(to, id).update();
        UUID eventRef = event(id, r.status(), to, user);
        if (!patient && flags.isEnabled("notifications")) {
            notifications.notify(r.patientUser(), r.patientId(), "supply-request", "info", "Dərman sorğusu: " + statusText(to), "supply_event", eventRef);
        }
        audit.record(user, "supply-" + to.toLowerCase(), "supply_request", id, r.patientId(), true, patient ? "SELF" : "PHARMACY");
        return supply(id);
    }

    @Transactional(readOnly = true)
    public List<Supply> supplies(CurrentUser user) {
        if (user.is("pharmacist")) {
            return supplyQuery("s.pharmacy_id in (select pharmacy_id from pharmacy_staff where user_id = ?)", user.id());
        }
        return supplyQuery("s.patient_id in (select id from patient where user_id = ?)", user.id());
    }

    // ---- QR and dispensing (A263–A267, A270–A273) ------------------------------------------------

    /** The patient (or the prescriber) issues a QR for an approved, still-valid prescription. Any older QR stops working. */
    @Transactional
    public Qr issueQr(CurrentUser user, UUID prescriptionId) {
        record Rx(UUID patientUser, UUID prescriber, String status, LocalDate validUntil) {}
        Rx rx = jdbc.sql("""
                select p.user_id, r.prescriber_id, r.status, r.valid_until from prescription r join patient p on p.id = r.patient_id where r.id = ?""")
            .param(prescriptionId)
            .query((rs, i) -> new Rx(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class)))
            .optional().orElseThrow(NotFoundException::new);
        if (!user.id().equals(rx.patientUser()) && !user.id().equals(rx.prescriber())) throw new NotFoundException();
        if (!"approved".equals(rx.status())) throw new ConflictException("Only an approved prescription gets a QR");
        OffsetDateTime validEnd = rx.validUntil().plusDays(1).atStartOfDay(BAKU).toOffsetDateTime();
        if (!validEnd.isAfter(OffsetDateTime.now())) throw new ConflictException("The prescription has expired");
        jdbc.sql("update rx_token set revoked_at = now() where prescription_id = ? and revoked_at is null").param(prescriptionId).update();
        byte[] raw = new byte[32];
        random.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        OffsetDateTime ttl = OffsetDateTime.now().plusHours(qrTtlHours);
        OffsetDateTime expires = ttl.isBefore(validEnd) ? ttl : validEnd;
        jdbc.sql("insert into rx_token (id, prescription_id, token_hash, expires_at, created_by) values (?,?,?,?,?)")
            .params(UUID.randomUUID(), prescriptionId, hash(token), expires, user.id()).update();
        audit.record(user, "qr-issue", "prescription", prescriptionId, null, true, "SELF");
        return new Qr(token, QR_PREFIX + token, expires);
    }

    @Transactional
    public Scan scan(CurrentUser user, String token) {
        Resolved r = resolve(user, token, "scan");
        return r.scan();
    }

    @Transactional
    public Scan dispense(CurrentUser user, String token, int quantity) {
        Resolved r = resolve(user, token, "dispense");
        if (quantity < 1) throw new IllegalArgumentException("quantity must be positive");
        if (quantity > r.scan().remaining()) {
            audit.record(user, "dispense", "prescription", r.scan().prescriptionId(), r.patientId(), false, "OVER-QUANTITY");
            throw new ConflictException("Only " + r.scan().remaining() + " remain on this prescription");
        }
        jdbc.sql("insert into rx_dispense (id, prescription_id, pharmacy_id, pharmacist_id, quantity) values (?,?,?,?,?)")
            .params(UUID.randomUUID(), r.scan().prescriptionId(), r.pharmacyId(), user.id(), quantity).update();
        audit.record(user, "dispense", "prescription", r.scan().prescriptionId(), r.patientId(), true, "QR");
        return resolve(user, token, "dispense-read").scan();
    }

    /** A267: the patient and the prescriber see when and where it was dispensed. */
    @Transactional(readOnly = true)
    public List<Dispense> dispenses(CurrentUser user, UUID prescriptionId) {
        boolean allowed = jdbc.sql("""
                select count(*) from prescription r join patient p on p.id = r.patient_id
                where r.id = ? and (p.user_id = ? or r.prescriber_id = ?)""").params(prescriptionId, user.id(), user.id())
            .query(Integer.class).single() > 0;
        if (!allowed) throw new NotFoundException();
        return jdbc.sql("""
                select d.dispensed_at, d.quantity, ph.name from rx_dispense d join pharmacy ph on ph.id = d.pharmacy_id
                where d.prescription_id = ? order by d.dispensed_at""").param(prescriptionId)
            .query((rs, i) -> new Dispense(rs.getObject(1, OffsetDateTime.class), rs.getInt(2), rs.getString(3))).list();
    }

    // ---- helpers -------------------------------------------------------------------------------

    record Resolved(Scan scan, UUID patientId, UUID pharmacyId) {}

    /** Pharmacist of a verified pharmacy + live token + approved, unexpired prescription with an active prescriber. */
    private Resolved resolve(CurrentUser user, String token, String action) {
        UUID pharmacyId = jdbc.sql("""
                select s.pharmacy_id from pharmacy_staff s join pharmacy p on p.id = s.pharmacy_id
                where s.user_id = ? and p.status = 'verified' and p.accepts_rx limit 1""").param(user.id()).query(UUID.class).optional()
            .orElse(null);
        if (!user.is("pharmacist") || pharmacyId == null) {
            audit.record(user, action, "rx_token", null, null, false, "NOT-PHARMACY");
            throw new NotFoundException();
        }
        String t = token == null ? "" : token.strip();
        if (t.startsWith(QR_PREFIX)) t = t.substring(QR_PREFIX.length());
        record Tok(UUID prescriptionId, OffsetDateTime expires, OffsetDateTime revoked) {}
        Tok tok = jdbc.sql("select prescription_id, expires_at, revoked_at from rx_token where token_hash = ?").param(hash(t))
            .query((rs, i) -> new Tok(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class), rs.getObject(3, OffsetDateTime.class)))
            .optional().orElse(null);
        if (tok == null) {
            audit.record(user, action, "rx_token", null, null, false, "UNKNOWN-TOKEN");
            throw new NotFoundException();
        }
        record Rx(UUID patientId, String drug, String ingredient, String dose, String regimen, int quantity, int refills, LocalDate validUntil,
                  boolean controlled, String status, String prescriberRole) {}
        Rx rx = jdbc.sql("""
                select r.patient_id, r.drug, r.active_ingredient, r.dose, r.regimen, r.quantity, r.refills, r.valid_until, r.controlled, r.status, u.role
                from prescription r join app_user u on u.id = r.prescriber_id where r.id = ?"""
                // a dispense locks the prescription, so two simultaneous ones cannot both count the same remainder
                + ("dispense".equals(action) ? " for update of r" : "")).param(tok.prescriptionId())
            .query((rs, i) -> new Rx(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getInt(6), rs.getInt(7), rs.getObject(8, LocalDate.class), rs.getBoolean(9), rs.getString(10), rs.getString(11)))
            .single();
        boolean expired = tok.expires().isBefore(OffsetDateTime.now()) || rx.validUntil().isBefore(LocalDate.now(BAKU));
        if (tok.revoked() != null || expired || !"approved".equals(rx.status())) {
            audit.record(user, action, "prescription", tok.prescriptionId(), rx.patientId(), false, tok.revoked() != null ? "REVOKED" : "EXPIRED");
            throw new GoneException("This QR is no longer valid");
        }
        // A270: a controlled prescription is honoured only from a prescriber who is (still) a doctor
        if (rx.controlled() && !"doctor".equals(rx.prescriberRole())) {
            audit.record(user, action, "prescription", tok.prescriptionId(), rx.patientId(), false, "PRESCRIBER-AUTHORITY");
            throw new ConflictException("Prescriber authority for a controlled drug could not be confirmed");
        }
        int dispensed = jdbc.sql("select coalesce(sum(quantity), 0) from rx_dispense where prescription_id = ?").param(tok.prescriptionId())
            .query(Integer.class).single();
        int allowed = rx.quantity() * (1 + rx.refills());
        if ("scan".equals(action)) audit.record(user, "scan", "prescription", tok.prescriptionId(), rx.patientId(), true, "QR");
        return new Resolved(new Scan(tok.prescriptionId(), rx.drug(), rx.ingredient(), rx.dose(), rx.regimen(), rx.quantity(), rx.refills(),
            dispensed, allowed - dispensed, rx.controlled(), rx.validUntil()), rx.patientId(), pharmacyId);
    }

    private boolean isStaff(CurrentUser user, UUID pharmacyId) {
        return user.is("pharmacist") && jdbc.sql("select count(*) from pharmacy_staff where pharmacy_id = ? and user_id = ?")
            .params(pharmacyId, user.id()).query(Integer.class).single() > 0;
    }

    private void requireStaff(CurrentUser user, UUID pharmacyId) {
        if (!isStaff(user, pharmacyId)) throw new NotFoundException();
    }

    private UUID event(UUID requestId, String from, String to, CurrentUser user) {
        Long id = jdbc.sql("insert into supply_event (request_id, from_status, to_status, by_user) values (?,?,?,?) returning id")
            .params(requestId, from, to, user.id()).query(Long.class).single();
        return UUID.nameUUIDFromBytes(("supply-event-" + id).getBytes(StandardCharsets.UTF_8));
    }

    static String statusText(String s) {
        return switch (s) {
            case "ACCEPTED" -> "aptek qəbul etdi";
            case "IN_TRANSIT" -> "yoldadır";
            case "AVAILABLE" -> "aptekdə hazırdır";
            case "REJECTED" -> "aptek imtina etdi";
            default -> s.toLowerCase();
        };
    }

    private Pharmacy pharmacy(UUID id, String drug) {
        return jdbc.sql("""
                select p.*, case when ?::text is null then null
                  else coalesce((select case when not s.available then 'unavailable'
                                             when s.confirmed_at > now() - make_interval(hours => ?) then 'available'
                                             else 'unknown' end
                                 from pharmacy_stock s where s.pharmacy_id = p.id and s.drug = ?), 'unknown') end as stock
                from pharmacy p where p.id = ?""")
            .params(drug, stockFreshHours, drug, id)
            .query((rs, i) -> new Pharmacy(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("address"), rs.getBigDecimal("lat"),
                rs.getBigDecimal("lng"), rs.getString("hours"), rs.getString("phone"), rs.getString("chain"), rs.getBoolean("accepts_rx"),
                rs.getString("order_channel"), rs.getString("status"), rs.getString("stock")))
            .optional().orElseThrow(NotFoundException::new);
    }

    private Supply supply(UUID id) {
        List<Supply> l = supplyQuery("s.id = ?", id);
        if (l.isEmpty()) throw new NotFoundException();
        return l.get(0);
    }

    private List<Supply> supplyQuery(String where, UUID param) {
        return jdbc.sql("""
                select s.id, s.pharmacy_id, p.name, s.drug, s.quantity, s.status, s.updated_at
                from supply_request s join pharmacy p on p.id = s.pharmacy_id where %s order by s.updated_at desc""".formatted(where))
            .param(param)
            .query((rs, i) -> new Supply(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4),
                rs.getInt(5), rs.getString(6), rs.getObject(7, OffsetDateTime.class)))
            .list();
    }

    static byte[] hash(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

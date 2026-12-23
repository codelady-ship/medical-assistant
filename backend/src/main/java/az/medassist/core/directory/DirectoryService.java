package az.medassist.core.directory;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.config.FeatureFlags;
import az.medassist.core.notify.NotificationService;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #17 specialist directory. Listing and booking show VERIFIED profiles only (A249); verification is an
 * admin decision recorded in an append-only log (A247, A248). Payment is a sandbox hold — no money moves.
 * Ordering never depends on payment: soonest free slot, then rating count, then name (P025).
 */
@Service
public class DirectoryService {

    public record ProfileInput(String kind, String displayName, String specialty, String city, UUID clinicId, List<String> languages,
                               boolean online, boolean inPerson, Integer experienceYears, Integer priceMinor, String firstSession,
                               Integer firstSessionPriceMinor, int sessionMinutes, String licenseRef, String bio) {}

    public record Profile(UUID id, String kind, String displayName, String specialty, String city, String clinic, List<String> languages,
                          boolean online, boolean inPerson, Integer experienceYears, Integer priceMinor, String firstSession,
                          Integer firstSessionPriceMinor, int sessionMinutes, String credentialStatus, BigDecimal rating, int reviews,
                          OffsetDateTime nextSlot, String bio) {}

    public record Filter(String specialty, String city, String language, Boolean online, Integer maxPriceMinor, Integer minExperience,
                         UUID clinicId, OffsetDateTime availableFrom) {}

    public record Booking(UUID id, UUID slotId, UUID profileId, OffsetDateTime startsAt, String status, int amountMinor,
                          String paymentStatus, String provider) {}

    /** #13 A188: one row per slot of the specialist's unified calendar (online, phone and walk-in). */
    public record CalendarEntry(UUID slotId, OffsetDateTime startsAt, OffsetDateTime endsAt, String mode, String state,
                                UUID bookingId, String channel, String label) {}

    /** #13 A197: after a completed visit the response offers the next free slot. */
    public record Outcome(Booking booking, OffsetDateTime nextFreeSlot) {}

    /** A193: a payment hold that has run out, for alias b. */
    private static final String LAPSED_HOLD = "b.status = 'pending-payment' and b.hold_expires_at < now()";
    /** A booking (alias b) that still occupies its slot: what search, calendar and booking all mean by "taken" (index booking_one_live). */
    private static final String TAKES_SLOT = "b.status not in ('cancelled','cancelled-by-specialist','expired') and not (" + LAPSED_HOLD + ")";

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final NotificationService notifications;
    private final FeatureFlags flags;
    private final int holdMinutes;

    public DirectoryService(JdbcClient jdbc, AuditLog audit, NotificationService notifications, FeatureFlags flags,
                            @org.springframework.beans.factory.annotation.Value("${medassist.booking.hold-minutes:10}") int holdMinutes) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.notifications = notifications;
        this.flags = flags;
        this.holdMinutes = holdMinutes;
    }

    // ---- specialist side -----------------------------------------------------------------

    /** A clinician submits or edits their own profile; any change sends it back to review (A247). */
    @Transactional
    public Profile upsertOwn(CurrentUser user, ProfileInput in) {
        if (!Set.of("doctor", "psychologist").contains(user.role())) throw new NotFoundException();
        UUID id = jdbc.sql("select id from specialist_profile where user_id = ?").param(user.id()).query(UUID.class).optional()
            .orElse(UUID.randomUUID());
        String from = jdbc.sql("select credential_status from specialist_profile where id = ?").param(id).query(String.class).optional().orElse(null);
        if ("suspended".equals(from)) throw new ForbiddenException("A suspended profile cannot be changed; contact the administrator");
        jdbc.sql("""
                insert into specialist_profile (id, user_id, kind, display_name, specialty, city, clinic_id, languages, online, in_person,
                  experience_years, price_minor, first_session, first_session_price_minor, session_minutes, license_ref, bio)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                on conflict (user_id) do update set kind = excluded.kind, display_name = excluded.display_name, specialty = excluded.specialty,
                  city = excluded.city, clinic_id = excluded.clinic_id, languages = excluded.languages, online = excluded.online,
                  in_person = excluded.in_person, experience_years = excluded.experience_years, price_minor = excluded.price_minor,
                  first_session = excluded.first_session, first_session_price_minor = excluded.first_session_price_minor,
                  session_minutes = excluded.session_minutes, license_ref = excluded.license_ref, bio = excluded.bio,
                  credential_status = 'under-review', verified_by = null, verified_at = null, updated_at = now()""")
            .params(id, user.id(), in.kind(), in.displayName().strip(), in.specialty().strip(), in.city().strip(), in.clinicId(),
                in.languages() == null ? new String[0] : in.languages().stream().map(String::strip).distinct().toArray(String[]::new),
                in.online(), in.inPerson(), in.experienceYears(), in.priceMinor(), in.firstSession(), in.firstSessionPriceMinor(),
                in.sessionMinutes(), in.licenseRef().strip(), in.bio())
            .update();
        if (!"under-review".equals(from)) {
            jdbc.sql("insert into credential_event (profile_id, from_status, to_status, by_user, reason) values (?,?,'under-review',?,?)")
                .params(id, from, user.id(), from == null ? "submitted" : "profile changed").update();
        }
        audit.record(user, "upsert", "specialist_profile", id, null, true, "SELF");
        return profile(id);
    }

    @Transactional
    public List<OffsetDateTime> addSlots(CurrentUser user, List<OffsetDateTime> starts, String mode) {
        record Own(UUID id, int minutes, boolean online, boolean inPerson) {}
        Own p = jdbc.sql("select id, session_minutes, online, in_person from specialist_profile where user_id = ?").param(user.id())
            .query((rs, i) -> new Own(rs.getObject(1, UUID.class), rs.getInt(2), rs.getBoolean(3), rs.getBoolean(4))).optional()
            .orElseThrow(NotFoundException::new);
        if ("online".equals(mode) ? !p.online() : !p.inPerson()) throw new IllegalArgumentException("Profile does not offer " + mode);
        OffsetDateTime now = OffsetDateTime.now();
        for (OffsetDateTime s : starts) {
            if (s.isBefore(now)) throw new IllegalArgumentException("Slots must be in the future");
            jdbc.sql("insert into availability_slot (id, profile_id, starts_at, ends_at, mode) values (?,?,?,?,?) on conflict do nothing")
                .params(UUID.randomUUID(), p.id(), s, s.plusMinutes(p.minutes()), mode).update();
        }
        return starts;
    }

    // ---- admin: verification (B253, B254) --------------------------------------------------

    @Transactional
    public Profile setStatus(CurrentUser admin, UUID profileId, String status, String reason) {
        if (!admin.is("admin")) throw new NotFoundException();
        String from = jdbc.sql("select credential_status from specialist_profile where id = ?").param(profileId).query(String.class)
            .optional().orElseThrow(NotFoundException::new);
        if (from.equals(status)) throw new ConflictException("Already " + status);
        jdbc.sql("""
                update specialist_profile set credential_status = ?,
                  verified_by = case when ? = 'verified' then ? else null end,
                  verified_at = case when ? = 'verified' then now() else null end where id = ?""")
            .params(status, status, admin.id(), status, profileId).update();
        jdbc.sql("insert into credential_event (profile_id, from_status, to_status, by_user, reason) values (?,?,?,?,?)")
            .params(profileId, from, status, admin.id(), reason.strip()).update();
        audit.record(admin, "credential-" + status, "specialist_profile", profileId, null, true, "ADMIN");
        return profile(profileId);
    }

    @Transactional(readOnly = true)
    public List<Profile> reviewQueue(CurrentUser admin) {
        if (!admin.is("admin")) throw new NotFoundException();
        return jdbc.sql("select id from specialist_profile where credential_status = 'under-review' order by updated_at").query(UUID.class)
            .list().stream().map(this::profile).toList();
    }

    // ---- patient side -------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<Profile> search(Filter f) {
        return jdbc.sql("""
                select p.id from specialist_profile p
                where p.credential_status = 'verified'
                  and (cast(? as text) is null or p.specialty ilike '%' || ? || '%')
                  and (cast(? as text) is null or p.city ilike ?)
                  and (cast(? as text) is null or ? = any(p.languages))
                  and (cast(? as boolean) is null or (? and p.online) or (not ? and p.in_person))
                  and (cast(? as int) is null or (p.price_minor is not null and p.price_minor <= ?))
                  and (cast(? as int) is null or coalesce(p.experience_years, 0) >= ?)
                  and (cast(? as uuid) is null or p.clinic_id = ?)
                  and (cast(? as timestamptz) is null or exists (select 1 from availability_slot s where s.profile_id = p.id
                        and s.starts_at >= ? and s.starts_at > now()
                        and not exists (select 1 from booking b where b.slot_id = s.id and\s""" + TAKES_SLOT + ")))")
            .params(f.specialty(), f.specialty(), f.city(), f.city(), f.language(), f.language(), f.online(), f.online(), f.online(),
                f.maxPriceMinor(), f.maxPriceMinor(), f.minExperience(), f.minExperience(), f.clinicId(), f.clinicId(),
                f.availableFrom(), f.availableFrom())
            .query(UUID.class).list().stream().map(this::profile)
            .sorted(java.util.Comparator.comparing(Profile::nextSlot, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder()))
                .thenComparing(Profile::reviews, java.util.Comparator.reverseOrder()).thenComparing(Profile::displayName))
            .toList();
    }

    /** Only patients/caregivers book; only verified profiles; one live booking per slot. */
    @Transactional
    public Booking book(CurrentUser user, UUID slotId) {
        if (!Set.of("patient", "caregiver").contains(user.role())) throw new NotFoundException();
        record Slot(UUID profileId, OffsetDateTime starts, String status, Integer price, String first, Integer firstPrice, UUID owner) {}
        Slot s = jdbc.sql("""
                select s.profile_id, s.starts_at, p.credential_status, p.price_minor, p.first_session, p.first_session_price_minor, p.user_id
                from availability_slot s join specialist_profile p on p.id = s.profile_id where s.id = ? for update of s""")
            .param(slotId).query((rs, i) -> new Slot(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class), rs.getString(3),
                (Integer) rs.getObject(4), rs.getString(5), (Integer) rs.getObject(6), rs.getObject(7, UUID.class)))
            .optional().orElseThrow(NotFoundException::new);
        if (!"verified".equals(s.status())) {
            audit.record(user, "book", "availability_slot", slotId, null, false, "not-verified");
            throw new NotFoundException();
        }
        if (s.starts().isBefore(OffsetDateTime.now())) throw new IllegalArgumentException("Slot is in the past");
        boolean firstVisit = jdbc.sql("""
                select count(*) from booking b join availability_slot a on a.id = b.slot_id
                where a.profile_id = ? and b.patient_user = ? and b.status in ('confirmed','completed')""")
            .params(s.profileId(), user.id()).query(Integer.class).single() == 0;
        Integer amount = firstVisit && "free".equals(s.first()) ? Integer.valueOf(0)
            : firstVisit && "discounted".equals(s.first()) ? s.firstPrice() : s.price();
        if (amount == null) throw new ConflictException("The specialist has not set a price yet");
        expireHolds(slotId);
        UUID id = UUID.randomUUID();
        try {
            // A192: a paid slot is only HELD until the sandbox payment; the hold lapses after holdMinutes (A193)
            jdbc.sql("insert into booking (id, slot_id, patient_user, status, amount_minor, hold_expires_at) values (?,?,?,?,?,?)")
                .params(id, slotId, user.id(), amount == 0 ? "confirmed" : "pending-payment", amount,
                    amount == 0 ? null : OffsetDateTime.now().plusMinutes(holdMinutes)).update();
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new ConflictException("This slot is already taken");
        }
        audit.record(user, "book", "booking", id, null, true, "SELF");
        if (amount == 0) confirmed(id, user.id(), s.owner(), s.starts());
        return booking(id);
    }

    /** A252: sandbox payment hold, then confirmation. No card data is accepted or stored. */
    @Transactional(noRollbackFor = ConflictException.class)   // an expired hold stays expired
    public Booking pay(CurrentUser user, UUID bookingId) {
        Booking b = own(user, bookingId);
        if (!"pending-payment".equals(b.status())) throw new ConflictException("Nothing to pay");
        if (expireHolds(b.slotId()) > 0) throw new ConflictException("The hold has expired; the slot was released");
        jdbc.sql("update booking set payment_status = 'held', status = 'confirmed' where id = ?").param(bookingId).update();
        UUID owner = jdbc.sql("select p.user_id from specialist_profile p where p.id = ?").param(b.profileId()).query(UUID.class).single();
        confirmed(bookingId, user.id(), owner, b.startsAt());
        audit.record(user, "pay-sandbox", "booking", bookingId, null, true, "SELF");
        return booking(bookingId);
    }

    @Transactional
    public Booking cancel(CurrentUser user, UUID bookingId) {
        Booking b = own(user, bookingId);
        if (!Set.of("pending-payment", "confirmed").contains(b.status())) throw new ConflictException("Booking is " + b.status());
        jdbc.sql("update booking set status = 'cancelled', payment_status = case when payment_status = 'held' then 'released' else payment_status end where id = ?")
            .param(bookingId).update();
        return booking(bookingId);
    }

    /** P025: only a patient whose confirmed booking has ended may review, once. */
    @Transactional
    public void review(CurrentUser user, UUID bookingId, int stars, String text, OffsetDateTime now) {
        Booking b = own(user, bookingId);
        OffsetDateTime ends = jdbc.sql("select s.ends_at from availability_slot s where s.id = ?").param(b.slotId()).query(OffsetDateTime.class).single();
        if (!Set.of("confirmed", "completed").contains(b.status()) || ends.isAfter(now)) throw new ForbiddenException("Reviews are possible only after an attended appointment");
        try {
            jdbc.sql("insert into specialist_review (id, booking_id, profile_id, stars, text) values (?,?,?,?,?)")
                .params(UUID.randomUUID(), bookingId, b.profileId(), stars, text == null ? null : text.strip()).update();
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new ConflictException("Already reviewed");
        }
    }

    // ---- #13 specialist calendar (A187–A197) --------------------------------------------------

    /** A190/A191: a phone or walk-in booking blocks the slot immediately. The label carries no identifier. */
    @Transactional
    public Booking offlineBooking(CurrentUser user, UUID slotId, String channel, String label) {
        if (!Set.of("phone", "walk-in").contains(channel)) throw new IllegalArgumentException("channel must be phone or walk-in");
        ownSlot(user, slotId);
        expireHolds(slotId);
        UUID id = UUID.randomUUID();
        try {
            jdbc.sql("insert into booking (id, slot_id, patient_user, status, channel, offline_label) values (?,?,null,'confirmed',?,?)")
                .params(id, slotId, channel, label == null || label.isBlank() ? (channel.equals("phone") ? "Telefon bronu" : "Gəlişlə bron") : label.strip())
                .update();
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new ConflictException("This slot is already taken");
        }
        audit.record(user, "offline-book", "booking", id, null, true, "SELF|" + channel);
        return booking(id);
    }

    /** A196: completed or no-show, recorded by the specialist once the appointment has started. */
    @Transactional
    public Outcome outcome(CurrentUser user, UUID bookingId, String status) {
        if (!Set.of("completed", "no-show").contains(status)) throw new IllegalArgumentException("status must be completed or no-show");
        Booking b = booking(bookingId);
        ownSlot(user, b.slotId());
        if (!"confirmed".equals(b.status())) throw new ConflictException("Booking is " + b.status());
        if (b.startsAt().isAfter(OffsetDateTime.now())) throw new ConflictException("The appointment has not started yet");
        jdbc.sql("update booking set status = ? where id = ?").params(status, bookingId).update();
        audit.record(user, "outcome-" + status, "booking", bookingId, null, true, "SELF");
        return new Outcome(booking(bookingId), "completed".equals(status) ? profile(b.profileId()).nextSlot() : null);
    }

    /** A195/A196: the specialist cancels; the payment hold is released, the slot reopens and the patient is told. */
    @Transactional
    public Booking cancelBySpecialist(CurrentUser user, UUID bookingId) {
        Booking b = booking(bookingId);
        ownSlot(user, b.slotId());
        if (!Set.of("pending-payment", "confirmed").contains(b.status())) throw new ConflictException("Booking is " + b.status());
        jdbc.sql("""
                update booking set status = 'cancelled-by-specialist',
                  payment_status = case when payment_status = 'held' then 'released' else payment_status end where id = ?""")
            .param(bookingId).update();
        UUID patient = jdbc.sql("select patient_user from booking where id = ?").param(bookingId).query(UUID.class).optional().orElse(null);
        if (patient != null && flags.isEnabled("notifications")) {
            notifications.notify(patient, null, "appointment-cancelled", "info", "Mütəxəssis görüşü ləğv etdi; yeni vaxt seçə bilərsiniz", "booking", bookingId);
        }
        audit.record(user, "cancel-by-specialist", "booking", bookingId, null, true, "SELF");
        return booking(bookingId);
    }

    /** A188: the specialist's own unified calendar: free, held, booked (any channel), completed, no-show. */
    @Transactional
    public List<CalendarEntry> calendar(CurrentUser user, OffsetDateTime from, OffsetDateTime to) {
        UUID profileId = jdbc.sql("select id from specialist_profile where user_id = ?").param(user.id()).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
        jdbc.sql("""
                update booking b set status = 'expired' from availability_slot s
                where s.id = b.slot_id and s.profile_id = ? and\s""" + LAPSED_HOLD)
            .param(profileId).update();
        return jdbc.sql("""
                select s.id, s.starts_at, s.ends_at, s.mode, b.id as bid, b.status, b.channel, b.offline_label
                from availability_slot s
                left join booking b on b.slot_id = s.id and\s""" + TAKES_SLOT + """

                where s.profile_id = ? and s.starts_at >= ? and s.starts_at < ? order by s.starts_at""")
            .params(profileId, from, to)
            .query((rs, i) -> {
                String st = rs.getString("status");
                String state = st == null ? "free" : "pending-payment".equals(st) ? "held" : st;
                // the specialist sees the channel, never the patient's identity in the calendar view
                return new CalendarEntry(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class), rs.getObject(3, OffsetDateTime.class),
                    rs.getString(4), state, rs.getObject("bid", UUID.class), rs.getString("channel"), rs.getString("offline_label"));
            }).list();
    }

    // ---- helpers -------------------------------------------------------------------------------

    /** A193: lapsed holds release the slot. Returns how many holds expired. */
    private int expireHolds(UUID slotId) {
        return jdbc.sql("update booking b set status = 'expired' where b.slot_id = ? and " + LAPSED_HOLD)
            .param(slotId).update();
    }

    private void ownSlot(CurrentUser user, UUID slotId) {
        boolean own = jdbc.sql("""
                select count(*) from availability_slot s join specialist_profile p on p.id = s.profile_id
                where s.id = ? and p.user_id = ?""").params(slotId, user.id()).query(Integer.class).single() > 0;
        if (!own) {
            audit.record(user, "calendar", "availability_slot", slotId, null, false, "NOT-OWNER");
            throw new NotFoundException();
        }
    }

    private void confirmed(UUID bookingId, UUID patient, UUID specialist, OffsetDateTime at) {
        if (!flags.isEnabled("notifications")) return;   // A139: both parties
        String when = at.atZoneSameInstant(java.time.ZoneId.of("Asia/Baku")).toLocalDateTime().toString().replace('T', ' ');
        notifications.notify(patient, null, "appointment", "info", "Görüş təsdiqləndi: " + when, "booking", bookingId);
        notifications.notify(specialist, null, "appointment", "info", "Yeni görüş: " + when, "booking", bookingId);
    }

    private Booking own(CurrentUser user, UUID bookingId) {
        Booking b = booking(bookingId);
        UUID owner = jdbc.sql("select patient_user from booking where id = ?").param(bookingId).query(UUID.class).optional().orElse(null);
        if (!user.id().equals(owner)) throw new NotFoundException();
        return b;
    }

    private Booking booking(UUID id) {
        return jdbc.sql("""
                select b.id, b.slot_id, s.profile_id, s.starts_at, b.status, b.amount_minor, b.payment_status, b.provider
                from booking b join availability_slot s on s.id = b.slot_id where b.id = ?""")
            .param(id).query((rs, i) -> new Booking(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                rs.getObject(4, OffsetDateTime.class), rs.getString(5), rs.getInt(6), rs.getString(7), rs.getString(8)))
            .optional().orElseThrow(NotFoundException::new);
    }

    private Profile profile(UUID id) {
        return jdbc.sql("""
                select p.*, o.name as clinic,
                  (select avg(stars) from specialist_review r where r.profile_id = p.id) as rating,
                  (select count(*) from specialist_review r where r.profile_id = p.id) as reviews,
                  (select min(s.starts_at) from availability_slot s where s.profile_id = p.id and s.starts_at > now()
                     and not exists (select 1 from booking b where b.slot_id = s.id and\s""" + TAKES_SLOT + """
                     )) as next_slot
                from specialist_profile p left join organization o on o.id = p.clinic_id where p.id = ?""")
            .param(id).query(this::row).single();
    }

    private Profile row(ResultSet rs, int i) throws SQLException {
        BigDecimal r = rs.getBigDecimal("rating");
        return new Profile(rs.getObject("id", UUID.class), rs.getString("kind"), rs.getString("display_name"), rs.getString("specialty"),
            rs.getString("city"), rs.getString("clinic"), List.of((String[]) rs.getArray("languages").getArray()), rs.getBoolean("online"),
            rs.getBoolean("in_person"), (Integer) rs.getObject("experience_years"), (Integer) rs.getObject("price_minor"),
            rs.getString("first_session"), (Integer) rs.getObject("first_session_price_minor"), rs.getInt("session_minutes"),
            rs.getString("credential_status"), r == null ? null : r.setScale(1, RoundingMode.HALF_UP), rs.getInt("reviews"),
            rs.getObject("next_slot", OffsetDateTime.class), rs.getString("bio"));
    }
}

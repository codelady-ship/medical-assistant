package az.medassist.core.research;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * #21 research workspace. Only aggregate counts leave this service, and only for an ethics-approved
 * study the caller is a member of, over patients who opted in and have not withdrawn.
 * Cells smaller than k are suppressed; when exactly one cell is suppressed the next smallest is
 * suppressed too (so it cannot be recovered by subtraction) and the total is withheld.
 * All dimensions count the same people, so the total of one would reveal the hidden cells of another: while a
 * study has a cell below k, only the first dimension with such a cell is released and the others stay empty.
 * k is configuration (medassist.research.k-min); with no value set, nothing is released.
 */
@Service
public class ResearchService {

    public record Study(UUID id, String title, String ethicsRef, String status) {}
    public record Cell(String group, Integer count, boolean suppressed) {}
    public record Aggregate(UUID studyId, String dimension, int k, List<Cell> cells, Integer total) {}

    /** Grouping expressions over patient p — never an identifier. */
    static final Map<String, String> DIMENSIONS = new LinkedHashMap<>();   // the order decides which one is released
    static {
        DIMENSIONS.put("sex", "coalesce(p.sex, '?')");
        DIMENSIONS.put("age-band", "case when p.birth_year is null then '?' else ((extract(year from now())::int - p.birth_year) / 10 * 10)::text || '+' end");
        DIMENSIONS.put("dialysis", "case when exists (select 1 from dialysis_session d where d.patient_id = p.id) then 'yes' else 'no' end");
    }

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final int kMin;

    public ResearchService(JdbcClient jdbc, AuditLog audit, @Value("${medassist.research.k-min:0}") int kMin) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.kMin = kMin;
    }

    @Transactional
    public Study create(CurrentUser user, String title, String ethicsRef) {
        if (!user.is("researcher")) throw new NotFoundException();
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into research_study (id, title, ethics_ref, created_by) values (?,?,?,?)")
            .params(id, title.strip(), ethicsRef.strip(), user.id()).update();
        jdbc.sql("insert into research_member (study_id, user_id) values (?,?)").params(id, user.id()).update();
        audit.record(user, "create", "research_study", id, null, true, "RESEARCH");
        return study(id);
    }

    /** The admin records the ethics committee approval; the requester cannot approve their own study. */
    @Transactional
    public Study approve(CurrentUser admin, UUID id) {
        if (!admin.is("admin")) throw new NotFoundException();
        Study s = study(id);
        if (!"draft".equals(s.status())) throw new ConflictException("Study is " + s.status());
        jdbc.sql("update research_study set status = 'approved', approved_by = ?, approved_at = now() where id = ?").params(admin.id(), id).update();
        audit.record(admin, "ethics-approve", "research_study", id, null, true, "ADMIN");
        return study(id);
    }

    /** The patient opts in (or out) for themselves only. */
    @Transactional
    public void participate(CurrentUser user, UUID studyId, boolean join) {
        UUID patientId = jdbc.sql("select id from patient where user_id = ?").param(user.id()).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
        if (!"approved".equals(study(studyId).status())) throw new NotFoundException();
        if (join) {
            jdbc.sql("""
                    insert into research_participation (study_id, patient_id) values (?,?)
                    on conflict (study_id, patient_id) do update set consented_at = now(), withdrawn_at = null""")
                .params(studyId, patientId).update();
        } else {
            jdbc.sql("update research_participation set withdrawn_at = now() where study_id = ? and patient_id = ? and withdrawn_at is null")
                .params(studyId, patientId).update();
        }
        audit.record(user, join ? "research-opt-in" : "research-withdraw", "research_study", studyId, patientId, true, "CONSENT");
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ)   // every dimension is counted over the same people
    public Aggregate aggregate(CurrentUser user, UUID studyId, String dimension) {
        if (!DIMENSIONS.containsKey(dimension)) throw new IllegalArgumentException("Unknown dimension");
        boolean member = jdbc.sql("""
                select count(*) from research_study s join research_member m on m.study_id = s.id
                where s.id = ? and s.status = 'approved' and m.user_id = ?""").params(studyId, user.id()).query(Integer.class).single() > 0;
        if (!user.is("researcher") || !member) {
            audit.record(user, "aggregate", "research_study", studyId, null, false, "RESEARCH");
            throw new NotFoundException();
        }
        if (kMin < 2) throw new ConflictException("Small-cell threshold (k) is not configured; no data is released");
        audit.record(user, "aggregate", "research_study", studyId, null, true, "RESEARCH|" + dimension);
        for (String d : DIMENSIONS.keySet()) {
            boolean small = counts(studyId, d).stream().anyMatch(c -> c.count() < kMin);
            if (small && !d.equals(dimension)) return new Aggregate(studyId, dimension, kMin, List.of(), null);
            if (small) break;
        }
        return suppress(studyId, dimension, kMin, counts(studyId, dimension));
    }

    private List<Cell> counts(UUID studyId, String dimension) {
        return jdbc.sql("""
                select %s as g, count(*) as n from research_participation r join patient p on p.id = r.patient_id
                where r.study_id = ? and r.withdrawn_at is null group by 1 order by 1""".formatted(DIMENSIONS.get(dimension)))
            .param(studyId).query((rs, i) -> new Cell(rs.getString("g"), rs.getInt("n"), false)).list();
    }

    public static Aggregate suppress(UUID studyId, String dimension, int k, List<Cell> raw) {
        List<Cell> cells = new ArrayList<>(raw.stream().map(c -> c.count() < k ? new Cell(c.group(), null, true) : c).toList());
        long hidden = cells.stream().filter(Cell::suppressed).count();
        if (hidden == 1) {   // complementary suppression: hide the smallest visible cell as well
            cells.stream().filter(c -> !c.suppressed()).min(Comparator.comparingInt(Cell::count))
                .ifPresent(c -> cells.set(cells.indexOf(c), new Cell(c.group(), null, true)));
        }
        Integer total = hidden == 0 ? raw.stream().mapToInt(Cell::count).sum() : null;
        if (total != null && total < k) total = null;
        return new Aggregate(studyId, dimension, k, cells, total);
    }

    private Study study(UUID id) {
        return jdbc.sql("select id, title, ethics_ref, status from research_study where id = ?").param(id)
            .query((rs, i) -> new Study(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4)))
            .optional().orElseThrow(NotFoundException::new);
    }
}

package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * #68 — upgrade path of the live (Render) database. That database already has the seeds V1000/V1001, so the new
 * schema migration V15 sorts BELOW an applied version. CI only migrates fresh databases; this test migrates a
 * live-like database first and then applies the real configuration (out-of-order), and documents the rollback hazard.
 */
class FlywayUpgradePathTest {

    static final Set<String> NEW_IN_68 = Set.of("V15__centre_staff_entry.sql", "V1002__synthetic_centre_staff_seed.sql");

    @TempDir Path tmp;

    /** Copies db/migration and db/seed without the #68 files: the state the live database was migrated from. */
    String[] oldLocations() throws IOException {
        Path mig = Files.createDirectories(tmp.resolve("migration")), seed = Files.createDirectories(tmp.resolve("seed"));
        copyExceptNew(Path.of("src/main/resources/db/migration"), mig);
        copyExceptNew(Path.of("src/main/resources/db/seed"), seed);
        return new String[] {"filesystem:" + mig.toAbsolutePath(), "filesystem:" + seed.toAbsolutePath()};
    }

    static void copyExceptNew(Path from, Path to) throws IOException {
        try (Stream<Path> files = Files.list(from)) {
            for (Path f : files.toList()) {
                if (!NEW_IN_68.contains(f.getFileName().toString())) Files.copy(f, to.resolve(f.getFileName()));
            }
        }
    }

    static Flyway flyway(DataSource ds, boolean outOfOrder, String... locations) {
        return Flyway.configure().dataSource(ds).locations(locations).outOfOrder(outOfOrder).load();
    }

    static final String[] REAL = {"classpath:db/migration", "classpath:db/seed"};

    @Test
    void liveDatabaseUpgradesOutOfOrderAndRevertingTheFilesWouldFailValidation() throws Exception {
        try (EmbeddedPostgres pg = EmbeddedPostgres.builder().start()) {
            DataSource ds = pg.getPostgresDatabase();
            JdbcClient jdbc = JdbcClient.create(ds);
            String[] old = oldLocations();

            // 1. The live database: everything up to the seed V1001, without V15/V1002.
            flyway(ds, false, old).migrate();
            assertThat(flyway(ds, false, old).info().current().getVersion().getVersion()).isEqualTo("1001");

            // 2. Without out-of-order the new release would not start: V15 is below the applied V1001.
            assertThatThrownBy(() -> flyway(ds, false, REAL).migrate()).isInstanceOf(FlywayException.class);

            // 3. The real configuration (application.yml: out-of-order: true) applies V15 and then V1002.
            flyway(ds, true, REAL).migrate();
            List<String> applied = jdbc.sql("select version from flyway_schema_history where success and version in ('15','1002') order by installed_rank")
                .query(String.class).list();
            assertThat(applied).containsExactly("15", "1002");
            assertThat(jdbc.sql("select count(*) from flyway_schema_history where not success").query(Integer.class).single()).isZero();
            assertThat(jdbc.sql("select count(*) from information_schema.columns where table_name = 'audit_event' and column_name = 'entry_source'")
                .query(Integer.class).single()).isEqualTo(1);
            assertThat(jdbc.sql("select role from app_user where id = '00000000-0000-4000-8000-00000000c001'").query(String.class).single())
                .isEqualTo("centre_staff");
            flyway(ds, true, REAL).validate();   // the next start-up is clean

            // 4. Rollback hazard: reverting the migration files / flag (old build) fails validation on the upgraded DB...
            assertThatThrownBy(() -> flyway(ds, false, old).validate()).isInstanceOf(FlywayException.class)
                .hasMessageContaining("15");
        // ...unless applied-but-unknown migrations are explicitly ignored (documented escape hatch). V15 is "missing"
            // (below the newest local file) and V1002 is "future" (above it); setting the patterns replaces the default "*:future".
            assertThatThrownBy(() -> Flyway.configure().dataSource(ds).locations(old).ignoreMigrationPatterns("*:missing").load().validate())
                .isInstanceOf(FlywayException.class).hasMessageContaining("1002");
            Flyway.configure().dataSource(ds).locations(old).ignoreMigrationPatterns("*:missing", "*:future").load().validate();
        }
    }
}

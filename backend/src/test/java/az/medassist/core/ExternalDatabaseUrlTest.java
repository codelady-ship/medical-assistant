package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;

import com.zaxxer.hikari.HikariDataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.Properties;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.postgresql.Driver;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Moving the live database (Render's free one expires after 30 days) means setting one variable, DB_URL, to the provider's
 * JDBC string. The user and password inside it must win over a leftover DB_USER / DB_PASSWORD, and every migration and seed
 * must run on an empty database as an ordinary owner: hosted providers give no superuser.
 */
class ExternalDatabaseUrlTest {

    @Test
    void oneJdbcUrlIsEnoughAndAnEmptyDatabaseIsBuiltWithoutSuperuser() throws Exception {
        try (EmbeddedPostgres pg = EmbeddedPostgres.start()) {
            JdbcClient admin = JdbcClient.create(pg.getPostgresDatabase());
            admin.sql("create role hosted_owner login password 'synthetic-pw' nosuperuser nocreatedb nocreaterole").update();
            admin.sql("create database hosted owner hosted_owner").update();

            String url = "jdbc:postgresql://localhost:" + pg.getPort() + "/hosted?user=hosted_owner&password=synthetic-pw&sslmode=prefer&channelBinding=prefer";
            Properties leftover = new Properties();
            leftover.setProperty("user", "medassist");
            leftover.setProperty("password", "old");
            assertThat(Driver.parseURL(url, leftover).getProperty("password")).isEqualTo("synthetic-pw");

            try (HikariDataSource ds = new HikariDataSource()) {
                ds.setJdbcUrl(url);
                ds.setUsername("medassist");
                ds.setPassword("old");
                Flyway.configure().dataSource(ds).locations("classpath:db/migration", "classpath:db/seed").outOfOrder(true).load().migrate();
                JdbcClient db = JdbcClient.create(ds);
                assertThat(db.sql("select current_user").query(String.class).single()).isEqualTo("hosted_owner");
                assertThat(db.sql("select count(*) from flyway_schema_history where not success").query(Integer.class).single()).isZero();
                assertThat(db.sql("select max(version::int) from flyway_schema_history").query(Integer.class).single()).isGreaterThanOrEqualTo(1002);
            }
        }
    }
}

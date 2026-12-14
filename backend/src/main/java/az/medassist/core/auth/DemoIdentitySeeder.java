package az.medassist.core.auth;

import java.util.Map;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Gives the SYNTHETIC seed accounts (db/seed) sandbox numbers +994000000xxx so the demo can log in.
 * Accounts that do not exist (seed disabled) are skipped. The app refuses to start outside synthetic mode (ADR-0003).
 */
@Component
public class DemoIdentitySeeder implements ApplicationRunner {

    static final Map<String, String> DEMO = Map.of(
        "00000000-0000-4000-8000-00000000a001", "+994000000001",
        "00000000-0000-4000-8000-00000000a002", "+994000000002",
        "00000000-0000-4000-8000-00000000a003", "+994000000003",
        "00000000-0000-4000-8000-00000000d001", "+994000000101",
        "00000000-0000-4000-8000-00000000d002", "+994000000102",
        "00000000-0000-4000-8000-00000000f001", "+994000000201",
        "00000000-0000-4000-8000-00000000c001", "+994000000301",   // #68 dialysis-centre staff
        "00000000-0000-4000-8000-00000000e001", "+994000000901");

    private final AuthService auth;

    public DemoIdentitySeeder(AuthService auth) { this.auth = auth; }

    @Override
    public void run(ApplicationArguments args) {
        DEMO.forEach((id, phone) -> auth.seedDemo(UUID.fromString(id), phone));
    }
}

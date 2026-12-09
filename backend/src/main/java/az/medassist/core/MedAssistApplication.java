package az.medassist.core;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Modular monolith entry point (ADR-0001). Modules live in sub-packages of
 * {@code az.medassist.core} and talk to each other through Java interfaces, not HTTP.
 */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class) // no default user/password
@ConfigurationPropertiesScan
public class MedAssistApplication {
    public static void main(String[] args) {
        SpringApplication.run(MedAssistApplication.class, args);
    }
}

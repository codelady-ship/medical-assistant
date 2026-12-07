package az.medassist.core.access;

import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;

/**
 * The authenticated caller. Until issue #2 adds verified login, the principal name is the
 * app_user id and the single authority is ROLE_&lt;role&gt;; the JWT from #2 will carry the same claims.
 */
public record CurrentUser(UUID id, String role) {

    public static CurrentUser from(Authentication auth) {
        String role = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority)
            .filter(a -> a.startsWith("ROLE_")).map(a -> a.substring(5).toLowerCase())
            .findFirst().orElse("none");
        return new CurrentUser(UUID.fromString(auth.getName()), role);
    }

    public boolean is(String r) { return role.equals(r); }
}

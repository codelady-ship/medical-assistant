package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/** Keeps docs/api/openapi.yaml parseable and consistent with ADR-0002 / ADR-0005. */
class OpenApiContractTest {

    @SuppressWarnings("unchecked")
    private static Map<String, Object> spec() throws Exception {
        try (Reader r = Files.newBufferedReader(Path.of("..", "docs", "api", "openapi.yaml"))) {
            return new Yaml().load(r);
        }
    }

    @Test
    void specIsValidOpenApi31WithResolvableRefs() {
        var options = new io.swagger.v3.parser.core.models.ParseOptions();
        options.setResolve(true);
        options.setValidateInternalRefs(true);
        var result = new io.swagger.v3.parser.OpenAPIV3Parser()
            .readLocation(Path.of("..", "docs", "api", "openapi.yaml").toUri().toString(), null, options);
        assertThat(result.getMessages()).as("OpenAPI validation messages").isEmpty();
        assertThat(result.getOpenAPI()).isNotNull();
        assertThat(result.getOpenAPI().getOpenapi()).startsWith("3.1");
    }

    @Test
    @SuppressWarnings("unchecked")
    void everyPathIsVersionedAndHasNoFinInPathOrQuery() throws Exception {
        Map<String, Object> paths = (Map<String, Object>) spec().get("paths");
        assertThat(paths).isNotEmpty();
        List<String> violations = new ArrayList<>();
        paths.forEach((path, ops) -> {
            if (!path.startsWith("/api/v1/")) violations.add(path + " not under /api/v1");
            if (path.toLowerCase().contains("fin")) violations.add(path + " has FIN in path");
            ((Map<String, Object>) ops).forEach((method, op) -> {
                var params = (List<Map<String, Object>>) ((Map<String, Object>) op).getOrDefault("parameters", List.of());
                for (var p : params) {
                    if (String.valueOf(p.get("name")).toLowerCase().contains("fin")) violations.add(method + " " + path + " has FIN parameter");
                }
                var status = ((Map<String, Object>) op).get("x-status");
                if (!"implemented".equals(status) && !"planned".equals(status)) violations.add(method + " " + path + " lacks x-status");
            });
        });
        assertThat(violations).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void onlyMetaEndpointsArePublic() throws Exception {
        Map<String, Object> paths = (Map<String, Object>) spec().get("paths");
        List<String> publicOps = new ArrayList<>();
        paths.forEach((path, ops) -> ((Map<String, Object>) ops).forEach((method, op) -> {
            Object sec = ((Map<String, Object>) op).get("security");
            if (sec instanceof List<?> l && l.isEmpty()) publicOps.add(path);
        }));
        assertThat(publicOps).allMatch(p -> p.startsWith("/api/v1/meta/") || p.startsWith("/api/v1/auth/otp/"));
    }
}

package az.medassist.core.notify;

import java.util.function.BiConsumer;
import org.springframework.stereotype.Component;

/**
 * SMS/push SANDBOX (B166): nothing leaves the server. A real provider needs a separate review
 * (no live integrations, AGENTS.md). Tests can swap the behaviour to simulate failures.
 */
@Component
public class SandboxGateway {

    private volatile BiConsumer<String, String> behaviour = (channel, body) -> { };

    public void send(String channel, String body) { behaviour.accept(channel, body); }

    /** Test hook only. */
    public void setBehaviour(BiConsumer<String, String> b) { this.behaviour = b; }
}

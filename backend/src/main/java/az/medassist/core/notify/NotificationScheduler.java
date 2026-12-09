package az.medassist.core.notify;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Background jobs for #10. Off unless medassist.notifications.scheduler-enabled=true (tests call the services directly). */
@Component
@EnableScheduling
@ConditionalOnProperty(name = "medassist.notifications.scheduler-enabled", havingValue = "true")
public class NotificationScheduler {

    private final NotificationService notifications;
    private final MedicationService medications;
    private final int escalateAfterMinutes;

    public NotificationScheduler(NotificationService notifications, MedicationService medications,
                                 @Value("${medassist.notifications.escalate-after-minutes:15}") int escalateAfterMinutes) {
        this.notifications = notifications;
        this.medications = medications;
        this.escalateAfterMinutes = escalateAfterMinutes;
    }

    @Scheduled(fixedDelay = 60_000)
    void everyMinute() {
        OffsetDateTime now = OffsetDateTime.now();
        medications.remind(now, 15);
        notifications.escalate(now, escalateAfterMinutes);
        notifications.dispatch(now);
    }

    @Scheduled(cron = "0 0 9 * * *", zone = "Asia/Baku")
    void daily() {
        notifications.missedMeasurements(LocalDate.now(MedicationService.ZONE), 3);
    }
}

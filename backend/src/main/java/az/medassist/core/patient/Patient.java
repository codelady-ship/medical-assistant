package az.medassist.core.patient;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** Unified patient profile (A051, A052). FIN columns are written by the identity module (#2). */
@Entity
@Table(name = "patient")
public class Patient {
    @Id private UUID id;
    @Column(name = "user_id") private UUID userId;
    @Column(name = "display_name", nullable = false) private String displayName;
    @Column(name = "birth_year") private Integer birthYear;
    private String sex;
    @Column(name = "fin_masked") private String finMasked;
    @Column(name = "emergency_contact_name") private String emergencyContactName;
    @Column(name = "emergency_contact_consent") private boolean emergencyContactConsent;

    protected Patient() {}

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getDisplayName() { return displayName; }
    public Integer getBirthYear() { return birthYear; }
    public String getSex() { return sex; }
    public String getFinMasked() { return finMasked; }
    public String getEmergencyContactName() { return emergencyContactConsent ? emergencyContactName : null; }
}

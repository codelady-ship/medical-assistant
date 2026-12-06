package az.medassist.core.patient;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "observation")
public class Observation {
    @Id private UUID id;
    @Column(name = "patient_id", nullable = false) private UUID patientId;
    @Column(nullable = false) private String category;
    @Column(nullable = false) private String code;
    @Column(name = "value_num") private BigDecimal valueNum;
    @Column(name = "value_text") private String valueText;
    private String unit;
    @Column(name = "effective_at", nullable = false) private OffsetDateTime effectiveAt;
    @Column(nullable = false, columnDefinition = "data_source") private String source;
    @Column(nullable = false, columnDefinition = "verification_status") private String verification;
    @Column(name = "needs_review", nullable = false) private boolean needsReview;
    @Column(name = "review_reason") private String reviewReason;
    @Column(name = "entered_by", nullable = false) private UUID enteredBy;

    protected Observation() {}

    Observation(UUID patientId, String category, String code, BigDecimal valueNum, String valueText, String unit,
                OffsetDateTime effectiveAt, String source, String verification, UUID enteredBy) {
        this.id = UUID.randomUUID();
        this.patientId = patientId;
        this.category = category;
        this.code = code;
        this.valueNum = valueNum;
        this.valueText = valueText;
        this.unit = unit;
        this.effectiveAt = effectiveAt;
        this.source = source;
        this.verification = verification;
        this.enteredBy = enteredBy;
    }

    void flagForReview(String reason) { this.needsReview = true; this.reviewReason = reason; }

    public UUID getId() { return id; }
    public UUID getPatientId() { return patientId; }
    public String getCategory() { return category; }
    public String getCode() { return code; }
    public BigDecimal getValueNum() { return valueNum; }
    public String getValueText() { return valueText; }
    public String getUnit() { return unit; }
    public OffsetDateTime getEffectiveAt() { return effectiveAt; }
    public String getSource() { return source; }
    public String getVerification() { return verification; }
    public boolean isNeedsReview() { return needsReview; }
    public String getReviewReason() { return reviewReason; }
    public UUID getEnteredBy() { return enteredBy; }
}

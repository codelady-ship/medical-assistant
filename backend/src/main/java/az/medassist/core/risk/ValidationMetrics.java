package az.medassist.core.risk;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * #19 A291 validation metrics over a labelled cohort (predicted probability p, observed outcome y).
 * Pure statistics, no clinical content: the decision threshold is always supplied by the caller
 * (the clinical lead), never chosen here. A metric whose denominator is empty is null, not 0.
 */
public final class ValidationMetrics {

    public record Row(double p, int y, String group) {}

    public record Metrics(int n, int events, Double auroc, Double auprc, double brier, Double sensitivity, Double specificity,
                          Double ppv, Double npv, Double calibrationIntercept, Double calibrationSlope, double threshold, double netBenefit) {}

    private ValidationMetrics() {}

    public static Metrics compute(List<Row> rows, double threshold) {
        if (rows.isEmpty()) throw new IllegalArgumentException("Empty cohort");
        if (!(threshold > 0 && threshold < 1)) throw new IllegalArgumentException("Threshold must be in (0,1)");
        for (Row r : rows) {
            if (!(r.p() >= 0 && r.p() <= 1) || (r.y() != 0 && r.y() != 1)) throw new IllegalArgumentException("p must be in [0,1] and y in {0,1}");
        }
        int n = rows.size(), events = (int) rows.stream().filter(r -> r.y() == 1).count();
        double brier = rows.stream().mapToDouble(r -> (r.p() - r.y()) * (r.p() - r.y())).sum() / n;
        int tp = 0, fp = 0, tn = 0, fn = 0;
        for (Row r : rows) {
            boolean pos = r.p() >= threshold;
            if (pos && r.y() == 1) tp++; else if (pos) fp++; else if (r.y() == 1) fn++; else tn++;
        }
        double nb = (double) tp / n - (double) fp / n * threshold / (1 - threshold);
        boolean both = events > 0 && events < n;
        double[] cal = both ? calibration(rows) : null;
        return new Metrics(n, events, both ? auroc(rows) : null, both ? auprc(rows) : null, brier,
            ratio(tp, tp + fn), ratio(tn, tn + fp), ratio(tp, tp + fp), ratio(tn, tn + fn),
            cal == null ? null : cal[0], cal == null ? null : cal[1], threshold, nb);
    }

    /** A293: the same metrics per subgroup label. */
    public static Map<String, Metrics> bySubgroup(List<Row> rows, double threshold) {
        Map<String, List<Row>> groups = new LinkedHashMap<>();
        for (Row r : rows) if (r.group() != null && !r.group().isBlank()) groups.computeIfAbsent(r.group(), g -> new ArrayList<>()).add(r);
        Map<String, Metrics> out = new LinkedHashMap<>();
        groups.forEach((g, rs) -> out.put(g, compute(rs, threshold)));
        return out;
    }

    private static Double ratio(int a, int b) { return b == 0 ? null : (double) a / b; }

    /** Mann–Whitney: probability a random event scores above a random non-event (ties count ½). */
    static double auroc(List<Row> rows) {
        List<Row> sorted = new ArrayList<>(rows);
        sorted.sort(Comparator.comparingDouble(Row::p));
        double rankSumPos = 0;
        int i = 0;
        while (i < sorted.size()) {
            int j = i;
            while (j < sorted.size() && sorted.get(j).p() == sorted.get(i).p()) j++;
            double avgRank = (i + 1 + j) / 2.0;
            for (int k = i; k < j; k++) if (sorted.get(k).y() == 1) rankSumPos += avgRank;
            i = j;
        }
        long pos = rows.stream().filter(r -> r.y() == 1).count(), neg = rows.size() - pos;
        return (rankSumPos - pos * (pos + 1) / 2.0) / (pos * (double) neg);
    }

    /** Average precision (step-wise area under the precision–recall curve), tied scores grouped. */
    static double auprc(List<Row> rows) {
        List<Row> sorted = new ArrayList<>(rows);
        sorted.sort(Comparator.comparingDouble(Row::p).reversed());
        long pos = rows.stream().filter(r -> r.y() == 1).count();
        double ap = 0;
        int tp = 0, seen = 0, i = 0;
        while (i < sorted.size()) {
            int j = i, newTp = 0;
            while (j < sorted.size() && sorted.get(j).p() == sorted.get(i).p()) { if (sorted.get(j).y() == 1) newTp++; j++; }
            tp += newTp;
            seen += j - i;
            ap += ((double) newTp / pos) * ((double) tp / seen);
            i = j;
        }
        return ap;
    }

    /**
     * Calibration slope: logistic regression of y on logit(p). Calibration intercept ("in the large"):
     * logistic regression of y with logit(p) as an offset. Newton–Raphson; p clipped away from 0 and 1.
     */
    static double[] calibration(List<Row> rows) {
        int n = rows.size();
        double[] x = new double[n];
        int[] y = new int[n];
        for (int i = 0; i < n; i++) {
            double p = Math.min(1 - 1e-6, Math.max(1e-6, rows.get(i).p()));
            x[i] = Math.log(p / (1 - p));
            y[i] = rows.get(i).y();
        }
        double a = 0, b = 1;
        for (int it = 0; it < 100; it++) {
            double g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
            for (int i = 0; i < n; i++) {
                double m = 1 / (1 + Math.exp(-(a + b * x[i]))), w = m * (1 - m);
                g0 += y[i] - m; g1 += (y[i] - m) * x[i];
                h00 += w; h01 += w * x[i]; h11 += w * x[i] * x[i];
            }
            double det = h00 * h11 - h01 * h01;
            if (Math.abs(det) < 1e-12) break;
            double da = (h11 * g0 - h01 * g1) / det, db = (h00 * g1 - h01 * g0) / det;
            a += da; b += db;
            if (Math.abs(da) + Math.abs(db) < 1e-10) break;
        }
        double c = 0;
        for (int it = 0; it < 100; it++) {
            double g = 0, h = 0;
            for (int i = 0; i < n; i++) { double m = 1 / (1 + Math.exp(-(c + x[i]))); g += y[i] - m; h += m * (1 - m); }
            if (h < 1e-12) break;
            double d = g / h;
            c += d;
            if (Math.abs(d) < 1e-10) break;
        }
        return new double[] {c, b};
    }
}

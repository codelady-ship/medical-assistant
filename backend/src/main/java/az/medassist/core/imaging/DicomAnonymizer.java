package az.medassist.core.imaging;

import az.medassist.core.web.UnsupportedMediaException;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * #22 DICOM upload check and anonymisation, by <b>allow-list</b>: the file is rebuilt from scratch and only
 * image-description tags and the pixel data are copied. Everything else — the patient group (0010,xxxx),
 * institution, physicians, all dates and times, private tags, sequences — is dropped, and the study, series
 * and instance UIDs are replaced with fresh random ones. Only Explicit VR Little Endian is accepted.
 *
 * <p>Limit: identifying text burned into the pixels themselves cannot be removed here (documented risk).
 */
public final class DicomAnonymizer {

    public static final String EXPLICIT_VR_LE = "1.2.840.10008.1.2.1";
    static final Set<String> MODALITIES = Set.of("CR", "CT", "MR", "US", "DX", "MG", "XA", "PT", "NM", "OT");
    static final Set<String> LONG_VR = Set.of("OB", "OD", "OF", "OL", "OV", "OW", "SQ", "SV", "UC", "UN", "UR", "UT", "UV");
    static final String IMPLEMENTATION_UID = "2.25.208734628450913376140862409126012345";

    static final int SOP_CLASS = tag(0x0008, 0x0016), SOP_INSTANCE = tag(0x0008, 0x0018), STUDY_DATE = tag(0x0008, 0x0020),
        MODALITY = tag(0x0008, 0x0060), STUDY_UID = tag(0x0020, 0x000D), SERIES_UID = tag(0x0020, 0x000E),
        ROWS = tag(0x0028, 0x0010), COLS = tag(0x0028, 0x0011), PIXEL_DATA = tag(0x7FE0, 0x0010);

    /** Copied verbatim (image description only). UIDs listed in {@link #REPLACED} get new values. */
    static final Set<Integer> KEEP = Set.of(SOP_CLASS, MODALITY,
        tag(0x0028, 0x0002), tag(0x0028, 0x0004), ROWS, COLS, tag(0x0028, 0x0030), tag(0x0028, 0x0100), tag(0x0028, 0x0101),
        tag(0x0028, 0x0102), tag(0x0028, 0x0103), tag(0x0028, 0x1050), tag(0x0028, 0x1051), PIXEL_DATA);
    static final Set<Integer> REPLACED = Set.of(SOP_INSTANCE, STUDY_UID, SERIES_UID);

    public record Result(byte[] file, String modality, String studyMonth, Integer rows, Integer cols) {}

    private DicomAnonymizer() {}

    static int tag(int group, int element) { return (group << 16) | element; }

    public static Result anonymise(byte[] in) {
        if (in.length < 132 || in[128] != 'D' || in[129] != 'I' || in[130] != 'C' || in[131] != 'M') {
            throw new IllegalArgumentException("Not a DICOM file: the DICM preamble is missing");
        }
        Reader r = new Reader(in, 132);
        String ts = null, mediaClass = null;
        while (r.pos + 4 <= in.length && r.peekGroup() == 0x0002) {
            Element e = r.next();
            if (e.tag() == tag(0x0002, 0x0010)) ts = text(in, e);
            if (e.tag() == tag(0x0002, 0x0002)) mediaClass = text(in, e);
        }
        if (!EXPLICIT_VR_LE.equals(ts)) {
            throw new UnsupportedMediaException("Only Explicit VR Little Endian (" + EXPLICIT_VR_LE + ") is accepted, not " + ts);
        }

        ByteArrayOutputStream body = new ByteArrayOutputStream();
        Map<Integer, String> newUids = Map.of(SOP_INSTANCE, uid(), STUDY_UID, uid(), SERIES_UID, uid());
        String modality = null, month = null, sopClass = null;
        Integer rows = null, cols = null;
        boolean pixels = false;
        while (r.pos < in.length) {
            Element e = r.next();
            int t = e.tag();
            if (t == STUDY_DATE) month = month(text(in, e));
            if (REPLACED.contains(t)) {
                write(body, t, "UI", ascii(newUids.get(t)));
            } else if (KEEP.contains(t)) {
                if (e.undefinedLength()) throw new UnsupportedMediaException("Encapsulated (compressed) pixel data is not accepted");
                byte[] v = new byte[e.length()];
                System.arraycopy(in, e.offset(), v, 0, e.length());
                write(body, t, e.vr(), v);
                if (t == MODALITY) modality = text(in, e).toUpperCase();
                if (t == SOP_CLASS) sopClass = text(in, e);
                if (t == ROWS && e.length() == 2) rows = u16(in, e.offset());
                if (t == COLS && e.length() == 2) cols = u16(in, e.offset());
                if (t == PIXEL_DATA) pixels = true;
            }
        }
        if (!pixels) throw new IllegalArgumentException("The DICOM file has no pixel data");
        if (modality == null || !MODALITIES.contains(modality)) modality = "OT";
        String cls = sopClass != null ? sopClass : mediaClass;
        if (cls == null) throw new IllegalArgumentException("SOP Class UID missing");

        ByteArrayOutputStream meta = new ByteArrayOutputStream();
        write(meta, tag(0x0002, 0x0001), "OB", new byte[] {0, 1});
        write(meta, tag(0x0002, 0x0002), "UI", ascii(cls));
        write(meta, tag(0x0002, 0x0003), "UI", ascii(newUids.get(SOP_INSTANCE)));
        write(meta, tag(0x0002, 0x0010), "UI", ascii(EXPLICIT_VR_LE));
        write(meta, tag(0x0002, 0x0012), "UI", ascii(IMPLEMENTATION_UID));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[128]);
        out.writeBytes("DICM".getBytes(StandardCharsets.US_ASCII));
        write(out, tag(0x0002, 0x0000), "UL", le32(meta.size()));
        out.writeBytes(meta.toByteArray());
        out.writeBytes(body.toByteArray());
        return new Result(out.toByteArray(), modality, month, rows, cols);
    }

    // ---- reading ----------------------------------------------------------------------------

    record Element(int tag, String vr, int offset, int length, boolean undefinedLength) {}

    static final class Reader {
        final byte[] b;
        int pos;

        Reader(byte[] b, int pos) { this.b = b; this.pos = pos; }

        int peekGroup() { return u16(b, pos); }

        Element next() {
            need(8);
            int t = tag(u16(b, pos), u16(b, pos + 2));
            if ((t >>> 16) == 0xFFFE) throw new IllegalArgumentException("Unexpected item tag in the dataset");
            String vr = new String(b, pos + 4, 2, StandardCharsets.US_ASCII);
            if (!vr.matches("[A-Z]{2}")) throw new IllegalArgumentException("Not Explicit VR: invalid VR at offset " + pos);
            long len;
            if (LONG_VR.contains(vr)) {
                need(12);
                len = u32(b, pos + 8);
                pos += 12;
            } else {
                len = u16(b, pos + 6);
                pos += 8;
            }
            if (len == 0xFFFFFFFFL) {
                int start = pos;
                if (!"SQ".equals(vr) && !"UN".equals(vr) && t != PIXEL_DATA) throw new IllegalArgumentException("Undefined length on " + vr);
                if (t == PIXEL_DATA) return new Element(t, vr, start, 0, true);
                skipSequence();
                return new Element(t, vr, start, pos - start, true);
            }
            if (len > b.length - pos) throw new IllegalArgumentException("Truncated DICOM element at offset " + pos);
            Element e = new Element(t, vr, pos, (int) len, false);
            pos += (int) len;
            return e;
        }

        /** Skips an undefined-length sequence up to and including its delimiter; items may nest. */
        void skipSequence() {
            while (true) {
                need(8);
                int t = tag(u16(b, pos), u16(b, pos + 2));
                long len = u32(b, pos + 4);
                pos += 8;
                if (t == tag(0xFFFE, 0xE0DD)) return;                 // sequence delimitation
                if (t != tag(0xFFFE, 0xE000)) throw new IllegalArgumentException("Malformed sequence");
                if (len != 0xFFFFFFFFL) {
                    if (len > b.length - pos) throw new IllegalArgumentException("Truncated sequence item");
                    pos += (int) len;
                    continue;
                }
                while (true) {                                         // undefined-length item: elements until E00D
                    need(8);
                    if (u16(b, pos) == 0xFFFE && u16(b, pos + 2) == 0xE00D) { pos += 8; break; }
                    next();
                }
            }
        }

        void need(int n) { if (pos + n > b.length) throw new IllegalArgumentException("Truncated DICOM file"); }
    }

    // ---- helpers ----------------------------------------------------------------------------

    static String text(byte[] b, Element e) {
        if (e.undefinedLength()) return "";
        return new String(b, e.offset(), e.length(), StandardCharsets.US_ASCII).replace("\0", "").strip();
    }

    static String month(String da) {
        if (da == null || !da.matches("\\d{8}")) return null;
        int m = Integer.parseInt(da.substring(4, 6));
        return m >= 1 && m <= 12 ? da.substring(0, 4) + "-" + da.substring(4, 6) : null;
    }

    static String uid() {
        return "2.25." + new BigInteger(UUID.randomUUID().toString().replace("-", ""), 16);
    }

    static byte[] ascii(String s) {
        byte[] v = s.getBytes(StandardCharsets.US_ASCII);
        if (v.length % 2 == 0) return v;
        byte[] p = new byte[v.length + 1];   // UI values are padded with a trailing NUL to even length
        System.arraycopy(v, 0, p, 0, v.length);
        return p;
    }

    static void write(ByteArrayOutputStream out, int t, String vr, byte[] value) {
        byte[] v = value;
        if (v.length % 2 != 0) {
            v = new byte[value.length + 1];
            System.arraycopy(value, 0, v, 0, value.length);
            v[value.length] = (byte) (("UI".equals(vr) || "OB".equals(vr)) ? 0 : ' ');
        }
        out.write(t >>> 16 & 0xFF);
        out.write(t >>> 24 & 0xFF);
        out.write(t & 0xFF);
        out.write(t >>> 8 & 0xFF);
        out.writeBytes(vr.getBytes(StandardCharsets.US_ASCII));
        if (LONG_VR.contains(vr)) {
            out.write(0);
            out.write(0);
            out.writeBytes(le32(v.length));
        } else {
            if (v.length > 0xFFFF) throw new IllegalArgumentException("Value too long for " + vr);
            out.write(v.length & 0xFF);
            out.write(v.length >>> 8 & 0xFF);
        }
        out.writeBytes(v);
    }

    static int u16(byte[] b, int p) { return (b[p] & 0xFF) | (b[p + 1] & 0xFF) << 8; }

    static long u32(byte[] b, int p) { return (u16(b, p) | (long) u16(b, p + 2) << 16) & 0xFFFFFFFFL; }

    static byte[] le32(int v) { return new byte[] {(byte) v, (byte) (v >>> 8), (byte) (v >>> 16), (byte) (v >>> 24)}; }
}

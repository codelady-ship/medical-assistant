package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.imaging.DicomAnonymizer;
import az.medassist.core.web.UnsupportedMediaException;
import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #22 — DICOM foundation. Every file here is synthetic and built in the test. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.imaging=true", "medassist.imaging.max-bytes=4096"})
class ImagingTest {

    static final String NAME = "SYNTHETIC^GRANDMA^SECRET", PID = "SYN-ID-0001", INST = "DEMO HOSPITAL XYZ", DOCTOR = "DR^HIDDEN^NAME",
        BIRTH = "19500704", NESTED = "NESTED^NAME^INSIDE", PRIVATE = "PRIVATE-VENDOR-TEXT", STUDY_UID = "1.2.3.4.5.6.7.8.9", ORIG_SOP = "1.2.3.4.5.6.7.8.10";

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Actor(UUID id, RequestPostProcessor auth) {}

    Actor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return new Actor(u, user(u.toString()).roles(role.toUpperCase()));
    }

    // ---- synthetic DICOM builder (Explicit VR Little Endian unless told otherwise) ------------------

    static void el(ByteArrayOutputStream o, int g, int e, String vr, byte[] v) {
        byte[] val = v;
        if (val.length % 2 != 0) { val = new byte[v.length + 1]; System.arraycopy(v, 0, val, 0, v.length); val[v.length] = ' '; }
        o.write(g & 0xFF); o.write(g >>> 8); o.write(e & 0xFF); o.write(e >>> 8);
        o.writeBytes(vr.getBytes(StandardCharsets.US_ASCII));
        if (vr.equals("OB") || vr.equals("OW") || vr.equals("SQ") || vr.equals("UN") || vr.equals("UT")) {
            o.write(0); o.write(0); o.write(val.length & 0xFF); o.write(val.length >>> 8 & 0xFF); o.write(val.length >>> 16 & 0xFF); o.write(val.length >>> 24);
        } else {
            o.write(val.length & 0xFF); o.write(val.length >>> 8);
        }
        o.writeBytes(val);
    }

    static byte[] s(String v) { return v.getBytes(StandardCharsets.US_ASCII); }

    static byte[] u16(int v) { return new byte[] {(byte) v, (byte) (v >>> 8)}; }

    static byte[] dicom(String transferSyntax, String modality) {
        ByteArrayOutputStream meta = new ByteArrayOutputStream();
        el(meta, 0x0002, 0x0001, "OB", new byte[] {0, 1});
        el(meta, 0x0002, 0x0002, "UI", s("1.2.840.10008.5.1.4.1.1.7"));
        el(meta, 0x0002, 0x0003, "UI", s(ORIG_SOP));
        el(meta, 0x0002, 0x0010, "UI", s(transferSyntax));
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes(new byte[128]);
        o.writeBytes(s("DICM"));
        el(o, 0x0002, 0x0000, "UL", new byte[] {(byte) meta.size(), (byte) (meta.size() >>> 8), 0, 0});
        o.writeBytes(meta.toByteArray());
        el(o, 0x0008, 0x0016, "UI", s("1.2.840.10008.5.1.4.1.1.7"));
        el(o, 0x0008, 0x0018, "UI", s(ORIG_SOP));
        el(o, 0x0008, 0x0020, "DA", s("20261115"));
        el(o, 0x0008, 0x0030, "TM", s("101500"));
        el(o, 0x0008, 0x0060, "CS", s(modality));
        el(o, 0x0008, 0x0080, "LO", s(INST));
        el(o, 0x0008, 0x0090, "PN", s(DOCTOR));
        // a sequence of undefined length with an undefined-length item that hides another name
        o.write(0x08); o.write(0x00); o.write(0x15); o.write(0x11); o.writeBytes(s("SQ")); o.write(0); o.write(0); o.writeBytes(new byte[] {-1, -1, -1, -1});
        o.writeBytes(new byte[] {(byte) 0xFE, (byte) 0xFF, 0x00, (byte) 0xE0, -1, -1, -1, -1});
        el(o, 0x0010, 0x0010, "PN", s(NESTED));
        o.writeBytes(new byte[] {(byte) 0xFE, (byte) 0xFF, 0x0D, (byte) 0xE0, 0, 0, 0, 0});
        o.writeBytes(new byte[] {(byte) 0xFE, (byte) 0xFF, (byte) 0xDD, (byte) 0xE0, 0, 0, 0, 0});
        el(o, 0x0009, 0x0010, "LO", s(PRIVATE));
        el(o, 0x0010, 0x0010, "PN", s(NAME));
        el(o, 0x0010, 0x0020, "LO", s(PID));
        el(o, 0x0010, 0x0030, "DA", s(BIRTH));
        el(o, 0x0020, 0x000D, "UI", s(STUDY_UID));
        el(o, 0x0028, 0x0002, "US", u16(1));
        el(o, 0x0028, 0x0004, "CS", s("MONOCHROME2"));
        el(o, 0x0028, 0x0010, "US", u16(4));
        el(o, 0x0028, 0x0011, "US", u16(4));
        el(o, 0x0028, 0x0100, "US", u16(8));
        el(o, 0x0028, 0x0101, "US", u16(8));
        el(o, 0x0028, 0x0102, "US", u16(7));
        el(o, 0x0028, 0x0103, "US", u16(0));
        el(o, 0x7FE0, 0x0010, "OB", new byte[] {11, 22, 33, 44, 55, 66, 77, 88, 99, 10, 20, 30, 40, 50, 60, 70});
        return o.toByteArray();
    }

    static byte[] valid() { return dicom(DicomAnonymizer.EXPLICIT_VR_LE, "CR"); }

    static String latin1(byte[] b) { return new String(b, StandardCharsets.ISO_8859_1); }

    // ---- unit level: anonymisation ------------------------------------------------------------------

    @Test
    void anonymisationKeepsOnlyImageTagsAndReplacesUids() {
        DicomAnonymizer.Result r = DicomAnonymizer.anonymise(valid());
        String out = latin1(r.file());
        for (String phi : new String[] {NAME, PID, INST, DOCTOR, BIRTH, NESTED, PRIVATE, STUDY_UID, ORIG_SOP, "20261115", "101500"}) {
            assertThat(out).as(phi).doesNotContain(phi);
        }
        assertThat(out.substring(128, 132)).isEqualTo("DICM");
        assertThat(out).contains(DicomAnonymizer.EXPLICIT_VR_LE).contains("MONOCHROME2").contains("2.25.");
        assertThat(r.file()).containsSequence(11, 22, 33, 44, 55, 66, 77, 88);           // pixels intact
        assertThat(r.modality()).isEqualTo("CR");
        assertThat(r.studyMonth()).isEqualTo("2026-11");
        assertThat(r.rows()).isEqualTo(4);
        assertThat(r.cols()).isEqualTo(4);
        // the output is itself valid input and stays clean (idempotent)
        assertThat(latin1(DicomAnonymizer.anonymise(r.file()).file())).doesNotContain(NAME);
        assertThat(DicomAnonymizer.anonymise(dicom(DicomAnonymizer.EXPLICIT_VR_LE, "XX")).modality()).isEqualTo("OT");
    }

    @Test
    void uploadValidationRejectsNonDicomOtherSyntaxesAndTruncation() {
        byte[] noPreamble = valid();
        noPreamble[129] = 'X';
        assertThatThrownBy(() -> DicomAnonymizer.anonymise(noPreamble)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("DICM");
        assertThatThrownBy(() -> DicomAnonymizer.anonymise(dicom("1.2.840.10008.1.2", "CR"))).isInstanceOf(UnsupportedMediaException.class);
        assertThatThrownBy(() -> DicomAnonymizer.anonymise(dicom("1.2.840.10008.1.2.4.50", "CR"))).isInstanceOf(UnsupportedMediaException.class);
        byte[] v = valid();
        byte[] cut = java.util.Arrays.copyOf(v, v.length - 5);
        assertThatThrownBy(() -> DicomAnonymizer.anonymise(cut)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Truncated");
        assertThatThrownBy(() -> DicomAnonymizer.anonymise(new byte[10])).isInstanceOf(IllegalArgumentException.class);
    }

    // ---- API level ----------------------------------------------------------------------------------

    record Pt(Actor actor, UUID patientId) {}

    Pt patient() {
        Actor a = make("patient");
        UUID p = UUID.randomUUID();
        jdbc.sql("insert into patient (id, user_id, display_name, fin_masked) values (?, ?, 'Demo Xəstə', '7XY***9')").params(p, a.id()).update();
        return new Pt(a, p);
    }

    ResultActions upload(Pt p, Actor who, byte[] body) throws Exception {
        return mvc.perform(post("/api/v1/patients/" + p.patientId() + "/imaging").with(who.auth())
            .contentType(MediaType.parseMediaType("application/dicom")).content(body));
    }

    @Test
    void storedEncryptedAndReturnedAnonymised() throws Exception {
        Pt p = patient();
        String id = JsonPath.read(upload(p, p.actor(), valid()).andExpect(status().isCreated())
            .andExpect(jsonPath("$.modality", is("CR"))).andExpect(jsonPath("$.studyMonth", is("2026-11")))
            .andExpect(jsonPath("$.rows", is(4))).andExpect(jsonPath("$.interpretation").doesNotExist())
            .andReturn().getResponse().getContentAsString(), "$.id");

        byte[] ct = jdbc.sql("select ciphertext from imaging_study where id = ?::uuid").param(id).query(byte[].class).single();
        String stored = latin1(ct);
        assertThat(stored).doesNotContain("DICM").doesNotContain("MONOCHROME2").doesNotContain(NAME);
        assertThat(stored).doesNotContain(latin1(new byte[] {11, 22, 33, 44, 55, 66, 77, 88}));
        // tampering is detected by GCM (flip a bit: overwriting with a fixed byte changes nothing 1 time in 256)
        jdbc.sql("update imaging_study set ciphertext = set_byte(ciphertext, 139, get_byte(ciphertext, 139) # 1) where id = ?::uuid").param(id).update();
        assertThatThrownBy(() -> mvc.perform(get("/api/v1/imaging/" + id + "/file").with(p.actor().auth())))
            .hasRootCauseInstanceOf(javax.crypto.AEADBadTagException.class);

        String id2 = JsonPath.read(upload(p, p.actor(), valid()).andReturn().getResponse().getContentAsString(), "$.id");
        byte[] file = mvc.perform(get("/api/v1/imaging/" + id2 + "/file").with(p.actor().auth()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertThat(latin1(file).substring(128, 132)).isEqualTo("DICM");
        assertThat(latin1(file)).doesNotContain(NAME).doesNotContain(PID);
        assertThat(file).containsSequence(11, 22, 33, 44, 55, 66, 77, 88);
    }

    @Test
    void apiRejectsBadUploadsWithTheRightStatus() throws Exception {
        Pt p = patient();
        upload(p, p.actor(), dicom("1.2.840.10008.1.2", "CR")).andExpect(status().isUnsupportedMediaType());
        upload(p, p.actor(), "not a dicom file at all".getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest());
        upload(p, p.actor(), new byte[5000]).andExpect(status().isBadRequest());                 // over max-bytes (4096 in this test)
        mvc.perform(post("/api/v1/patients/" + p.patientId() + "/imaging").with(p.actor().auth())
            .contentType(MediaType.IMAGE_PNG).content(new byte[] {1, 2})).andExpect(status().isUnsupportedMediaType());
        assertThat(jdbc.sql("select count(*) from imaging_study where patient_id = ?").param(p.patientId()).query(Integer.class).single()).isZero();
    }

    @Test
    void accessFollowsSelfTreatmentOrImagingConsentAndIsAudited() throws Exception {
        Pt p = patient();
        Actor treating = make("doctor"), other = make("doctor"), family = make("caregiver"), psy = make("psychologist");
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(treating.id(), p.patientId()).update();
        String id = JsonPath.read(upload(p, treating, valid()).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        upload(p, other, valid()).andExpect(status().isNotFound());
        upload(p, family, valid()).andExpect(status().isNotFound());

        // no consent → not even the metadata
        for (Actor a : new Actor[] {other, family, psy}) {
            mvc.perform(get("/api/v1/patients/" + p.patientId() + "/imaging").with(a.auth())).andExpect(status().isNotFound());
            mvc.perform(get("/api/v1/imaging/" + id + "/file").with(a.auth())).andExpect(status().isNotFound());
        }
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/imaging").with(p.actor().auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/imaging").with(treating.auth())).andExpect(jsonPath("$[0].modality", is("CR")));

        // an "imaging" consent opens it; a different scope does not; revoking closes it again
        mvc.perform(post("/api/v1/consents").with(p.actor().auth()).contentType(MediaType.APPLICATION_JSON).content("""
                {"granteeId":"%s","scopes":["labs"],"purpose":"care","expiresAt":"%s"}""".formatted(other.id(), OffsetDateTime.now().plusDays(7))))
            .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/imaging").with(other.auth())).andExpect(status().isNotFound());
        String consent = JsonPath.read(mvc.perform(post("/api/v1/consents").with(p.actor().auth()).contentType(MediaType.APPLICATION_JSON).content("""
                {"granteeId":"%s","scopes":["imaging"],"purpose":"care","expiresAt":"%s"}""".formatted(other.id(), OffsetDateTime.now().plusDays(7))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/imaging").with(other.auth())).andExpect(jsonPath("$[0].studyMonth", is("2026-11")));
        mvc.perform(get("/api/v1/imaging/" + id + "/file").with(other.auth())).andExpect(status().isOk());
        mvc.perform(post("/api/v1/consents/" + consent + "/revoke").with(p.actor().auth())).andExpect(status().is2xxSuccessful());
        mvc.perform(get("/api/v1/imaging/" + id + "/file").with(other.auth())).andExpect(status().isNotFound());

        assertThat(jdbc.sql("select count(*) from audit_event where patient_id = ? and action like 'imaging-%' and outcome = 'denied'")
            .param(p.patientId()).query(Integer.class).single()).isGreaterThanOrEqualTo(9);
        assertThat(jdbc.sql("select count(*) from audit_event where patient_id = ? and action = 'imaging-download' and outcome = 'allowed'")
            .param(p.patientId()).query(Integer.class).single()).isEqualTo(1);
    }
}

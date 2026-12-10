-- Day 7 — #14 AI assistant safety layer, #19 model & evidence registry, #23 medical translation.
-- Nothing here computes a clinical risk: models are REGISTERED metadata only and cannot be enabled
-- without clinical approval (B258). All demo data is synthetic.

-- #14 B232/A223: the patient's own AI chat. Readable only by that patient (never by doctors).
-- Crisis messages are NOT stored (only the fact that crisis mode was shown, in the audit log).
create table ai_chat_message (
    id          uuid primary key,
    patient_id  uuid not null references patient(id),
    author      varchar(9) not null check (author in ('patient','assistant')),
    content     text not null check (length(content) between 1 and 4000),
    lang        char(2) not null check (lang in ('az','en')),
    mode        varchar(8) not null check (mode in ('demo','provider')),
    created_at  timestamptz not null default now()
);
create index ai_chat_patient_idx on ai_chat_message (patient_id, created_at);

-- #14 A216–A219: structured AI suggestion for a doctor; the doctor decides, nothing else changes.
create table ai_recommendation (
    id                    uuid primary key,
    patient_id            uuid not null references patient(id),
    requested_by          uuid not null references app_user(id),
    kind                  varchar(16) not null check (kind in ('data-quality','missing-data','contradiction')),
    observation           text not null,
    data_used             text[] not null,
    source                text not null,
    clinical_significance text not null,
    reliability           varchar(8) not null check (reliability in ('low','moderate','high')),
    suggested_check       text not null,
    provider              varchar(32) not null,
    model_version         varchar(32) not null,
    decision              varchar(12) not null default 'pending' check (decision in ('pending','accepted','rejected','investigate')),
    decided_by            uuid references app_user(id),
    decided_at            timestamptz,
    decision_note         varchar(500),
    created_at            timestamptz not null default now(),
    check ((decision = 'pending') = (decided_by is null))
);
create index ai_rec_patient_idx on ai_recommendation (patient_id, created_at desc);

-- #19 A285/A286/B265: model registry. "enabled" is impossible unless status = approved by someone
-- other than the registrant, with a named clinical lead.
create table risk_model (
    id               uuid primary key,
    model_key        varchar(32) not null unique,
    disease          varchar(32) not null check (disease in ('breast','colorectal','prostate','ovarian','cardiovascular','diabetes','kidney','liver','respiratory')),
    name             varchar(120) not null,
    version          varchar(32) not null,
    output_kind      varchar(24) not null check (output_kind in ('future-risk','carrier-probability','current-disease-probability','category')),
    source_ref       text not null,
    license_status   varchar(16) not null default 'unconfirmed' check (license_status in ('unconfirmed','confirmed','not-permitted')),
    data_requirements text not null,
    limitations      text not null,
    population       text not null,
    status           varchar(12) not null default 'registered' check (status in ('registered','validating','approved','retired')),
    clinical_lead    varchar(120),
    registered_by    uuid references app_user(id),
    approved_by      uuid references app_user(id),
    approved_at      timestamptz,
    enabled          boolean not null default false,
    created_at       timestamptz not null default now(),
    check (not enabled or (status = 'approved' and license_status = 'confirmed')),
    check ((status = 'approved') = (approved_by is not null)),
    check (approved_by is null or registered_by is null or approved_by <> registered_by)
);

-- #19 A290–A293/B271: validation runs on a (synthetic) cohort; metrics are computed by the server.
create table risk_model_validation (
    id           uuid primary key,
    model_id     uuid not null references risk_model(id),
    cohort_label varchar(120) not null,
    n            int not null check (n > 0),
    metrics      jsonb not null,
    subgroups    jsonb not null default '{}'::jsonb,
    created_by   uuid not null references app_user(id),
    created_at   timestamptz not null default now()
);

-- #19 B277: trusted publishers; evidence can only cite these domains.
create table trusted_publisher (
    code   varchar(16) primary key,
    name   varchar(120) not null,
    domain varchar(80) not null unique
);
insert into trusted_publisher (code, name, domain) values
    ('WHO', 'World Health Organization', 'who.int'),
    ('NICE', 'National Institute for Health and Care Excellence', 'nice.org.uk'),
    ('PUBMED', 'PubMed (NLM)', 'pubmed.ncbi.nlm.nih.gov'),
    ('COCHRANE', 'Cochrane Library', 'cochranelibrary.com'),
    ('NCI', 'National Cancer Institute', 'cancer.gov'),
    ('CLINVAR', 'ClinVar (NCBI)', 'ncbi.nlm.nih.gov'),
    ('NHS', 'NHS', 'nhs.uk'),
    ('NCCN', 'National Comprehensive Cancer Network', 'nccn.org'),
    ('PGS', 'PGS Catalog', 'pgscatalog.org'),
    ('EPMC', 'Europe PMC', 'europepmc.org');

-- #19 A296/B274/B278: evidence registry.
create table evidence_source (
    id             uuid primary key,
    publisher      varchar(16) not null references trusted_publisher(code),
    title          varchar(300) not null,
    url            text not null,
    published_on   date not null,
    study_type     varchar(24) not null check (study_type in ('systematic-review','guideline','primary-study','expert-opinion')),
    disease        varchar(32) not null,
    population     varchar(200) not null,
    license        varchar(80) not null,
    lang           char(2) not null,
    added_by       uuid not null references app_user(id),
    last_reviewed  date not null default current_date,
    created_at     timestamptz not null default now()
);

-- #23 B288/B289: a translation is shown only after a DIFFERENT clinician validated it.
create table medical_translation (
    id              uuid primary key,
    evidence_id     uuid references evidence_source(id),
    source_lang     char(2) not null,
    target_lang     char(2) not null check (target_lang <> source_lang),
    country         char(2) not null,
    source_text     text not null check (length(source_text) between 1 and 8000),
    translated_text text not null check (length(translated_text) between 1 and 8000),
    terms           text[] not null default '{}',
    status          varchar(10) not null default 'draft' check (status in ('draft','validated','rejected')),
    translated_by   uuid not null references app_user(id),
    validated_by    uuid references app_user(id),
    validated_at    timestamptz,
    created_at      timestamptz not null default now(),
    check (validated_by is null or validated_by <> translated_by),
    check ((status = 'draft') = (validated_by is null))
);

-- #19 A286: external models registered as metadata only (status "registered", disabled, licence unconfirmed).
-- Data requirements / limitations are placeholders for the clinical lead to complete; nothing is invented here.
insert into risk_model (id, model_key, disease, name, version, output_kind, source_ref, data_requirements, limitations, population) values
    ('00000000-0000-0000-0000-00000000a001', 'canrisk-boadicea', 'breast', 'CanRisk / BOADICEA', 'unpinned', 'future-risk', 'https://www.canrisk.org', 'To be documented by the clinical lead', 'Not validated for Azerbaijan; licence unconfirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a002', 'gail', 'breast', 'Gail (BCRAT)', 'unpinned', 'future-risk', 'https://bcrisktool.cancer.gov', 'To be documented by the clinical lead', 'Not validated for Azerbaijan; licence unconfirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a003', 'ibis-tyrer-cuzick', 'breast', 'IBIS / Tyrer-Cuzick', 'unpinned', 'future-risk', 'Reference to be pinned by the clinical lead', 'To be documented by the clinical lead', 'Not validated for Azerbaijan; licence unconfirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a004', 'bcsc', 'breast', 'BCSC risk calculator', 'unpinned', 'future-risk', 'Reference to be pinned by the clinical lead', 'To be documented by the clinical lead', 'Not validated for Azerbaijan; licence unconfirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a005', 'brcapro', 'breast', 'BRCAPRO', 'unpinned', 'carrier-probability', 'Reference to be pinned by the clinical lead', 'To be documented by the clinical lead', 'Carrier probability, not future cancer risk; licence unconfirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a006', 'score2', 'cardiovascular', 'SCORE2', 'unpinned', 'future-risk', 'https://www.escardio.org', 'To be documented by the clinical lead', 'Region calibration for Azerbaijan not confirmed', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a007', 'findrisc', 'diabetes', 'FINDRISC', 'unpinned', 'future-risk', 'Reference to be pinned by the clinical lead', 'To be documented by the clinical lead', 'Not validated for Azerbaijan', 'Not established for Azerbaijan'),
    ('00000000-0000-0000-0000-00000000a008', 'kdigo', 'kidney', 'KDIGO CKD categories', 'unpinned', 'category', 'https://kdigo.org', 'To be documented by the clinical lead', 'Category, not a probability', 'Not established for Azerbaijan');

// Safety logic around the AI modules, with Gemini and external APIs mocked (no network).
// What is tested is OUR code: quotes must be verbatim, unverifiable drugs are not "verified",
// uncited claims are dropped. The model's medical quality is NOT tested here.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const geminiMock = vi.fn()
vi.mock('./gemini.mjs', () => ({ gemini: (...a) => geminiMock(...a), hasKey: () => true, modelName: () => 'mock' }))

const { checkRx } = await import('./rx.mjs')
const { analyze } = await import('./evidence.mjs')
const { sessionTurn } = await import('./psych.mjs')

const LABEL_TEXT = 'Contraindicated in patients with active gastrointestinal bleeding or a history of peptic ulcer disease. Use with caution in renal impairment.'

function stubFetch(handlers) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    for (const [match, body, status = 200] of handlers) {
      if (String(url).includes(match)) return new Response(JSON.stringify(body), { status })
    }
    throw new Error('unexpected network call: ' + url)
  }))
}

beforeEach(() => { geminiMock.mockReset(); vi.unstubAllGlobals() })

describe('checkRx (prescription reminders)', () => {
  const patient = { history: [{ date: '2025-03', text: 'peptic ulcer (synthetic)', organ: 'mədə' }], currentMeds: [] }

  it('keeps only reminders whose quote is verbatim in the official label', async () => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: { brand_name: ['DemoBrand'], spl_set_id: ['abc'] } }] }]])
    geminiMock
      .mockResolvedValueOnce({ items: [{ i: 1, input: 'Demo', ingredients: ['ibuprofen'], class: 'NSAID' }] })
      .mockResolvedValueOnce({ reminders: [
        { historyRef: 'H1', organ: 'mədə', text: 'ok', check: 'c', severity: 'yüksək',
          quote: 'Contraindicated in patients with active gastrointestinal bleeding or a history of peptic ulcer disease.' },
        { historyRef: 'H1', organ: 'ürək', text: 'invented', check: 'c', severity: 'yüksək',
          quote: 'May cause sudden cardiac arrest in all patients over forty years.' },
        { historyRef: 'yaş', organ: 'böyrək', text: 'x', check: 'c', severity: 'whatever',
          quote: 'Use with caution in renal impairment.' }, // < 25 chars after trim? no: 37 chars, kept
      ] })
    const { results } = await checkRx({ drugs: ['Demo'], patient })
    expect(results).toHaveLength(1)
    const r = results[0]
    expect(r.verified).toBe(true)
    expect(r.reminders.map((x) => x.text)).toEqual(['ok', 'x'])           // invented quote dropped
    expect(r.reminders[0].history).toBe('2025-03 — peptic ulcer (synthetic)')
    expect(r.reminders[1].severity).toBe('orta')                          // unknown severity normalised
    expect(r.sources[0].url).toContain('dailymed')
    expect(r.incomplete).toContain('təsdiqlənmədi')                        // the dropped warning is not hidden
  })

  it('a comparison that failed or came back malformed is marked incomplete, never clean', async () => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {} }] }]])
    for (const answer of [() => Promise.reject(new Error('Gemini 503')), () => Promise.reject(Object.assign(new Error('blok'), { blocked: true, code: 422 })), () => Promise.resolve({}), () => Promise.resolve(null)]) {
      geminiMock.mockReset()
      geminiMock.mockResolvedValueOnce({ items: [{ i: 1, ingredients: ['ibuprofen'] }] }).mockImplementationOnce(answer)
      const [r] = (await checkRx({ drugs: ['Demo'], patient })).results
      expect(r).toMatchObject({ verified: true, reminders: [], incomplete: expect.stringContaining('aparılmadı') })
    }
  })

  it('a combination drug with one label missing is incomplete; a full check with no match is clean', async () => {
    stubFetch([['warfarin', { error: 'x' }, 404], ['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {} }] }]])
    geminiMock.mockResolvedValueOnce({ items: [{ i: 1, ingredients: ['ibuprofen', 'warfarin'] }, { i: 2, ingredients: ['ibuprofen'] }] }).mockResolvedValue({ reminders: [] })
    const { results } = await checkRx({ drugs: ['Kombi', 'Tək'], patient })
    expect(results[0].incomplete).toContain('warfarin')
    expect(results[1].incomplete).toBeNull()
  })

  it.each([
    ['a current medicine nobody recognised', { currentMeds: ['Sirli'] }, [['ibuprofen'], ['unknown']], {}, 'Sirli'],
    ['a current medicine missing from the model reply', { currentMeds: ['Sirli'] }, [['ibuprofen']], {}, 'Sirli'],
    ['an unknown part of a combination', {}, [['ibuprofen', 'unknown']], {}, 'bütün maddələri'],
    ['a label without the checked sections', {}, [['ibuprofen']], { contraindications: undefined }, 'bölmələr yoxdur'],
    ['a section too long to read whole', {}, [['ibuprofen']], { warnings: ['x'.repeat(30_001)] }, 'tam oxunmadı'],
    ['a history that was cut', { cut: true }, [['ibuprofen']], {}, 'çox uzundur'],
  ])('%s makes the check incomplete', async (_name, extra, maps, label, reason) => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {}, ...label }] }]])
    geminiMock.mockResolvedValueOnce({ items: maps.map((ingredients, i) => ({ i: i + 1, input: i ? '?' : 'Demo', ingredients })) }).mockResolvedValue({ reminders: [] })
    const [r] = (await checkRx({ drugs: ['Demo'], patient: { ...patient, ...extra } })).results
    expect(r.incomplete).toContain(reason)
  })

  it('a long label section is read whole, and a malformed reminder does not break the check', async () => {
    const tail = 'Avoid use in patients with a synthetic demonstration condition at the very end.'
    stubFetch([['api.fda.gov', { results: [{ warnings: ['x '.repeat(6_000) + tail], openfda: {} }] }]])
    geminiMock.mockResolvedValueOnce({ items: [{ i: 1, ingredients: ['ibuprofen'] }] })
      .mockResolvedValueOnce({ reminders: [null, { historyRef: 'H1', text: 'son', quote: tail, severity: 'orta' }] })
    const [r] = (await checkRx({ drugs: ['Demo'], patient })).results
    expect(r.reminders.map((x) => x.text)).toEqual(['son'])
    expect(r.incomplete).toContain('təsdiqlənmədi')
  })

  it('drugs on the same prescription are compared with each other', async () => {
    const quote = 'Concomitant use with warfarin increases the risk of serious bleeding.'
    stubFetch([['api.fda.gov', { results: [{ drug_interactions: [quote], openfda: {} }] }]])
    geminiMock.mockResolvedValueOnce({ items: [{ i: 1, ingredients: ['ibuprofen'] }, { i: 2, ingredients: ['warfarin'] }] })
      .mockResolvedValueOnce({ reminders: [{ historyRef: 'dərman: warfarin', text: 'qanaxma riski', quote, severity: 'yüksək' }] }).mockResolvedValueOnce({ reminders: [] })
    const { results } = await checkRx({ drugs: ['Nurofen', 'Varfarin'], patient })
    const sent = geminiMock.mock.calls.slice(1).map(([o]) => o.messages[0].text)
    expect(sent[0]).toContain('digər dərmanlar: Varfarin (warfarin)')
    expect(sent[1]).toContain('digər dərmanlar: Nurofen (ibuprofen)')
    expect(results[0].reminders).toHaveLength(1)
  })

  it('a skipped line never borrows the neighbour ingredient, and an unknown neighbour makes the check incomplete', async () => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {} }] }]])
    geminiMock.mockResolvedValueOnce({ items: [{ i: 2, input: 'İkinci', ingredients: ['ibuprofen'] }, { i: 3, input: 'Üçüncü', ingredients: ['naməlum'] }] }).mockResolvedValue({ reminders: [] })
    const { results } = await checkRx({ drugs: ['Birinci', 'İkinci', 'Üçüncü'], patient })
    expect(results.map((r) => r.ingredients)).toEqual([[], ['ibuprofen'], []])
    expect(results.map((r) => r.verified)).toEqual([false, true, false])
    expect(results[1].incomplete).toContain('Birinci, Üçüncü')
  })

  it('swapped or shifted numbers and similar names never give a drug someone else\'s ingredient', async () => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {} }] }]])
    const names = async (items, drugs, meds = []) => {
      geminiMock.mockReset(); geminiMock.mockResolvedValueOnce({ items }).mockResolvedValue({ reminders: [] })
      return (await checkRx({ drugs, patient: { ...patient, currentMeds: meds } })).results.map((r) => r.ingredients)
    }
    const N = { input: 'Nurofen', ingredients: ['ibuprofen'] }, V = { input: 'VARFARİN', ingredients: ['warfarin'] }
    expect(await names([{ i: 2, ...N }, { i: 1, ...V }], ['Nurofen', 'Varfarin'])).toEqual([['ibuprofen'], ['warfarin']])
    expect(await names([{ i: 0, ...N }, { i: 1, ...V }], ['Nurofen', 'Varfarin'])).toEqual([['ibuprofen'], ['warfarin']])
    expect(await names([{ i: 1, input: 'Vitamin C', ingredients: ['ascorbic acid'] }], ['Vitamin C', 'Vitamin K'])).toEqual([['ascorbic acid'], []])
    expect(await names([{ i: 1, input: 'Nurofen 400', ingredients: ['ibuprofen'] }], ['Nurofen'])).toEqual([['ibuprofen']])
    expect(await names([{ i: 1, input: 'Varfarin (hazırda qəbul edir)', ingredients: ['warfarin'] }], ['Nurofen'], ['Varfarin'])).toEqual([[]])
  })

  it('five drugs are checked at most three at a time and keep their order', async () => {
    stubFetch([['api.fda.gov', { results: [{ contraindications: [LABEL_TEXT], openfda: {} }] }]])
    const drugs = ['A1', 'B2', 'C3', 'D4', 'E5']
    let active = 0, most = 0
    geminiMock.mockResolvedValueOnce({ items: drugs.map((input, i) => ({ i: i + 1, input, ingredients: ['x' + i] })) }).mockImplementation(async () => {
      most = Math.max(most, ++active); await new Promise((r) => setTimeout(r, 5 * (5 - active))); active--; return { reminders: [] }
    })
    const { results, timing } = await checkRx({ drugs, patient })
    expect(results.map((r) => r.drug)).toEqual(drugs); expect(most).toBe(3)
    expect(Object.keys(timing)).toEqual(['names', 'labels', 'compare'])
  })

  it('a drug the model cannot map, or with no official label, is never marked verified', async () => {
    stubFetch([['api.fda.gov', { error: 'not found' }, 404]])
    geminiMock.mockResolvedValueOnce({ items: [
      { i: 1, input: 'Mystery', ingredients: ['unknown'] },
      { i: 2, input: 'Rare', ingredients: ['rarezumab'] },
    ] })
    const { results } = await checkRx({ drugs: ['Mystery', 'Rare'], patient })
    expect(results.map((r) => r.verified)).toEqual([false, false])
    expect(results[0].ingredients).toEqual([])
    expect(results.every((r) => r.reminders.length === 0)).toBe(true)
    expect(geminiMock).toHaveBeenCalledTimes(1)                           // no reminder generation without a label
  })
})

describe('evidence analyze', () => {
  const abstract = 'Background: '.padEnd(60, 'x') + ' In adults receiving haemodialysis, higher interdialytic weight gain was associated with increased all-cause mortality in a large cohort. ' + 'y'.repeat(120)
  const epmc = { hitCount: 1, resultList: { result: [{ id: '1', source: 'MED', pmid: '1', title: 'Synthetic cohort', pubYear: '2020', pubTypeList: { pubType: ['Meta-Analysis'] }, abstractText: abstract, authorString: 'A, B' }] } }

  it('drops paraphrased quotes and uncited synthesis sentences', async () => {
    stubFetch([['ebi.ac.uk', epmc]])
    geminiMock
      .mockResolvedValueOnce({ query: 'haemodialysis AND weight gain', keyTerms: ['haemodialysis', 'weight gain'] })
      .mockResolvedValueOnce({ items: [null, { n: 1, relevant: true, finding: { text: 'f' }, quotes: [
        'higher interdialytic weight gain was associated with increased all-cause mortality',
        'weight gain doubles mortality in everyone',
      ] }] })
      .mockResolvedValueOnce({ summary: [{ text: 'cited', refs: [1] }, { text: 'uncited', refs: [] }, { text: 'bad ref', refs: [99] }, null, 'no refs', { text: { az: 'nested' }, refs: [1] }],
        causes: [null, { text: 'cause', refs: [1], checks: ['a', { text: 'b' }], category: null }], considerations: [], redFlags: [], gaps: ['plain', { text: 'as object', refs: [1] }, { id: 'q1', question: 'other key' }, { text: '', gap: { text: 'deep' } }, {}, null, 7, ' '] })
    const out = await analyze({ problem: 'synthetic question' })
    expect(out.counts).toMatchObject({ analyzed: 1, withEvidence: 1, rejectedQuotes: 1 })
    expect(out.articles[0].quotes).toHaveLength(1)
    expect(out.articles[0].finding).toBe('f')
    expect(out.articles[0]).not.toHaveProperty('pubTypes')
    expect(out.synthesis.summary.map((s) => s.text)).toEqual(['cited', 'nested'])
    expect(out.synthesis.causes).toEqual([{ category: 'digər', checks: 'a; b', text: 'cause', refs: [1] }])
    expect(out.synthesis.gaps).toEqual(['plain', 'as object', 'other key', 'deep']) // never "[object Object]"
  })

  it('with no verifiable evidence it says so instead of synthesising', async () => {
    stubFetch([['ebi.ac.uk', epmc]])
    geminiMock
      .mockResolvedValueOnce({ query: 'q', keyTerms: [] })
      .mockResolvedValueOnce({ items: [{ n: 1, relevant: true, finding: 'f', quotes: ['not in the abstract at all, invented sentence'] }] })
    const out = await analyze({ problem: 'synthetic question' })
    expect(out.counts.withEvidence).toBe(0)
    expect(out.articles[0].finding).toBe('')
    expect(out.synthesis.summary).toEqual([])
    expect(out.synthesis.gaps[0]).toContain('sübut tapılmadı')
    expect(geminiMock).toHaveBeenCalledTimes(2)                           // synthesis step skipped
  })
})

describe('evidence analyze when the AI fails', () => {
  const quote = 'higher interdialytic weight gain was associated with increased all-cause mortality'
  const abstract = 'Background: '.padEnd(60, 'x') + ` In adults, ${quote} in a large cohort. ` + 'y'.repeat(120)
  const many = { hitCount: 12, resultList: { result: Array.from({ length: 12 }, (_, i) => ({ id: String(i), source: 'MED', title: 'T' + i, pubYear: '2020', abstractText: abstract, authorString: 'A' })) } }
  it('every extraction failed: an error, never "no evidence found"', async () => {
    stubFetch([['ebi.ac.uk', many]])
    geminiMock.mockResolvedValueOnce({ query: 'q', keyTerms: [] }).mockRejectedValueOnce(new Error('Gemini 429: x')).mockRejectedValueOnce(new Error('Gemini 429: x'))
    await expect(analyze({ problem: 'synthetic question' })).rejects.toThrow('429')
  })
  it('some failed: the result says it is incomplete and which articles were not read', async () => {
    stubFetch([['ebi.ac.uk', many]])
    geminiMock.mockResolvedValueOnce({ query: 'q', keyTerms: [] })
      .mockResolvedValueOnce({ items: [{ n: 1, relevant: true, finding: 'f', quotes: [quote] }] }).mockRejectedValueOnce(new Error('Gemini 429: x'))
      .mockResolvedValueOnce({ summary: [{ text: 'cited', refs: [1] }] })
    const out = await analyze({ problem: 'synthetic question' })
    expect(out.incomplete).toBe(true)
    expect(out.counts).toMatchObject({ analyzed: 10, unread: 2, withEvidence: 1 })
    expect(out.articles.filter((a) => a.unread).map((a) => a.n)).toEqual([11, 12])
  })
  it('some failed and the rest had nothing: it does not claim there is no evidence', async () => {
    stubFetch([['ebi.ac.uk', many]])
    geminiMock.mockResolvedValueOnce({ query: 'q', keyTerms: [] }).mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error('Gemini 429: x'))
    expect((await analyze({ problem: 'synthetic question' })).synthesis.gaps[0]).toContain('oxuna bilmədi')
  })
})

describe('AI psychologist session', () => {
  it('a blocked answer still shows the crisis resources', async () => {
    geminiMock.mockRejectedValueOnce(Object.assign(new Error('103-ə zəng edin'), { blocked: true, code: 422 }))
    expect(await sessionTurn({ messages: [{ role: 'user', text: 'Yaşamaq istəmirəm, intihar' }] })).toMatchObject({ reply: '103-ə zəng edin', crisis: 'self' })
    geminiMock.mockRejectedValueOnce(new Error('Gemini 503'))
    await expect(sessionTurn({ messages: [{ role: 'user', text: 'salam' }] })).rejects.toThrow('503')
  })
  it.each([['İntihar haqqında düşünürəm', 'self'], ['ÖLMƏK İSTƏYİRƏM', 'self'], ['INTIHAR', 'self'], ['Uşağı QAPIYA BAĞLAYIB', 'child'], ['Uşağı yandırdı', 'child'], ['Salam', null]])('crisis words in any spelling: %s', async (text, crisis) => {
    geminiMock.mockResolvedValueOnce({ reply: 'ok' })
    expect((await sessionTurn({ messages: [{ role: 'user', text }] })).crisis).toBe(crisis)
  })
})

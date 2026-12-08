// Safety logic around the AI modules, with Gemini and external APIs mocked (no network).
// What is tested is OUR code: quotes must be verbatim, unverifiable drugs are not "verified",
// uncited claims are dropped. The model's medical quality is NOT tested here.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const geminiMock = vi.fn()
vi.mock('./gemini.mjs', () => ({ gemini: (...a) => geminiMock(...a), hasKey: () => true, modelName: () => 'mock' }))

const { checkRx } = await import('./rx.mjs')
const { analyze } = await import('./evidence.mjs')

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
      .mockResolvedValueOnce({ items: [{ n: 1, relevant: true, finding: 'f', quotes: [
        'higher interdialytic weight gain was associated with increased all-cause mortality',
        'weight gain doubles mortality in everyone',
      ] }] })
      .mockResolvedValueOnce({ summary: [{ text: 'cited', refs: [1] }, { text: 'uncited', refs: [] }, { text: 'bad ref', refs: [99] }],
        causes: [], considerations: [], redFlags: [], gaps: [] })
    const out = await analyze({ problem: 'synthetic question' })
    expect(out.counts).toMatchObject({ analyzed: 1, withEvidence: 1, rejectedQuotes: 1 })
    expect(out.articles[0].quotes).toHaveLength(1)
    expect(out.articles[0]).not.toHaveProperty('pubTypes')
    expect(out.synthesis.summary.map((s) => s.text)).toEqual(['cited'])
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

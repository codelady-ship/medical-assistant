import { describe, expect, it, vi } from 'vitest'
import { CoreApi, fromApi, toApi, type ApiSession } from './api'

const api: ApiSession = {
  id: 's1', patientId: 'p1', date: '2026-12-01', preWeightKg: 64.2, postWeightKg: 62, weightChangeKg: 2.2,
  preSystolic: 145, preDiastolic: 88, postSystolic: 128, postDiastolic: 79, prePulse: 76, postPulse: 72,
  measuredFluidRemovalMl: null, durationMin: 240, symptoms: [], notes: null, source: 'PATIENT', verification: 'UNVERIFIED', version: 0,
}

describe('core API mapping', () => {
  it('never turns weight change into fluid removal', () => {
    expect(fromApi(api).ufLiters).toBeUndefined()
    expect(fromApi({ ...api, measuredFluidRemovalMl: 1900 }).ufLiters).toBe(1.9)
  })
  it('keeps source and review status', () => {
    expect(fromApi({ ...api, source: 'CLINIC', verification: 'CLINICIAN_CONFIRMED' })).toMatchObject({ source: 'CLINIC', verification: 'CLINICIAN_CONFIRMED' })
  })
  it('round-trips the entry fields and does not send source/verification', () => {
    const body = toApi({ ...fromApi(api), ufLiters: 2.1, feelsBad: true, note: 'x' })
    expect(body).toMatchObject({ preWeightKg: 64.2, postSystolic: 128, measuredFluidRemovalMl: 2100, symptoms: ['feels-unwell'], notes: 'x' })
    expect(body).not.toHaveProperty('source')
    expect(body).not.toHaveProperty('verification')
  })
})

describe('CoreApi client', () => {
  it('sends the bearer token, no FIN, and maps the list', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify([api]), { status: 200 }))
    const c = new CoreApi('https://core.example', () => 'tok', f as unknown as typeof fetch)
    const list = await c.sessions('p1', '2026-11-01')
    expect(list[0].weightBefore).toBe(64.2)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://core.example/api/v1/patients/p1/dialysis-sessions?from=2026-11-01')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('refuses to call without a session and surfaces problem details', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ detail: 'Systolic must be higher than diastolic (pre-dialysis)' }), { status: 400 }))
    await expect(new CoreApi('', () => null, f as unknown as typeof fetch).sessions('p1')).rejects.toThrow('not-signed-in')
    await expect(new CoreApi('', () => 't', f as unknown as typeof fetch).addSession('p1', fromApi(api)))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('Systolic') })
  })
})

describe('CoreApi default fetch', () => {
  it('calls the global fetch without binding it to CoreApi (no "Illegal invocation" in browsers)', async () => {
    const calls: unknown[] = []
    const strict = function (this: unknown, ...args: unknown[]) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
      calls.push(args[0])
      return Promise.resolve(new Response('[]', { status: 200 }))
    }
    vi.stubGlobal('fetch', strict)
    const api = new CoreApi('https://core.example', () => 't')
    await expect(api.sessions('p1')).resolves.toEqual([])
    expect(calls).toEqual(['https://core.example/api/v1/patients/p1/dialysis-sessions'])
    vi.unstubAllGlobals()
  })
})

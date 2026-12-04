export interface LabMeasurement {
  name: string
  value: string
  unit: string
  ref: string
}

export interface LabExtraction {
  kind: 'pdf'
  date: string
  source?: string
  items: LabMeasurement[]
  notes: string[]
}

export type EvidenceFile = LabExtraction | {
  kind: 'image'
  observations: string[]
  location: string
  qualityOk: boolean
  note: string
}

export async function readEvidenceFile(file: File, mime = file.type): Promise<EvidenceFile> {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Faylı oxumaq mümkün olmadı.'))
    reader.readAsDataURL(file)
  })
  const response = await fetch('/api/evidence/read-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, mime }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    const message = result?.error
    throw new Error(typeof message === 'string' ? message : 'Fayl emal edilmədi.')
  }
  if (result?.kind !== 'pdf' && result?.kind !== 'image') throw new Error('Fayl emal edilmədi.')
  return result
}

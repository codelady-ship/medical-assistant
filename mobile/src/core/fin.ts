/** FIN is an identifier, never a password. The app never stores it in plain text (only masked). */
export const FIN_RE = /^[0-9A-Z]{7}$/

export function normalizeFin(input: string): string {
  return input.trim().toUpperCase()
}

export function isValidFin(input: string): boolean {
  return FIN_RE.test(normalizeFin(input))
}

/** "5ABC123" → "5•••••3" */
export function maskFin(input: string): string {
  const f = normalizeFin(input)
  if (!FIN_RE.test(f)) throw new Error('invalid FIN')
  return f[0] + '•••••' + f[6]
}

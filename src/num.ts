/** Number fields keep the typed text and are converted only on save. Anything that is not a plain number gives NaN, never a different number. */
export const num = (text: string) => (/^-?\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : NaN)

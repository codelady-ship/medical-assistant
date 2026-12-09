/** "?link=1234-5678" → "12345678". Keeps digits only, max 8 (one-time web-version code). */
export const parseLinkCode = (search: string) => (new URLSearchParams(search).get('link') ?? '').replace(/\D/g, '').slice(0, 8)

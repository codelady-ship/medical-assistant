// #80 Deletion-request form (server/deletion.mjs). Off unless the server has storage, e-mail and an operator address.
import { post } from '../cloud'

export const KINDS = ['copy', 'recovery', 'pilot', 'unsure'] as const
export type DeletionKind = (typeof KINDS)[number]
export const deletionEnabled = () => post<{ enabled: boolean }>('/api/deletion/status', {}).then((r) => r.enabled, () => false)
export const requestDeletion = async (kind: DeletionKind, email: string) => (await post<{ ref: string }>('/api/deletion/request', { kind, email })).ref

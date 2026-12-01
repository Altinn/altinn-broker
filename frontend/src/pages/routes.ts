export const PageRoutes = {
  fileTransfers: '/file-transfers',
  services: '/file-transfers/services',
  serviceDetail: '/file-transfers/services/:serviceId',
  newFileTransfer: '/file-transfers/services/:serviceId/new',
  drafts: '/file-transfers/drafts',
  active: '/file-transfers/active',
  activeDetail: '/file-transfers/active/:transferId',
  historical: '/file-transfers/historical',
  historicalDetail: '/file-transfers/historical/:transferId',
} as const

export function servicePath(serviceId: string) {
  return `/file-transfers/services/${serviceId}`
}

export function newFileTransferPath(serviceId: string) {
  return `/file-transfers/services/${serviceId}/new`
}

export function activeTransferPath(transferId: string) {
  return `/file-transfers/active/${transferId}`
}

/** The new transfer page's query parameter naming a transfer whose stopped upload it continues. */
export const RESUME_PARAM = 'resume'

export function resumeUploadPath(serviceId: string, transferId: string) {
  return `${newFileTransferPath(serviceId)}?${RESUME_PARAM}=${encodeURIComponent(transferId)}`
}

/**
 * Router state naming the page a link was followed from, so the page it opens can lead back there.
 * Arbeidsflate keeps the origin of a navigation the same way.
 */
export function fromViewState(path: string) {
  return { fromView: path }
}

/** The page named by fromViewState, or undefined when the page was reached another way. */
export function fromView(state: unknown): string | undefined {
  const origin = typeof state === 'object' && state !== null ? (state as { fromView?: unknown }).fromView : undefined
  return typeof origin === 'string' ? origin : undefined
}

export function historicalTransferPath(transferId: string) {
  return `/file-transfers/historical/${transferId}`
}

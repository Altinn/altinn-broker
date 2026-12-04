import type { TFunction } from 'i18next'
import type { RecipientDownloadDetail } from '../api/fileTransferDetail'
import type { RecipientStatusTag } from '../components/FileTransfersPages/RecipientStatusList'
import { formatDateTime } from './dateTimeHelper'

/** Only a confirmation says the recipient received the file; a started download may never have finished. */
export function getDownloadStatusTag(download: RecipientDownloadDetail, t: TFunction): RecipientStatusTag {
  switch (download.status) {
    case 'DownloadConfirmed':
      return { label: t('page.detail.downloaded'), color: 'success' }
    case 'DownloadStarted':
      return { label: t('page.detail.download_started'), color: 'warning' }
    case 'Initialized':
      return { label: t('page.detail.not_downloaded'), color: 'neutral' }
  }
}

export function formatDownloadConfirmedTime(download: RecipientDownloadDetail, t: TFunction): string | undefined {
  const time = download.status === 'DownloadConfirmed' ? formatDateTime(download.confirmedAt) : undefined
  return time ? t('page.detail.downloaded_at', { time }) : undefined
}

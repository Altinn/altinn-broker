import { Heading, List } from '@altinn/altinn-components'
import { useTranslation } from 'react-i18next'
import { DetailField } from '../DetailField'
import { formatOrganizationDisplay } from '../../helpers/orgIdentifierHelper'
// import { i18n } from '../../i18n/config'
import type { FileTransferDetails } from '../../api/fileTransferDetail'
import { formatDateTime } from '../../helpers/dateTimeHelper'

/** A missing checksum means Broker is still calculating it after upload. */
// function formatChecksum(checksum: string | null | undefined, algorithm: string | null | undefined): string {
//   const value = checksum?.trim()
//   if (!value) {
//     return i18n.t('page.detail.processing')
//   }
//
//   return algorithm ? `${algorithm}: ${value}` : value
// }

type FileTransferDetailListProps = {
  transferDetails: FileTransferDetails
  /** The header shows the deadline while it applies. Otherwise it is listed here. */
  deadlineInHeader: boolean
}

/** The "Detaljer" section: what is left once the header has shown the file, its status and who it goes between. */
export function FileTransferDetailList({ transferDetails, deadlineInHeader }: FileTransferDetailListProps) {
  const { t } = useTranslation()
  const ownDownload = transferDetails.isSender
    ? undefined
    : transferDetails.recipients?.find(({ download }) => download)?.download
  const service = [
    transferDetails.resourceName,
    transferDetails.serviceOwner && t('page.common.owned_by', { name: transferDetails.serviceOwner }),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <section className="transfer-section">
      <Heading as="h2" size="lg">
        {t('page.detail.details')}
      </Heading>
      <List size="sm" className="data-list">
        <DetailField label={t('page.service.title')} value={service} />
        <DetailField
          label={t('page.common.sender')}
          value={transferDetails.sender && formatOrganizationDisplay(transferDetails.senderName ?? transferDetails.sender, transferDetails.sender)}
        />
        <DetailField label={t('page.detail.transfer_id')} value={transferDetails.fileTransferId} />
        <DetailField label={t('page.detail.created')} value={formatDateTime(transferDetails.created)} />
        <DetailField label={t('page.detail.uploaded')} value={formatDateTime(transferDetails.published)} />
        {!deadlineInHeader && (
          <DetailField label={t('page.detail.deadline')} value={formatDateTime(transferDetails.expirationTime)} />
        )}
        {ownDownload?.confirmedAt && (
          <DetailField label={t('page.detail.download_confirmed')} value={formatDateTime(ownDownload.confirmedAt)} />
        )}
        {/* Checksum hidden for now; restore by uncommenting.
        <DetailField label={t('page.detail.checksum')} value={formatChecksum(transferDetails.checksum, transferDetails.checksumAlgorithm)} />
        */}
      </List>
    </section>
  )
}

/** The sender's own key-value pairs on the transfer, one row each like the details. Left out when there are none. */
export function FileTransferMetadataList({ propertyList }: { propertyList?: Record<string, string> }) {
  const { t } = useTranslation()
  const entries = Object.entries(propertyList ?? {})
  if (entries.length === 0) {
    return null
  }

  return (
    <section className="transfer-section">
      <Heading as="h2" size="lg">
        {t('page.detail.metadata')}
      </Heading>
      <List size="sm" className="data-list">
        {entries.map(([key, value]) => (
          <DetailField key={key} label={key} value={value} />
        ))}
      </List>
    </section>
  )
}

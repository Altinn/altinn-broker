import {
  Byline,
  DialogMetadata,
  Heading,
  Metadata,
  Typography,
  type MetaListItemProps,
} from '@altinn/altinn-components'
import { FileIcon, ShieldCheckmarkIcon, ShieldIcon } from '@navikt/aksel-icons'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { FileTransferDetails, RecipientDetail } from '../../api/fileTransferDetail'
import { getDeadlineProps } from '../../helpers/deadlineHelper'
import { formatFileSize } from '../../helpers/fileSizeHelper'
import { getFileTransferDetailStatus } from '../../helpers/fileTransferStatusHelper'
import { OtherRecipients } from './OtherRecipients'
import './FileTransferHeader.css'

type FileTransferHeaderProps = {
  transferDetails: FileTransferDetails
  /** Shows the download deadline. Only meant for a transfer that can still be downloaded. */
  showDeadline: boolean
}

export function FileTransferHeader({ transferDetails, showDeadline }: FileTransferHeaderProps) {
  const { t } = useTranslation()
  const status = getFileTransferDetailStatus(transferDetails)
  const deadline =
    showDeadline && transferDetails.expirationTime
      ? getDeadlineProps(transferDetails.expirationTime, status?.status.value !== 'requires-attention')
      : undefined
  const sender = transferDetails.senderName ?? transferDetails.sender
  const recipients = transferDetails.recipients ?? []
  const recipientsListedBelow = transferDetails.isSender && recipients.length > 1
  const namedRecipient = (transferDetails.isSender ? undefined : recipients.find(({ download }) => download)) ?? recipients[0]
  const recipientText = recipientsListedBelow
    ? t('page.detail.recipient_count', { count: recipients.length })
    : namedRecipient && getRecipientName(namedRecipient)
  const otherRecipients = recipientsListedBelow
    ? []
    : recipients.filter((entry) => entry !== namedRecipient).map(getRecipientName)
  const virusScan = getVirusScanItem(transferDetails, t)

  return (
    <header className="transfer-header">
      <Heading as="h1" size="xl" className="transfer-header__title">
        <FileIcon aria-hidden className="transfer-header__icon" />
        <span>{transferDetails.fileName ?? transferDetails.fileTransferId}</span>
      </Heading>
      <Metadata items={[{ label: formatFileSize(transferDetails.fileTransferSize) }, ...(virusScan ? [virusScan] : [])]} />
      <DialogMetadata status={status?.status} extendedStatusLabel={status?.extendedStatusLabel} dueAt={deadline} />
      {sender && (
        <Byline size="xs" avatar={{ name: sender, type: 'company' }}>
          <strong>{sender}</strong>
          {recipientText && `${t('page.detail.to')} ${recipientText}`}
          <OtherRecipients names={otherRecipients} />
        </Byline>
      )}
      {transferDetails.sendersFileTransferReference && (
        <Typography size="xs" variant="subtle">
          {t('page.common.reference')}: {transferDetails.sendersFileTransferReference}
        </Typography>
      )}
    </header>
  )
}

function getRecipientName(entry: RecipientDetail): string {
  return entry.recipientName ?? entry.recipient
}

/**
 * `useVirusScan` only says the file is to be scanned. Broker publishes such a file once the scan finds nothing,
 * so being published is what shows it came back clean. Ended before that, the status already says what happened.
 */
function getVirusScanItem(transferDetails: FileTransferDetails, t: TFunction): MetaListItemProps | undefined {
  if (!transferDetails.useVirusScan) {
    return { label: t('page.detail.virus_not_scanned'), icon: ShieldIcon }
  }
  if (transferDetails.published) {
    return { label: t('page.detail.virus_scanned'), icon: ShieldCheckmarkIcon }
  }
  if (transferDetails.status === 'Cancelled' || transferDetails.status === 'Purged' || transferDetails.status === 'Failed') {
    return undefined
  }
  return { label: t('page.detail.virus_scan_pending'), icon: ShieldIcon }
}

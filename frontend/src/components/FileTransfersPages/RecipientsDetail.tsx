import { Heading } from '@altinn/altinn-components'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { FileTransferDetails, RecipientDetail } from '../../api/fileTransferDetail'
import { formatDownloadConfirmedTime, getDownloadStatusTag } from '../../helpers/downloadStatusHelper'
import {
  formatCustomRecipientCount,
  formatNotificationSentTime,
  formatReminderStatus,
  getNotificationStatusTag,
} from '../../helpers/notificationStatusHelper'
import { RecipientStatusList, type RecipientStatus, type RecipientStatusTag } from './RecipientStatusList'

type RecipientsDetailProps = {
  transferDetails: FileTransferDetails
}

/**
 * The sender's "Mottakere" section: a row per recipient with a notification and a download tag, which opens to
 * show more details like when the download confirm action happened.
 */
export function RecipientsDetail({ transferDetails }: RecipientsDetailProps) {
  const { t } = useTranslation()
  const recipients = transferDetails.recipients ?? []
  const title = recipients.length > 1 ? `${t('page.common.recipients')} (${recipients.length})` : t('page.common.recipient')
  const isPublished = Boolean(transferDetails.published)

  return (
    <section className="transfer-section">
      <Heading as="h2" size="lg">
        {title}
      </Heading>
      <RecipientStatusList statuses={recipients.map((recipient) => getSenderView(recipient, isPublished, t))} />
    </section>
  )
}

function getSenderView(
  { recipient, recipientName, notification, download }: RecipientDetail,
  isPublished: boolean,
  t: TFunction,
): RecipientStatus {
  const tags: RecipientStatusTag[] = []
  const details: (string | undefined)[] = []
  if (notification) {
    tags.push(getNotificationStatusTag(notification, isPublished, t))
    details.push(
      formatNotificationSentTime(notification, t),
      notification.reminder ? formatReminderStatus(notification.reminder, t) : undefined,
      formatCustomRecipientCount(notification, t),
    )
  }
  if (download) {
    tags.push(getDownloadStatusTag(download, t))
    details.push(formatDownloadConfirmedTime(download, t))
  }
  return { recipient, recipientName, tags, details }
}

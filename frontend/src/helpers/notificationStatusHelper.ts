import type { TFunction } from 'i18next'
import type { NotificationReminderDetail, RecipientNotificationDetail } from '../api/fileTransferDetail'
import type { RecipientStatusTag } from '../components/FileTransfersPages/RecipientStatusList'
import { formatDateTime } from './dateTimeHelper'

/**
 * How far the notification to one recipient has come. A notification is only ordered once the file is published,
 * so a pending one on an unpublished transfer is simply waiting for the file.
 * ConditionNotMet means Broker told Altinn Notifications not to send it. That is either because the recipient has
 * confirmed the download, or because the file is no longer available (in practice: expired and purged), so the
 * recipient's own download status decides which one to show.
 */
export function getNotificationStatusDisplay(
  notification: RecipientNotificationDetail,
  isPublished: boolean,
  downloadConfirmed: boolean,
  t: TFunction,
): RecipientStatusTag {
  switch (notification.status) {
    case 'Pending':
      return isPublished
        ? { label: t('page.detail.notification_pending'), color: 'info' }
        : { label: t('page.detail.notification_pending_unpublished'), color: 'neutral' }
    case 'Ordered':
      return { label: t('page.detail.notification_ordered_not_confirmed'), color: 'info' }
    case 'Sent': {
      const sentTime = formatDateTime(notification.sentTime)
      return {
        label: sentTime ? t('page.detail.notification_sent_at', { time: sentTime }) : t('page.detail.notification_sent'),
        color: 'success',
      }
    }
    case 'Rejected':
    case 'NotDelivered':
      return { label: t('page.detail.notification_rejected'), color: 'danger' }
    case 'ConditionNotMet':
      return {
        label: downloadConfirmed
          ? t('page.detail.notification_condition_not_met')
          : t('page.detail.notification_condition_not_met_unavailable'),
        color: 'neutral',
      }
    case 'OrderUnconfirmed':
      return { label: t('page.detail.notification_order_unconfirmed'), color: 'warning' }
  }
}

export function formatReminderStatus(reminder: NotificationReminderDetail, downloadConfirmed: boolean, t: TFunction): string {
  const time = formatDateTime(reminder.time)
  switch (reminder.status) {
    case 'Pending':
    case 'Ordered':
      return time ? t('page.detail.reminder_scheduled_at', { time }) : t('page.detail.reminder_scheduled')
    case 'Sent':
      return time ? t('page.detail.reminder_sent_at', { time }) : t('page.detail.reminder_sent')
    case 'Rejected':
    case 'NotDelivered':
      return t('page.detail.reminder_rejected')
    case 'ConditionNotMet':
      return downloadConfirmed
        ? t('page.detail.reminder_condition_not_met')
        : t('page.detail.reminder_condition_not_met_unavailable')
    case 'OrderUnconfirmed':
      return t('page.detail.reminder_order_unconfirmed')
  }
}

export function formatCustomRecipientCount(notification: RecipientNotificationDetail, t: TFunction): string | undefined {
  const { customRecipientCount: count, customRecipientsNotifiedCount: notified } = notification
  if (count === 0) return undefined
  return t('page.detail.custom_recipients_notified', { notified, count })
}

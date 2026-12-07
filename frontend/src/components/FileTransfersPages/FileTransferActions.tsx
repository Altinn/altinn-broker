import { DialogActions, type DialogActionButtonProps } from '@altinn/altinn-components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'
import type { FileTransferDetails } from '../../api/fileTransferDetail'
import type { SelectedParty } from '../../parties/PartiesContext'
import { confirmFileTransferDownload } from '../../api/confirmFileTransferDownload'
import { getFileTransferDownloadUrl } from '../../api/downloadFileTransfer'

const REFRESH_AFTER_DOWNLOAD_START_DELAY_MS = 1500

type FileTransferActionsProps = {
  transferDetails: FileTransferDetails
  onBehalfOf?: SelectedParty
  onDownloadConfirmed?: () => void
  onDownloadStarted?: () => void
}

export function FileTransferActions({ transferDetails, onBehalfOf, onDownloadConfirmed, onDownloadStarted }: FileTransferActionsProps) {
  const { t } = useTranslation()
  const [isConfirming, setIsConfirming] = useState(false)

  const fileTransferId = transferDetails.fileTransferId
  const isRecipient = transferDetails.actorDownloadStatus != null
  const canConfirmDownload = transferDetails.actorDownloadStatus === 'DownloadStarted'
  const hasDownloaded = canConfirmDownload || transferDetails.actorDownloadStatus === 'DownloadConfirmed'

  async function handleConfirmDownload() {
    if (!fileTransferId) {
      return
    }
    setIsConfirming(true)
    try {
      await confirmFileTransferDownload(fileTransferId, onBehalfOf)
      onDownloadConfirmed?.()
    } catch (error) {
      console.error('Error confirming download:', error)
      // Confirming deletes the files, so the user has to know it did not go through.
      toast.error(t('page.detail.confirm_failed'))
    } finally {
      setIsConfirming(false)
    }
  }

  function handleStartDownloadClick() {
    // The browser handles the actual download navigation - don't preventDefault.
    // The backend records DownloadStarted before it streams any bytes, so a short
    // delay is enough to pick up the updated status on refetch.
    setTimeout(() => {
      onDownloadStarted?.()
    }, REFRESH_AFTER_DOWNLOAD_START_DELAY_MS)
  }

  const actions: DialogActionButtonProps[] = []
  if (isRecipient && fileTransferId) {
    actions.push({
      id: 'download',
      label: t('page.detail.start_download'),
      priority: hasDownloaded ? 'secondary' : 'primary',
      as: 'a',
      href: getFileTransferDownloadUrl(fileTransferId, onBehalfOf),
      onClick: handleStartDownloadClick,
    })
  }
  if (canConfirmDownload) {
    actions.push({
      id: 'confirm',
      label: t('page.detail.confirm_download'),
      priority: 'primary',
      disabled: isConfirming,
      onClick: () => void handleConfirmDownload(),
    })
  }

  return <DialogActions items={actions} />
}

import { useTranslation } from 'react-i18next'
import { Link, type LinkProps, useNavigate, useParams } from 'react-router-dom'
import { Button, ButtonIcon, ButtonLabel } from '@altinn/altinn-components'
import { useEffect, useRef, useState } from 'react'
import { FileTransferDetailList, FileTransferMetadataList } from './FileTransferDetailList'
import { FileTransferActions } from './FileTransferActions'
import { FileTransferHeader } from './FileTransferHeader'
import { RecipientsDetail } from './RecipientsDetail'
import './FileTransferDetailPage.css'
import { getFileTransferDetails, type FileTransferDetails } from '../../api/fileTransferDetail'
import { ApiError, redirectToLoginIfSessionEnded } from '../../api/client'
import { useParties } from '../../parties/PartiesContext'
import { SelectedPartyMessage } from '../../parties/SelectedPartyMessage'
import '../../pages/pages.css'
import { ArrowUndoIcon } from '@navikt/aksel-icons'

type FileTransferDetailPageProps = {
  backPath: string
  showActions?: boolean
}

export function FileTransferDetailPage({ backPath, showActions = false }: FileTransferDetailPageProps) {
  const { t } = useTranslation()
  const { transferId = '' } = useParams()
  const { selectedParty } = useParties()
  const navigate = useNavigate()
  const [transferDetails, setTransferDetails] = useState<FileTransferDetails | null>(null)
  const [loadError, setLoadError] = useState<'missing' | 'forbidden' | 'failed' | null>(null)
  const transferIdRef = useRef(transferId)
  transferIdRef.current = transferId
  const selectedPartyUuidRef = useRef(selectedParty?.partyUuid)
  selectedPartyUuidRef.current = selectedParty?.partyUuid
  const previousPartyUuidRef = useRef(selectedParty?.partyUuid)

  async function loadTransferDetails() {
    if (!selectedParty) {
      return
    }
    const requestedTransferId = transferId
    const requestedPartyUuidRef = selectedParty?.partyUuid
    try {
      const transferDetails = await getFileTransferDetails(requestedTransferId, selectedParty)
      if (transferIdRef.current === requestedTransferId && selectedPartyUuidRef.current === requestedPartyUuidRef) {
        setTransferDetails(transferDetails)
        setLoadError(null)
      }
    } catch (error) {
      console.error('Error fetching transfer details:', error)
      if (transferIdRef.current !== requestedTransferId || selectedPartyUuidRef.current !== requestedPartyUuidRef) {
        return
      }
      // 404 means the transfer is gone. 401/403 is a dead session, no access, or an unread /me.
      // Anything else is worth retrying.
      if (error instanceof ApiError && error.status === 404) {
        setLoadError('missing')
        return
      }
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        const sessionEnded = await redirectToLoginIfSessionEnded()
        if (sessionEnded || transferIdRef.current !== requestedTransferId || selectedPartyUuidRef.current !== requestedPartyUuidRef) {
          return
        }
        // Null means /me could not be read. That is not proof the user lacks access.
        setLoadError(sessionEnded === false ? 'forbidden' : 'failed')
        return
      }
      setLoadError('failed')
    }
  }

  useEffect(() => {
    const previousPartyUuid = previousPartyUuidRef.current
    previousPartyUuidRef.current = selectedParty?.partyUuid

    if (previousPartyUuid && selectedParty && previousPartyUuid !== selectedParty.partyUuid) {
      navigate(backPath)
      return
    }

    if (transferId && selectedParty) {
      void loadTransferDetails()
    }
  }, [transferId, selectedParty, backPath, navigate])

  if (!transferId) {
    return <p>{t('page.detail.none_selected')}</p>
  }

  if (!selectedParty) {
    return <SelectedPartyMessage loadingText={t('page.detail.loading_transfer')} />
  }

  if (loadError === 'missing') {
    return <p className="empty-state">{t('page.detail.missing')}</p>
  }

  if (loadError === 'forbidden') {
    return <p className="empty-state">{t('page.detail.no_access')}</p>
  }

  if (loadError === 'failed') {
    return (
      <p className="empty-state">{t('page.detail.failed')}</p>
    )
  }

  if (!transferDetails) {
    return <p>{t('page.detail.loading')}</p>
  }

  return (
    <div className="page">
      <article className="transfer-article">
        <nav className="transfer-article__back">
          <Button size="sm" variant="ghost" as={(props: LinkProps) => <Link {...props} to={backPath} />}>
            <ButtonIcon icon={ArrowUndoIcon} />
            <ButtonLabel>{t('page.common.back')}</ButtonLabel>
          </Button>
        </nav>

        <FileTransferHeader transferDetails={transferDetails} showDeadline={showActions} />

        {showActions && (
          <FileTransferActions
            transferDetails={transferDetails}
            onBehalfOf={selectedParty}
            onDownloadConfirmed={loadTransferDetails}
            onDownloadStarted={loadTransferDetails}
          />
        )}
        {transferDetails.isSender && <RecipientsDetail transferDetails={transferDetails} />}
        <FileTransferDetailList transferDetails={transferDetails} deadlineInHeader={showActions} />
        <FileTransferMetadataList propertyList={transferDetails.propertyList} />
      </article>
    </div>
  )
}

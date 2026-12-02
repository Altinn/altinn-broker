import { Button, Card, Heading, Paragraph, Tag } from '@digdir/designsystemet-react'
import { PlusIcon } from '@navikt/aksel-icons'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AuthorizedResource } from '../../api/resources'
import { fromViewState, newFileTransferPath, PageRoutes, servicePath } from '../../pages/routes'
// Same card as in the file transfer lists, so the styles are shared rather than copied.
import '../FileTransfersPages/FileTransferCard.css'
import './FileTransferServiceCard.css'

type FileTransferServiceCardProps = {
  service: AuthorizedResource
  /** The service owner is not provisioned, or its status is unknown, so the service cannot be opened. */
  locked?: boolean
}

/**
 * A formidlingstjeneste, tagged with what the selected party can do with it. The card opens the
 * service, and one the party can send with also offers to create a file transfer on it.
 */
export function FileTransferServiceCard({ service, locked = false }: FileTransferServiceCardProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const createId = useId()
  const name = service.name ?? service.resourceId
  const owner = service.serviceOwnerName
    ? t('page.common.owned_by', { name: service.serviceOwnerName })
    : t('page.common.unknown_owner')
  // Withheld when the service has no one to send to, as on the service detail page. The list only
  // knows when there can be none at all, so the form still has to say so in the cases it misses.
  const canCreate = service.canSend && !locked && service.canHaveRecipients !== false

  // A link cannot hold another link, so the card is not one itself. The title is the link, and Card
  // sends it the clicks that land anywhere else on the card but on the create link.
  return (
    <Card
      className={`file-transfer-card file-transfer-service-card${locked ? ' file-transfer-service-card--locked' : ''}`}
      data-clickdelegatefor={locked ? undefined : titleId}
    >
      <div className="file-transfer-service-card__main">
        <div className="file-transfer-card__content">
          <Heading level={2} data-size="xs" className="file-transfer-card__title">
            {locked ? (
              name
            ) : (
              <Link id={titleId} className="ds-focus" to={servicePath(service.resourceId)}>
                {name}
              </Link>
            )}
          </Heading>
          <Paragraph data-size="sm" className="file-transfer-card__party">
            {locked ? t('page.services.provision_pending_resource') : owner}
          </Paragraph>
        </div>
        <div className="file-transfer-service-card__aside">
          <div className="file-transfer-service-card__tags">
            {service.isOwned && (
              <Tag data-color="accent" data-size="sm">
                {t('page.services.service_owner')}
              </Tag>
            )}
            {service.canSend && (
              <Tag data-color="accent" data-size="sm">
                {t('page.services.can_send')}
              </Tag>
            )}
            {service.canReceive && (
              <Tag data-color="neutral" data-size="sm">
                {t('page.services.can_receive')}
              </Tag>
            )}
          </div>
          {canCreate && (
            // Named with the service as well, so the create links can be told apart when read out of context.
            <Button asChild variant="secondary" data-size="sm">
              <Link
                id={createId}
                aria-labelledby={`${createId} ${titleId}`}
                to={newFileTransferPath(service.resourceId)}
                state={fromViewState(PageRoutes.services)}
              >
                <PlusIcon aria-hidden />
                {t('page.service.create')}
              </Link>
            </Button>
          )}
        </div>
      </div>
      <span className="file-transfer-card__chevron" aria-hidden="true">
        ›
      </span>
    </Card>
  )
}

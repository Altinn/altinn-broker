import { Heading } from '@altinn/altinn-components'
import { Details, Paragraph, Tag } from '@digdir/designsystemet-react'
import { formatOrganizationDisplay } from '../../helpers/orgIdentifierHelper'
import './RecipientStatusList.css'

export type RecipientStatusTag = {
  label: string
  color: 'success' | 'danger' | 'warning' | 'info' | 'neutral'
}

export type RecipientStatus = {
  recipient: string
  recipientName?: string
  tags?: RecipientStatusTag[]
  details?: (string | undefined)[]
}

/** One row per recipient with its tags. A row with details opens to show them. */
export function RecipientStatusList({ statuses }: { statuses: RecipientStatus[] }) {
  return (
    <ul className="recipient-row-list" data-size="sm">
      {statuses.map((status) => (
        <li key={status.recipient}>
          <RecipientRow {...status} />
        </li>
      ))}
    </ul>
  )
}

function RecipientRow({ recipient, recipientName, tags = [], details = [] }: RecipientStatus) {
  const detailLines = details.filter((detail): detail is string => Boolean(detail))
  const summary = (
    <span className="recipient-row__summary">
      <Heading as="span" size="sm" variant="default" className="recipient-row__name">
        {formatOrganizationDisplay(recipientName ?? recipient, recipient)}
      </Heading>
      {tags.length > 0 && (
        <span className="recipient-row__tags">
          {tags.map((tag) => (
            <Tag key={tag.label} data-color={tag.color} data-size="sm">
              {tag.label}
            </Tag>
          ))}
        </span>
      )}
    </span>
  )

  if (detailLines.length === 0) {
    return <div className="recipient-row__static">{summary}</div>
  }

  return (
    <Details>
      <Details.Summary>{summary}</Details.Summary>
      <Details.Content className="recipient-row__details">
        {detailLines.map((line) => (
          <Paragraph key={line} data-size="sm">
            {line}
          </Paragraph>
        ))}
      </Details.Content>
    </Details>
  )
}

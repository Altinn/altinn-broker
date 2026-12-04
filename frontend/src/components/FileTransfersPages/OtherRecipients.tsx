import { Tooltip } from '@altinn/altinn-components'
import { useTranslation } from 'react-i18next'
import './OtherRecipients.css'

/** "(+3 andre)" after the recipient named on a transfer, naming the others on hover or focus. */
export function OtherRecipients({ names }: { names: string[] }) {
  const { t } = useTranslation()
  if (names.length === 0) {
    return null
  }

  return (
    <Tooltip content={names.join('\n')}>
      <span className="other-recipients" tabIndex={0}>
        {names.length === 1
          ? t('page.list.other_one', { count: names.length })
          : t('page.list.other_many', { count: names.length })}
      </span>
    </Tooltip>
  )
}

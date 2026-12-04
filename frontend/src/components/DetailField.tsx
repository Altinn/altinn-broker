import { SettingsItem } from '@altinn/altinn-components'
import { useTranslation } from 'react-i18next'
import './DetailField.css'

type DetailFieldProps = {
  label: string
  value: string | null | undefined
}

export function DetailField({ label, value }: DetailFieldProps) {
  const { t } = useTranslation()
  return <SettingsItem id={label} title={label} value={value || t('page.common.not_set')} />
}

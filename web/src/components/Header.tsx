import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

export function Header() {
  const { t, i18n } = useTranslation()
  return (
    <header className="header">
      <div className="header-content">
        <h1>{t('app.title')}</h1>
        <span className="subtitle">{t('app.subtitle')}</span>
      </div>
      <div className="header-links">
        <select
          className="language-select"
          aria-label={t('header.language')}
          value={i18n.resolvedLanguage}
          onChange={e => i18n.changeLanguage(e.target.value)}
        >
          {LANGUAGES.map(({ code, label }) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <span className="version">v{__APP_VERSION__}</span>
      </div>
    </header>
  )
}

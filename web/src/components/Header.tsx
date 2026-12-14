import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'
import { buildVersion } from '../utils/version'

export function Header() {
  const { t, i18n } = useTranslation()
  const version = buildVersion(__GIT_HASH__, __GIT_TIMESTAMP__)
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
        <span className="version">
          {version ? (
            <a href={version.url} target="_blank" rel="noopener noreferrer" title={t('header.commit')}>
              {version.text}
            </a>
          ) : (
            t('header.devBuild')
          )}
        </span>
      </div>
    </header>
  )
}

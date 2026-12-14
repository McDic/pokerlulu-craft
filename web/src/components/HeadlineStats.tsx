/**
 * The headline numbers.
 *
 * The first row is rebuilt from hand histories only, and says how many of all known hands that
 * covers. The second row is Pokerlulu's own figure — over every hand it listed, and over just the
 * hands that were also rebuilt — so the two can be compared like for like. They should agree
 * hand for hand; when they do not, the import report lists the hands that differ.
 */

import { useTranslation } from 'react-i18next'
import type { Headline } from '../analysis/heroResults'

export function HeadlineStats({ stats }: { stats: Headline }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const int = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 })
  const dec = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 })
  const signed = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: 'exceptZero',
  })
  const signedInt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  // Chip totals run to twelve digits: the card shows them compact, the line beneath in full.
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 2 })
  const signedCompact = new Intl.NumberFormat(lang, {
    notation: 'compact',
    maximumFractionDigits: 2,
    signDisplay: 'exceptZero',
  })
  const date = (ms: number | null) => (ms === null ? '—' : new Date(ms).toLocaleDateString(lang))
  const tone = (v: number) => (v > 0 ? 'positive' : v < 0 ? 'negative' : '')

  const stakes = stats.stakes.map(s => `${compact.format(s.sb)}/${compact.format(s.bb)}`).join(', ')
  const { reference, overlap } = stats
  const rebuilt = stats.hands > 0

  return (
    <section className="panel">
      <h2>{t('headline.title')}</h2>
      <h3 className="stat-group">{t('headline.rebuilt')}</h3>
      <div className="stat-grid">
        <Card
          label={t('headline.hands')}
          value={int.format(stats.hands)}
          sub={t('headline.handsSub', {
            total: int.format(stats.totalHands),
            share: pct.format(stats.totalHands > 0 ? stats.hands / stats.totalHands : 0),
          })}
        />
        {rebuilt && (
          <>
            <Card label={t('headline.period')} value={`${date(stats.firstAt)} – ${date(stats.lastAt)}`}
              sub={t('headline.tablesSub', { tables: int.format(stats.tables), stakes })} small />
            <Card label={t('headline.net')} value={signedCompact.format(stats.netChips)} tone={tone(stats.netChips)}
              exact={signedInt.format(stats.netChips)} sub={`${signed.format(stats.netBb)} ${t('unit.bb')}`} />
            <Card label={t('headline.bb100')} value={signed.format(stats.bb100)} tone={tone(stats.bb100)}
              sub={t('headline.bb100Sub')} />
            <Card label={t('headline.rake')} value={compact.format(stats.rakeChips)}
              exact={int.format(stats.rakeChips)} sub={t('headline.rakeSub', {
                bb: dec.format(stats.rakeBb),
                bb100: dec.format(stats.hands > 0 ? (stats.rakeBb / stats.hands) * 100 : 0),
              })} />
            <Card label={t('headline.bb100BeforeRake')} value={signed.format(stats.bb100BeforeRake)}
              tone={tone(stats.bb100BeforeRake)} sub={t('headline.bb100BeforeRakeSub')} />
          </>
        )}
      </div>

      {reference && (
        <>
          <h3 className="stat-group">{t('headline.reference')}</h3>
          <div className="stat-grid">
            <Card
              label={t('headline.referenceAll', { hands: int.format(reference.hands) })}
              value={signedCompact.format(reference.chips)}
              exact={signedInt.format(reference.chips)}
              tone={tone(reference.chips)}
              sub={t('headline.referenceSub', {
                bb: signed.format(reference.bb),
                bb100: signed.format(reference.bb100),
              })}
            />
            {overlap && (
              <Card
                label={t('headline.overlap', { hands: int.format(overlap.hands) })}
                value={signedCompact.format(overlap.pokerluluChips)}
                exact={signedInt.format(overlap.pokerluluChips)}
                tone={tone(overlap.pokerluluChips)}
                sub={t('headline.overlapSub', {
                  ours: signedInt.format(overlap.oursChips),
                  diff: signedInt.format(overlap.pokerluluChips - overlap.oursChips),
                  mismatched: int.format(overlap.mismatchedHands),
                })}
              />
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Card({
  label,
  value,
  exact,
  sub,
  tone = '',
  small = false,
}: {
  label: string
  value: string
  /** The value in full, under a compact one. */
  exact?: string
  sub?: string
  tone?: string
  small?: boolean
}) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${tone} ${small ? 'small' : ''}`}>{value}</div>
      {exact && exact !== value && <div className="stat-exact">{exact}</div>}
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

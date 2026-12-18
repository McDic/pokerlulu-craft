/**
 * The headline numbers, every one rebuilt from hand histories.
 *
 * The jackpot gets cards of its own once there is any: its fee is a cost like rake (already taken
 * out of net), and its payouts are a prize kept out of net and bb/100 (see analysis/heroResults.ts).
 */

import { useTranslation } from 'react-i18next'
import type { Headline } from '../analysis/heroResults'

/** `leftOut`: hands left out for safety (see importer/dataset.ts), said on the hands card. */
export function HeadlineStats({ stats, leftOut }: { stats: Headline; leftOut: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const int = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 })
  const dec = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
  const per100 = (bb: number) => dec.format(stats.hands > 0 ? (bb / stats.hands) * 100 : 0)

  const stakes = stats.stakes.map(s => `${compact.format(s.sb)}/${compact.format(s.bb)}`).join(', ')

  return (
    <section className="panel">
      <h2>{t('headline.title')}</h2>
      <div className="stat-grid">
        <Card label={t('headline.hands')} value={int.format(stats.hands)} subTone="warn"
          sub={leftOut > 0 ? t('headline.handsLeftOut', { hands: int.format(leftOut) }) : undefined} />
        <Card label={t('headline.period')} value={`${date(stats.firstAt)} – ${date(stats.lastAt)}`}
          sub={t('headline.sessionsSub', { sessions: int.format(stats.sessions), stakes })} small />
        <Card label={t('headline.net')} value={signedCompact.format(stats.netChips)} tone={tone(stats.netChips)}
          exact={signedInt.format(stats.netChips)} sub={`${signed.format(stats.netBb)} ${t('unit.bb')}`} />
        <Card label={t('headline.bb100')} value={signed.format(stats.bb100)} tone={tone(stats.bb100)}
          sub={t('headline.bb100Sub')} />
        <Card label={t('headline.rake')} value={compact.format(stats.rakeChips)}
          exact={int.format(stats.rakeChips)}
          sub={t('headline.rakeSub', { bb: dec.format(stats.rakeBb), bb100: per100(stats.rakeBb) })} />
        <Card label={t('headline.bb100BeforeRake')} value={signed.format(stats.bb100BeforeRake)}
          tone={tone(stats.bb100BeforeRake)} sub={t('headline.bb100BeforeRakeSub')} />
        {(stats.jackpotFeeChips > 0 || stats.jackpots > 0) && (
          <>
            <Card label={t('headline.jackpotFee')} value={compact.format(stats.jackpotFeeChips)}
              exact={int.format(stats.jackpotFeeChips)}
              sub={t('headline.jackpotFeeSub', { bb: dec.format(stats.jackpotFeeBb), bb100: per100(stats.jackpotFeeBb) })} />
            <Card label={t('headline.jackpot')} value={compact.format(stats.jackpotChips)}
              exact={int.format(stats.jackpotChips)} tone={tone(stats.jackpotChips)}
              sub={t('headline.jackpotSub', { wins: int.format(stats.jackpots), bb: dec.format(stats.jackpotBb) })} />
          </>
        )}
      </div>
    </section>
  )
}

function Card({
  label,
  value,
  exact,
  sub,
  tone = '',
  subTone = '',
  small = false,
}: {
  label: string
  value: string
  /** The value in full, under a compact one. */
  exact?: string
  sub?: string
  tone?: string
  subTone?: string
  small?: boolean
}) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${tone} ${small ? 'small' : ''}`}>{value}</div>
      {exact && exact !== value && <div className="stat-exact">{exact}</div>}
      {sub && <div className={`stat-sub ${subTone}`}>{sub}</div>}
    </div>
  )
}

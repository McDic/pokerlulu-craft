/** A row of mutually exclusive buttons: the chart controls. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  name,
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  name: (option: T) => string
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option}
          type="button"
          className={value === option ? 'active' : ''}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {name(option)}
        </button>
      ))}
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'

type CityOpt = { slug: string; label: string }

type Props = {
  cities: CityOpt[]
}

/** Hero primary CTA: ville (Pops) + Voir les Pops */
export function LandingSearch({ cities }: Props) {
  const options = useMemo(() => {
    const cleaned = cities
      .map((c) => ({
        slug: String(c.slug || '')
          .toLowerCase()
          .trim(),
        label: String(c.label || '').trim(),
      }))
      .filter((c) => c.slug && c.label)
    if (cleaned.length) return cleaned
    return [{ slug: 'paris', label: 'Paris' }]
  }, [cities])

  const [city, setCity] = useState(options[0]?.slug || 'paris')

  const selectValue =
    options.find((c) => c.slug === city)?.slug || options[0]?.slug || 'paris'

  return (
    <form
      className="flex w-full max-w-lg flex-col gap-3 sm:flex-row sm:items-stretch"
      onSubmit={(e) => {
        e.preventDefault()
        const slug = (city || selectValue || 'paris').toLowerCase()
        window.location.href = `/pop/${encodeURIComponent(slug)}`
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col justify-center rounded-2xl border border-line bg-white px-4 py-3 shadow-soft">
        <span className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
          Je suis à
        </span>
        <select
          value={selectValue}
          onChange={(e) => setCity(e.target.value)}
          className="mt-0.5 w-full border-0 bg-transparent p-0 text-sm font-extrabold text-ink outline-none"
          aria-label="Ville"
        >
          {options.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="wp-cta-ink shrink-0 sm:px-7">
        Voir les Pops
      </button>
    </form>
  )
}

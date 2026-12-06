'use client'

import { useState } from 'react'
import { sanitizeUserFacingText } from '@waypop/shared'
import { WpPopCard } from '@/components/ui/WpPopCard'

const PREVIEW = 6

type PopRow = {
  id: string
  slug?: string | null
  title: string
  subtitle?: string | null
  cover_image?: string | null
}

type Props = {
  city: string
  cityLabel: string
  items: PopRow[]
}

export function CityPopGrid({ city, cityLabel, items }: Props) {
  const [expanded, setExpanded] = useState(false)
  const visible =
    expanded || items.length <= PREVIEW ? items : items.slice(0, PREVIEW)
  const hidden = items.length - visible.length

  return (
    <div className="space-y-6">
      <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((it) => (
          <li key={it.id}>
            <WpPopCard
              href={`/pop/${city}/${encodeURIComponent(it.slug || it.id)}`}
              title={sanitizeUserFacingText(it.title) || it.title}
              subtitle={
                it.subtitle ? sanitizeUserFacingText(it.subtitle) : null
              }
              image={it.cover_image}
              citySlug={city}
              fallbackLabel={cityLabel}
            />
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-ink shadow-sm hover:border-primary-600/40"
          >
            Voir plus ({hidden})
          </button>
        </div>
      ) : null}
    </div>
  )
}

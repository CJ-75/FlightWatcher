/** Pin glyph aspect (width / height) after tight crop. */
const GLYPH_ASPECT = 0.83

/** Icon height ≈ 1.5× text — matches brand logo proportions. */
export const BRAND_SIZES = {
  sm: { icon: 18, text: 'text-xs font-extrabold tracking-tight' },
  md: { icon: 26, text: 'text-[17px] font-extrabold tracking-tight' },
  lg: { icon: 34, text: 'text-[22px] sm:text-2xl font-extrabold tracking-tight' },
  xl: { icon: 44, text: 'text-[28px] sm:text-3xl font-extrabold tracking-tight' },
} as const

export type BrandSize = keyof typeof BRAND_SIZES

/** WayPop mark — cropped pin by default (headers); `app` = store icon square. */
export function BrandMark({
  size = 32,
  className = '',
  alt = '',
  tone = 'color',
  variant = 'glyph',
}: {
  size?: number
  className?: string
  alt?: string
  /** `white` = monochrome pin for dark backgrounds. */
  tone?: 'color' | 'white'
  /** `glyph` = cropped pin; `app` = rounded orange app icon. */
  variant?: 'glyph' | 'app'
}) {
  const isApp = variant === 'app' && tone === 'color'
  const src = tone === 'white'
    ? '/brand/waypop-icon-white.png'
    : isApp
      ? '/brand/waypop-icon.png'
      : '/brand/waypop-glyph.png'
  const height = size
  const width = isApp ? size : Math.round(size * GLYPH_ASPECT)
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      decoding="async"
      style={{
        width,
        height,
        borderRadius: isApp ? Math.round(size * 0.28) : 0,
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain',
      }}
    />
  )
}

/** Single wordmark: cropped pin + waypop (Sora, orange o). */
export function BrandWordmark({
  size = 'md',
  className = '',
  textClassName,
  tone = 'color',
}: {
  size?: BrandSize
  className?: string
  /** Override type classes — prefer `size` presets. */
  textClassName?: string
  tone?: 'color' | 'white'
}) {
  const s = BRAND_SIZES[size]
  const ink = tone === 'white' ? 'text-white' : 'text-ink'
  const o = tone === 'white' ? 'text-white' : 'text-accent'
  const type = textClassName ?? `${s.text} ${ink}`
  return (
    <span className={`inline-flex items-center gap-1 min-w-0 ${className}`}>
      <BrandMark size={s.icon} tone={tone} variant="glyph" />
      <span className={type}>
        wayp<span className={o}>o</span>p
      </span>
    </span>
  )
}

/** Public CDN URL for OG / edge ImageResponse (app icon square). */
export const WAYPOP_ICON_CDN =
  'https://iowibrvboqcgknfznfvt.supabase.co/storage/v1/object/public/media/brand/waypop-icon.png'

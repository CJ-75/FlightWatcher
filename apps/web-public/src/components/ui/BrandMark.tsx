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
  const src =
    tone === 'white'
      ? '/brand/waypop-icon-white.png'
      : variant === 'app'
        ? '/brand/waypop-icon.png'
        : '/brand/waypop-glyph.png'
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={className}
      decoding="async"
      style={{
        width: size,
        height: size,
        borderRadius: variant === 'app' && tone === 'color' ? Math.round(size * 0.28) : 0,
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain',
      }}
    />
  )
}

/** Single wordmark: cropped pin + WayPop (black, orange o). */
export function BrandWordmark({
  iconSize = 28,
  className = '',
  textClassName = 'text-xl font-extrabold tracking-tight text-ink',
}: {
  iconSize?: number
  className?: string
  textClassName?: string
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <BrandMark size={iconSize} variant="glyph" />
      <span className={textClassName}>
        WayP<span className="text-accent">o</span>p
      </span>
    </span>
  )
}

/** Public CDN URL for OG / edge ImageResponse (app icon square). */
export const WAYPOP_ICON_CDN =
  'https://iowibrvboqcgknfznfvt.supabase.co/storage/v1/object/public/media/brand/waypop-icon.png'

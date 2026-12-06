/** WayPop app icon — local public brand asset. */
export function BrandMark({
  size = 32,
  className = '',
  alt = '',
}: {
  size?: number
  className?: string
  alt?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/waypop-icon.png"
      alt={alt}
      width={size}
      height={size}
      className={className}
      decoding="async"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        display: 'block',
        flexShrink: 0,
      }}
    />
  )
}

/** Public CDN URL for OG / edge ImageResponse. */
export const WAYPOP_ICON_CDN =
  'https://iowibrvboqcgknfznfvt.supabase.co/storage/v1/object/public/media/brand/waypop-icon.png'

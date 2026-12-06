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

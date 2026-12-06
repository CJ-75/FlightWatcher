import type { CSSProperties, ImgHTMLAttributes } from 'react'

type Props = ImgHTMLAttributes<HTMLImageElement> & {
  src: string | { src: string }
  alt: string
  fill?: boolean
  priority?: boolean
  sizes?: string
  width?: number | string
  height?: number | string
}

/** Vite shim — plain img for landing preview. */
export default function Image({
  src,
  alt,
  fill,
  className,
  style,
  width,
  height,
  priority,
  ...rest
}: Props) {
  const url = typeof src === 'string' ? src : src?.src
  if (!url) return null
  if (fill) {
    const fillStyle: CSSProperties = {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      ...style,
    }
    return (
      <img
        src={url}
        alt={alt}
        className={className}
        style={fillStyle}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        {...rest}
      />
    )
  }
  return (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      className={className}
      style={style}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      {...rest}
    />
  )
}

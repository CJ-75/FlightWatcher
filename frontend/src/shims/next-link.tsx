import type { AnchorHTMLAttributes, ReactNode } from 'react'

/** Vite shim — landing preview outside Next. */
export default function Link({
  href = '#',
  children,
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href?: string
  children?: ReactNode
  replace?: boolean
  prefetch?: boolean
  scroll?: boolean
}) {
  return (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  )
}

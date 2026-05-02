'use client'

import Link from 'next/link'
import Image from 'next/image'

interface SiteLogoProps {
  href?: string
  className?: string
  src?: string
  alt?: string
  priority?: boolean
}

export function SiteLogo({
  href = '/',
  className = '',
  src = '/logo.png',
  alt = 'CVO',
  priority = false,
}: SiteLogoProps) {
  return (
    <Link href={href} className={`inline-flex items-center ${className}`} aria-label="CVO home">
      <span
        className="relative block"
        style={{
          width: 'clamp(112px, 28vw, 160px)',
          height: '52px',
        }}
      >
        <Image
          src={src}
          alt={alt}
          fill
          priority={priority}
          sizes="(max-width: 640px) 112px, 160px"
          className="object-contain object-left"
        />
      </span>
    </Link>
  )
}

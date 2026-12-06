import { ImageResponse } from 'next/og'
import { WAYPOP_ICON_CDN } from '@/components/ui/BrandMark'

export const runtime = 'edge'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: 64,
          background:
            'linear-gradient(145deg, #FFF9F5 0%, #FFDCC8 40%, #FF6B35 100%)',
          color: '#1D1B19',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            marginBottom: 12,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={WAYPOP_ICON_CDN}
            width={72}
            height={72}
            style={{ borderRadius: 20 }}
            alt=""
          />
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              letterSpacing: -1,
            }}
          >
            Waypop
          </div>
        </div>
        <div style={{ fontSize: 36, fontWeight: 700, maxWidth: 900, lineHeight: 1.2 }}>
          Week-ends déjà organisés, pas chers
        </div>
      </div>
    ),
    { ...size },
  )
}

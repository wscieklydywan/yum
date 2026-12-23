import os from 'node:os'

/** @type {import('next').NextConfig} */
// Ireland (current) and Frankfurt (migration target). The switch between them is env-only: see scripts/db-cutover/README.md.
// Remove the Ireland origin once the Frankfurt cutover is final.
const allowedSupabaseOrigins = ['https://mqnhgvgycadzciwigoug.supabase.co', 'https://gjgalsvzfrywlkkqogjn.supabase.co']

const localLanIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((info) => info && info.family === 'IPv4' && !info.internal)
  .map((info) => info.address)
const targetSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || allowedSupabaseOrigins[0]
const targetSupabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ''

// Missing env vars must not crash the whole build; the Supabase client reports them at runtime.
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !targetSupabaseKey) {
  console.warn('[config] NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set for this build')
}

const supabaseUrl = new URL(targetSupabaseUrl).origin
if (!allowedSupabaseOrigins.includes(supabaseUrl)) {
  throw new Error(`Supabase must use one of: ${allowedSupabaseOrigins.join(', ')}`)
}

const nextConfig = {
  allowedDevOrigins: Array.from(new Set(['192.168.0.16', '192.168.0.18', 'localhost', '127.0.0.1', ...localLanIps])),
  env: {
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: targetSupabaseKey,
  },
  poweredByHeader: false,
  // The www <-> apex canonical redirect lives only in Vercel -> Domains. Duplicating it here in the opposite
  // direction caused an ERR_TOO_MANY_REDIRECTS loop in production.
  async headers() {
    // Static assets from /public (logos Glovo/Pyszne, menu photos, icons) change only with a deploy.
    // Browsers keep them for a week and refresh in the background; the CDN keeps them until the next deploy.
    const staticAssetCache = [{ key: 'Cache-Control', value: 'public, max-age=604800, s-maxage=31536000, stale-while-revalidate=86400' }]
    return [
      { source: '/images/:path*', headers: staticAssetCache },
      { source: '/:file(placeholder\\.svg|warsztat-icon-192\\.png|warsztat-icon-512\\.png)', headers: staticAssetCache },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig

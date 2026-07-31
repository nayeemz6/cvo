/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  async redirects() {
    return [
      {
        source: '/privacy-policy',
        destination: '/pages/privacy-policy',
        permanent: true,
      },
      {
        source: '/optimize',
        destination: '/cvoptimizer',
        permanent: true,
      },
    ]
  },
}

export default nextConfig

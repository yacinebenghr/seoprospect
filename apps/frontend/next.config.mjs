/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@seoprospect/shared'],
  experimental: {
    typedRoutes: false,
  },
};

export default nextConfig;

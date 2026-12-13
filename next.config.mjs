/** @type {import('next').NextConfig} */
// Static export for GitHub Pages. NEXT_PUBLIC_BASE_PATH is "/Pulse" on Pages and empty locally.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig = {
  reactStrictMode: true,
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath,
  assetPrefix: basePath || undefined,
};
export default nextConfig;

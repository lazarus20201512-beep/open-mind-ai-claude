/** Static export: the app is a single client page, so it ships as files and talks to the same origin. */
const nextConfig = { output: 'export', images: { unoptimized: true }, trailingSlash: true };
export default nextConfig;

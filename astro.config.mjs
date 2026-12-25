// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import { existsSync } from 'node:fs';

// Local runs read the key from .env.local into process.env, where the live reads look for it.
// On Vercel the file is absent and the project's environment variables are used instead.
for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);

// The address pages link to (canonical, og:image): SITE_URL if set, else the Vercel production address.
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = process.env.SITE_URL || (vercelUrl ? `https://${vercelUrl}` : 'https://matjanggu.vercel.app');

export default defineConfig({
  site,
  output: 'static',
  // live question reads make up to four API calls; give them room before the platform cuts them off
  adapter: vercel({ maxDuration: 30 }),
  trailingSlash: 'ignore',
});

import type { APIRoute } from 'astro';
import { publicUrl } from '../lib/site-url';

export const GET: APIRoute = () => new Response(
  `User-agent: *\nAllow: /\n\nSitemap: ${publicUrl('/sitemap.xml')}\n`,
  { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
);

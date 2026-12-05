import type { APIRoute } from 'astro';
import { homeMarkdownResponse } from '../data/home-markdown';
import { defaultLocale } from '../i18n';

export const GET: APIRoute = () => homeMarkdownResponse(defaultLocale);

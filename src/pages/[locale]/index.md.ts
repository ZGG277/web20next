import type { APIRoute, GetStaticPaths } from 'astro';
import { homeMarkdownResponse } from '../../data/home-markdown';
import { localePaths } from '../../i18n';

export const getStaticPaths = localePaths satisfies GetStaticPaths;
export const GET: APIRoute = ({ props }) => homeMarkdownResponse(props.locale);

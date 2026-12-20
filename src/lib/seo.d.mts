export const DEFAULT_SITE_URL: string;
export const BRAND: string;
export const HOME_TITLE: string;
export const HOME_DESCRIPTION: string;
export const SOCIAL_IMAGE: string;
export type PageSeo = {
  title: string; description: string | null; robots: string;
  canonical: string | null; image: string | null; schema: object | null;
};
export function siteOrigin(value?: string): string;
export function pageSeo(pathname: string, origin?: string): PageSeo;
export function seoTags(page: PageSeo): [string, Record<string, string>][];
export function applyPageSeo(doc: Document, page: PageSeo): void;

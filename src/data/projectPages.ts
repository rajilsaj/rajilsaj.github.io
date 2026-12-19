// Helpers for the long-form project pages and their language switch.
// Page text lives in src/content/projects/<lang>/<slug>.md (lang = fr or en).
// /projects/<slug>         → the project's default language (projects.ts `lang`, else English)
// /projects/<slug>/<lang>  → the other language, when its file exists
import { getEntry } from 'astro:content'
import { projects } from './projects'

export const LANGS = ['fr', 'en'] as const
export type Lang = (typeof LANGS)[number]

export const defaultLang = (slug: string): Lang => projects.find((p) => p.slug === slug)?.lang ?? 'en'

export const getArticle = (slug: string, lang: Lang) => getEntry('projectPages', `${lang}/${slug}`)

/** Languages available for a project, with the address of each version. */
export async function languagesFor(slug: string) {
  const def = defaultLang(slug)
  const out: { lang: Lang; url: string }[] = []
  for (const lang of LANGS) {
    if (await getArticle(slug, lang)) {
      out.push({ lang, url: lang === def ? `/projects/${slug}` : `/projects/${slug}/${lang}` })
    }
  }
  return out
}

export const UI = {
  fr: {
    projects: 'Projets',
    author: 'Auteur',
    category: 'Catégorie',
    published: 'Publié',
    tree: 'Sommaire',
    read: 'min de lecture',
    share: 'Partager',
    email: 'E-mail',
    copyUrl: 'Copier l’URL',
    copyMd: 'Copier le markdown',
    copied: 'Copié ✓',
    more: 'D’autres projets arrivent bientôt.',
    all: '← Tous les projets',
    edit: '✎ Modifier cette page',
    editNotion: '✎ Modifier dans Notion',
    locale: 'fr-FR',
  },
  en: {
    projects: 'Projects',
    author: 'Author',
    category: 'Category',
    published: 'Published',
    tree: 'Tree',
    read: 'min read',
    share: 'Share',
    email: 'Email',
    copyUrl: 'Copy URL',
    copyMd: 'Copy markdown',
    copied: 'Copied ✓',
    more: 'More projects are on the way.',
    all: '← All projects',
    edit: '✎ Edit this page',
    editNotion: '✎ Edit in Notion',
    locale: 'en-US',
  },
} as const

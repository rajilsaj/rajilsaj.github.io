import { defineCollection, z } from 'astro:content'
import { glob } from 'astro/loaders'

const postsCollection = defineCollection({
  loader: glob({ pattern: ['**/*.md', '**/*.mdx'], base: './src/content/posts' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      published: z.coerce.date(),
      // updated: z.coerce.date().optional(),
      draft: z.boolean().optional().default(false),
      description: z.string().optional(),
      author: z.string().optional(),
      series: z.string().optional(),
      tags: z.array(z.string()).optional().default([]),
      coverImage: z
        .strictObject({
          src: image(),
          alt: z.string(),
        })
        .optional(),
      toc: z.boolean().optional().default(true),
    }),
})

const homeCollection = defineCollection({
  loader: glob({ pattern: ['home.md', 'home.mdx'], base: './src/content' }),
  schema: ({ image }) =>
    z.object({
      avatarImage: z
        .object({
          src: image(),
          alt: z.string().optional().default('My avatar'),
        })
        .optional(),
      githubCalendar: z.string().optional(), // GitHub username for calendar
    }),
})

const addendumCollection = defineCollection({
  loader: glob({ pattern: ['addendum.md', 'addendum.mdx'], base: './src/content' }),
  schema: ({ image }) =>
    z.object({
      avatarImage: z
        .object({
          src: image(),
          alt: z.string().optional().default('My avatar'),
        })
        .optional(),
    }),
})

// Long-form project pages (rajil.me/projects/<slug>), one Markdown file per project.
// Files: src/content/projects/<fr or en>/<slug>.md — the slug must match src/data/projects.ts.
const projectPagesCollection = defineCollection({
  loader: glob({ pattern: ['*/*.md', '*/*.mdx'], base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    dek: z.string(), // subtitle under the title
    category: z.string(),
    author: z.string().default('Rajil Vembe'),
    published: z.coerce.date(),
    notion: z.string().optional(), // set when the text comes from a Notion page
    newSections: z.array(z.string()).optional(), // recently added sections (orange dot in the Sommaire)
    tabs: z.array(z.string()).optional(), // tab labels above the box (BoxArticle)
    box: z.boolean().optional(), // minimal page: only one box in the middle (components/BoxArticle.astro)
  }),
})

export const collections = {
  projectPages: projectPagesCollection,
  posts: postsCollection,
  home: homeCollection,
  addendum: addendumCollection,
}

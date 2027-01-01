// Pull project pages from Notion before the site is built (runs as `prebuild`).
//
// For each page listed in src/data/notion-pages.json, it writes
// src/content/projects/<lang>/<slug>.md in the site's own design:
//   - title       ← the Notion page title
//   - subtitle    ← the first quote block of the page, if any (otherwise unchanged)
//   - text        ← everything else (Notion headings 1/2/3 become the page's sections/subsections)
//   - images      ← downloaded into public/notion/ (Notion image links expire after an hour)
// Author, category and date stay as they are in the Markdown file.
//
// Needs the NOTION_TOKEN environment variable (a Notion integration secret).
// Without it, or if Notion fails, the existing Markdown files are used unchanged.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { applyLayouts, onlySection, tabbedPage } from './notion-layouts.mjs'
import { Client } from '@notionhq/client'
import { NotionToMarkdown } from 'notion-to-md'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const CONFIG = path.join(ROOT, 'src/data/notion-pages.json')
const IMG_DIR = path.join(ROOT, 'public/notion')
const NEW_DAYS = 14 // a section counts as new for two weeks

/** Notion page link or ID → 32-character page ID */
export function pageId(link) {
  const hex = String(link).replace(/-/g, '').match(/[0-9a-f]{32}(?=[^0-9a-f]*$|\?|$)/i)
  return hex ? hex[0] : null
}

const yaml = (s) => JSON.stringify(String(s).replace(/\s+/g, ' ').trim())

/**
 * Make the page's biggest headings the sections (##), whatever Notion level was used
 * (Heading 1, 2 or 3), and keep the smaller ones one level below. Ignores code blocks.
 */
export function shiftHeadings(md) {
  const parts = md.split(/(^```[\s\S]*?^```)/m)
  const levels = parts
    .filter((_, i) => i % 2 === 0)
    .flatMap((t) => [...t.matchAll(/^(#{1,6}) \S/gm)].map((m) => m[1].length))
  if (!levels.length) return md
  const shift = 2 - Math.min(...levels)
  return parts
    .map((t, i) => (i % 2 ? t : t.replace(/^(#{1,6}) (?=\S)/gm, (_, h) => '#'.repeat(Math.min(6, h.length + shift)) + ' ')))
    .join('')
}

async function saveImage(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`image ${res.status}`)
  const type = res.headers.get('content-type') ?? ''
  const ext = type.includes('png') ? 'png' : type.includes('gif') ? 'gif' : type.includes('webp') ? 'webp' : type.includes('svg') ? 'svg' : 'jpg'
  const name = crypto.createHash('sha1').update(url.split('?')[0]).digest('hex').slice(0, 16) + '.' + ext
  await fs.mkdir(IMG_DIR, { recursive: true })
  await fs.writeFile(path.join(IMG_DIR, name), Buffer.from(await res.arrayBuffer()))
  return `/notion/${name}`
}

export async function pageToMarkdown(notion, id) {
  const n2m = new NotionToMarkdown({ notionClient: notion, config: { parseChildPages: false } })
  // child databases (e.g. « Projets ia.lab (checklist) », fed by rajil.me/checklist) stay private in Notion
  n2m.setCustomTransformer('child_database', async () => '')
  // keep images as files on the site
  n2m.setCustomTransformer('image', async (block) => {
    const img = block.image
    const url = img.type === 'external' ? img.external.url : img.file.url
    const alt = (img.caption ?? []).map((t) => t.plain_text).join('')
    try {
      return `![${alt}](${await saveImage(url)})`
    } catch {
      return `![${alt}](${url})`
    }
  })
  const page = await notion.pages.retrieve({ page_id: id })
  const titleProp = Object.values(page.properties ?? {}).find((p) => p.type === 'title')
  const title = (titleProp?.title ?? []).map((t) => t.plain_text).join('').trim()

  const blocks = await n2m.pageToMarkdown(id)
  // first quote block = subtitle
  let dek = null
  const qi = blocks.findIndex((b) => b.type === 'quote')
  if (qi === 0 || (qi > 0 && blocks.slice(0, qi).every((b) => !b.parent.trim()))) {
    dek = blocks[qi].parent.replace(/^>\s?/gm, '').trim()
    blocks.splice(qi, 1)
  }
  // headings are already bold: drop Notion's bold/italic marks inside them so the Sommaire stays clean
  const body = shiftHeadings(n2m.toMarkdownString(blocks).parent ?? '')
    .replace(/^(#{1,6} )(.*)$/gm, (_, h, t) => h + t.replace(/\*\*|__/g, '').replace(/(^|\s)[*_](\S[^*_]*\S)[*_](?=\s|$)/g, '$1$2').trim())
    .trim()
  // Sections added recently: headings created more than a day after the page itself,
  // in the last NEW_DAYS days. They get an orange dot in the Sommaire.
  const newSections = []
  const pageBorn = Date.parse(page.created_time)
  const cutoff = Date.now() - NEW_DAYS * 86400000
  let cursor
  do {
    const res = await notion.blocks.children.list({ block_id: id, start_cursor: cursor, page_size: 100 })
    for (const b of res.results) {
      if (!/^heading_[123]$/.test(b.type)) continue
      const born = Date.parse(b.created_time)
      const text = (b[b.type].rich_text ?? []).map((t) => t.plain_text).join('').trim()
      if (text && born > pageBorn + 86400000 && born > cutoff) newSections.push(text)
    }
    cursor = res.has_more ? res.next_cursor : undefined
  } while (cursor)

  return { title, dek, body, newSections, edited: page.last_edited_time }
}

async function main() {
  const token = process.env.NOTION_TOKEN
  const config = JSON.parse(await fs.readFile(CONFIG, 'utf8'))
  const wanted = Object.entries(config).filter(([k]) => !k.startsWith('_'))
  if (!token) {
    console.log('[notion] NOTION_TOKEN not set — using the Markdown files as they are.')
    return
  }
  const notion = new Client({ auth: token })
  // when each Notion page was last edited, published as /notion-stamp.json: the notion-watch workflow compares it
  // with Notion every few minutes and rebuilds the site only when a page changed
  const stamp = {}
  for (const [slug, langs] of wanted) {
    for (const [lang, link] of Object.entries(langs)) {
      const id = link && pageId(link)
      if (!id) continue
      const file = path.join(ROOT, 'src/content/projects', lang, `${slug}.md`)
      try {
        const page = await pageToMarkdown(notion, id)
        const { edited } = page
        // « _layouts » in notion-pages.json: chosen sections get a website-side layout (scripts/notion-layouts.mjs)
        const laid = applyLayouts(page.body, config._layouts?.[slug])
        laid.log.forEach((l) => console.log(`[notion] ${slug} layout: ${l}`))
        // « _only » in notion-pages.json: the page shows one Notion section only (title, dek and body from it)
        const opt = config._only?.[slug]
        const only = opt ? (opt.tabs ? tabbedPage(page.body, opt) : onlySection(page.body, opt)) : null
        if (config._only?.[slug]) console.log(`[notion] ${slug}: ${only ? only.log : 'section not found — showing the whole page'}`)
        const body = only ? only.body : laid.body
        if (only?.title) page.title = only.title
        if (only?.dek) page.dek = only.dek
        // « _new » in notion-pages.json picks the sections that get the orange dot by hand
        const picked = config._new?.[slug]
        const newSections = Array.isArray(picked) ? picked : page.newSections
        stamp[id] = edited
        let front = 'title: ""\ndek: ""\ncategory: ""\nauthor: Rajil Vembe\npublished: ' + new Date().toISOString().slice(0, 10)
        try {
          const old = await fs.readFile(file, 'utf8')
          front = old.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? front
        } catch {}
        if (page.title) front = front.replace(/^title:.*$/m, `title: ${yaml(page.title)}`)
        if (page.dek) front = front.replace(/^dek:.*$/m, `dek: ${yaml(page.dek)}`)
        front = front.replace(/^notion:.*\n?/m, '').replace(/^newSections:.*\n?/m, '').replace(/^box:.*\n?/m, '').replace(/^tabs:.*\n?/m, '').trimEnd() + `\nnotion: ${yaml(id)}`
        if (only && config._only[slug].box) front += '\nbox: true'
        if (only?.tabs) front += `\ntabs: ${JSON.stringify(only.tabs)}`
        if (newSections.length) front += `\nnewSections: ${JSON.stringify(newSections)}`
        await fs.mkdir(path.dirname(file), { recursive: true })
        await fs.writeFile(file, `---\n${front}\n---\n\n${body}\n`)
        const secs = [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())
        if (newSections.length) console.log(`[notion] new sections: ${newSections.join(' | ')}`)
        console.log(`[notion] ${slug} (${lang}) ← Notion page ${id} — title: ${page.title || '(none)'} — ${body.split(/\s+/).length} words — sections (${secs.length}): ${secs.join(' | ') || 'none (add headings in Notion)'}`)
      } catch (err) {
        console.warn(`[notion] ${slug} (${lang}): could not read Notion page ${id} — keeping the Markdown file. ${err.message}`)
      }
    }
  }
  await fs.writeFile(path.join(ROOT, 'public/notion-stamp.json'), JSON.stringify(stamp) + '\n')
  console.log(`[notion] stamp: ${JSON.stringify(stamp)}`)
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) await main()

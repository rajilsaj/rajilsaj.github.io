// Website-side layouts for chosen sections of Notion-backed project pages.
// The text stays in Notion; notion-pages.json says which section gets which layout:
//   "_layouts": { "ia-lab": { "Plan d'action effectif 2027": "plan" } }
//
// Layout "plan": the section's opening paragraphs stay as they are; each ### sub-section with a table
// becomes a timeline (one step per row: period, actions, indicators as tags); the other ### sub-sections
// become numbered cards, side by side. Everything is plain HTML with .nl-* classes (styles in ProjectArticle).

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// inline Markdown from notion-to-md -> HTML: links, bold, italic, code (no raw HTML passes through)
export const inline = (s) =>
  esc(s.trim())
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
const norm = (t) => t.replace(/[‘’ʼ]/g, "'").replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

function table(lines) {
  const rows = lines
    .filter((l) => l.trim().startsWith('|') && !/^\|\s*:?-{2,}/.test(l.trim()))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
  return { head: rows[0] ?? [], rows: rows.slice(1) }
}

function plan(sectionBody) {
  const lines = sectionBody.split('\n')
  const intro = []
  const subs = []
  let cur = null
  for (const l of lines) {
    const m = /^### (.+)$/.exec(l)
    if (m) subs.push((cur = { title: m[1].trim(), lines: [] }))
    else if (cur) cur.lines.push(l)
    else intro.push(l)
  }
  const paras = (ls) =>
    ls.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !p.startsWith('|'))
  const cards = subs.filter((s) => !s.lines.some((l) => l.trim().startsWith('|')))
  const timelines = subs.filter((s) => s.lines.some((l) => l.trim().startsWith('|')))
  let html = ''
  if (cards.length) {
    html += '<div class="nl-cards">'
    cards.forEach((c, i) => {
      const num = /^(\d+)[.)]\s*(.+)$/.exec(c.title)
      html += `<section class="nl-card"><span class="nl-num">${num ? num[1] : i + 1}</span><h3>${inline(num ? num[2] : c.title)}</h3>`
      for (const p of paras(c.lines)) html += `<p>${inline(p)}</p>`
      html += '</section>'
    })
    html += '</div>'
  }
  for (const t of timelines) {
    const { rows } = table(t.lines)
    html += `<h3 class="nl-sub">${inline(t.title)}</h3><ol class="nl-timeline">`
    for (const [period = '', actions = '', indicators = ''] of rows) {
      const m = /^(T\d)\s*(\d{4})?\s*(?:\((.+)\))?$/.exec(period.replace(/\*\*/g, '').trim())
      const label = m ? `<b>${esc(m[1])}</b>${m[3] ? `<span>${esc(m[3])}</span>` : ''}` : `<b>${inline(period)}</b>`
      const tags = indicators.split(/\s*·\s*/).filter(Boolean).map((x) => `<li>${inline(x)}</li>`).join('')
      html += `<li class="nl-step"><div class="nl-when">${label}</div><div class="nl-what"><p>${inline(actions)}</p>${tags ? `<ul class="nl-tags">${tags}</ul>` : ''}</div></li>`
    }
    html += '</ol>'
    for (const p of paras(t.lines)) html += `<p>${inline(p)}</p>`
  }
  const cardsHtml = html.startsWith('<div class="nl-cards">') ? html.slice(0, html.indexOf('</div>', html.lastIndexOf('</section>')) + 6) : ''
  const parts = timelines.map((t) => {
    const { rows } = table(t.lines)
    let h = '<ol class="nl-timeline">'
    for (const [period = '', actions = '', indicators = ''] of rows) {
      const m = /^(T\d)\s*(\d{4})?\s*(?:\((.+)\))?$/.exec(period.replace(/\*\*/g, '').trim())
      const label = m ? `<b>${esc(m[1])}</b>${m[3] ? `<span>${esc(m[3])}</span>` : ''}` : `<b>${inline(period)}</b>`
      const tags = indicators.split(/\s*·\s*/).filter(Boolean).map((x) => `<li>${inline(x)}</li>`).join('')
      h += `<li class="nl-step"><div class="nl-when">${label}</div><div class="nl-what"><p>${inline(actions)}</p>${tags ? `<ul class="nl-tags">${tags}</ul>` : ''}</div></li>`
    }
    return { title: t.title, html: h + '</ol>' }
  })
  return { intro: intro.join('\n').trim(), html, cardsHtml, parts, cards: cards.length, steps: timelines.reduce((n, t) => n + table(t.lines).rows.length, 0) }
}

const LAYOUTS = { plan }

/** Apply the layouts chosen for one page to its Markdown body. Returns the new body and a log line per section. */
export function applyLayouts(body, chosen = {}) {
  const log = []
  for (const [heading, kind] of Object.entries(chosen)) {
    const fn = LAYOUTS[kind]
    if (!fn) { log.push(`unknown layout « ${kind} »`); continue }
    const lines = body.split('\n')
    const start = lines.findIndex((l) => { const m = /^(#{2,3}) (.+)$/.exec(l); return m && norm(m[2]) === norm(heading) })
    if (start < 0) { log.push(`section not found: ${heading}`); continue }
    const level = /^(#+)/.exec(lines[start])[1].length
    let end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}} \\S`).test(l))
    if (end < 0) end = lines.length
    const r = fn(lines.slice(start + 1, end).join('\n'))
    const block = `<div class="nl-${kind}">${r.html}</div>`
    const out = [lines[start], '', r.intro, '', block, '']
    body = [...lines.slice(0, start), ...out, ...lines.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n')
    log.push(`${heading} → ${kind} (${r.cards} cards, ${r.steps} steps)`)
  }
  return { body, log }
}

/**
 * A page that shows one Notion section only, laid out as a full page:
 *   "_only": { "ia-lab": { "section": "Plan d'action effectif 2027", "title": "…", "axes": "Les trois axes" } }
 * The section's opening paragraph becomes the page's dek; its ### cards get their own heading (axes);
 * each ### table becomes a section of its own (timeline). Everything else on the Notion page is left out.
 */
export function onlySection(body, opt) {
  const lines = body.split('\n')
  const start = lines.findIndex((l) => { const m = /^(#{2,3}) (.+)$/.exec(l); return m && norm(m[2]) === norm(opt.section) })
  if (start < 0) return null
  const level = /^(#+)/.exec(lines[start])[1].length
  let end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}} \\S`).test(l))
  if (end < 0) end = lines.length
  const r = plan(lines.slice(start + 1, end).join('\n'))
  const out = []
  if (r.cardsHtml) out.push(`## ${opt.axes || 'Les axes'}`, '', `<div class="nl-plan">${r.cardsHtml}</div>`, '')
  for (const p of r.parts) out.push(`## ${p.title}`, '', `<div class="nl-plan">${p.html}</div>`, '')
  const dek = r.intro.replace(/\s+/g, ' ').replace(/\*\*|__/g, '').trim()
  return { body: out.join('\n').trim(), dek, title: opt.title, log: `only « ${opt.section} » (${r.cards} cards, ${r.steps} steps)` }
}

// plain HTML for a section that has no special layout: paragraphs, ### titles, lists, tables
function simple(sectionBody) {
  let html = ''
  for (const block of sectionBody.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)) {
    const ls = block.split('\n')
    if (ls[0].startsWith('|')) {
      const { head, rows } = table(ls)
      html += '<div class="bx-table"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>'
      html += rows.map((r) => '<tr>' + head.map((_, i) => `<td>${inline(r[i] ?? '')}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>'
    } else if (/^#{3,6} /.test(ls[0])) html += `<h3>${inline(ls[0].replace(/^#+ /, ''))}</h3>`
    else if (/^[-*] /.test(ls[0])) html += '<ul>' + ls.filter((l) => /^[-*] /.test(l)).map((l) => `<li>${inline(l.slice(2))}</li>`).join('') + '</ul>'
    else html += `<p>${inline(ls.join(' '))}</p>`
  }
  return html
}

function sectionOf(body, heading) {
  const lines = body.split('\n')
  const start = lines.findIndex((l) => { const m = /^(#{2,3}) (.+)$/.exec(l); return m && norm(m[2]) === norm(heading) })
  if (start < 0) return null
  const level = /^(#+)/.exec(lines[start])[1].length
  let end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}} \\S`).test(l))
  if (end < 0) end = lines.length
  return lines.slice(start + 1, end).join('\n')
}

/**
 * A page made of tabs (shown above one box); each tab shows one Notion section:
 *   "_only": { "ia-lab": { "box": true, "title": "IA Lab", "tabs": [
 *       { "label": "Plan d'action", "section": "Plan d'action effectif 2027", "title": "…", "layout": "plan" },
 *       { "label": "Budget", "section": "Budget" } ] } }
 * "title": false = no title inside the box. layout "plan": the section's intro (hidden with "intro": false), then its ### cards and table rows as left/right slides.
 * Otherwise the section is shown as it is (text, lists, tables). A section not found in Notion shows « Bientôt ».
 */
export function tabbedPage(body, opt) {
  const panes = []
  const log = []
  let dek = ''
  opt.tabs.forEach((tab, i) => {
    const src = sectionOf(body, tab.section || tab.label)
    const title = tab.title === false ? '' : `<h2 class="bx-title">${inline(tab.title || tab.label)}</h2>`
    let inner
    if (src == null) {
      inner = `${title}<p class="bx-empty">Bientôt.</p>`
      log.push(`${tab.label}: section « ${tab.section || tab.label} » not in Notion yet`)
    } else if (tab.layout === 'plan') {
      const r = plan(src)
      const intro = r.intro.replace(/\s+/g, ' ').trim()
      if (!dek) dek = intro.replace(/\*\*|__/g, '')
      const slides = (r.cardsHtml ? r.cardsHtml : '') + r.parts.map((p) => p.html).join('')
      inner = `${title}${intro && tab.intro !== false ? `<p class="bx-dek">${inline(intro)}</p>` : ''}<div class="bx-slides nl-plan">${slides}</div>`
      log.push(`${tab.label}: plan (${r.cards} cards, ${r.steps} steps)`)
    } else {
      inner = `${title}<div class="bx-scroll">${simple(src)}</div>`
      log.push(`${tab.label}: ${src.split(/\s+/).filter(Boolean).length} words`)
    }
    panes.push(`<section class="bx-pane" data-tab="${i}"${i ? ' hidden' : ''}>${inner}</section>`)
  })
  return { body: panes.join('\n'), dek, title: opt.title, tabs: opt.tabs.map((t) => t.label), log: 'tabs: ' + log.join(' | ') }
}

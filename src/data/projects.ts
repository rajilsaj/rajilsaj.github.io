// Projects shown on rajil.me/projects as a dated list grouped by year (newest first):
//   2026-12-19: IA Lab, tagline; link, link
// `date` (YYYY-MM-DD) sets the line's date; without it, `year` is used. Click a name to open /projects/<slug>,
// or the project's own site when it has `open`.
//
// To add a project: copy one block below, change the slug (used in the URL),
//    pick a type from PROJECT_TYPES, and fill in the rest.

export type ProjectType =
  | 'ai'
  | 'web'
  | 'mobile'
  | 'data'
  | 'automation'
  | 'research'
  | 'game'
  | 'tool'

export interface Project {
  slug: string // URL: /projects/<slug>
  name: string
  type: ProjectType
  tagline: string // one line under the name
  description: string // a few sentences on the project page
  features?: string[]
  stack?: string[]
  status?: 'Live' | 'In progress' | 'Prototype' | 'Archived'
  year?: number
  date?: string // YYYY-MM-DD shown on rajil.me/projects (grouped by year, newest first)
  logo?: string // image in public/, shown at the top of the project page instead of the orange icon
  open?: string // the project's own site: clicking the name on /projects opens it directly instead of the project page
  links?: { label: string; url: string }[]
  demo?: boolean // true = placeholder project
  lang?: 'fr' | 'en' // language the project page opens in (default 'en'); the other one is one click away
  languages?: ('fr' | 'en')[] // languages that are ready; others show greyed out in the switch (default: all with a page)
}

// Icon (24×24, white strokes) and colours for each type of project.
export const PROJECT_TYPES: Record<
  ProjectType,
  { label: string; from: string; to: string; icon: string }
> = {
  ai: {
    label: 'AI',
    from: '#8b5cf6',
    to: '#d946ef',
    icon: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  },
  web: {
    label: 'Web',
    from: '#0ea5e9',
    to: '#2563eb',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  },
  mobile: {
    label: 'Mobile',
    from: '#22c55e',
    to: '#0d9488',
    icon: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  },
  data: {
    label: 'Data',
    from: '#f59e0b',
    to: '#ea580c',
    icon: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="6.5" width="3" height="11" rx="1"/><rect x="15.5" y="13.5" width="3" height="4" rx="1"/>',
  },
  automation: {
    label: 'Automation',
    from: '#64748b',
    to: '#334155',
    icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  },
  research: {
    label: 'Research',
    from: '#06b6d4',
    to: '#4f46e5',
    icon: '<path d="M9 3h6"/><path d="M10 3v6.5L4.8 18.3A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.7L14 9.5V3"/><path d="M7.5 15h9"/>',
  },
  game: {
    label: 'Game',
    from: '#f43f5e',
    to: '#e11d48',
    icon: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11.5" r=".6"/><circle cx="17.5" cy="13.5" r=".6"/>',
  },
  tool: {
    label: 'Tool',
    from: '#a3a3a3',
    to: '#525252',
    icon: '<path d="M14.5 5.5a4 4 0 0 0 4.9 4.9l-8.6 8.6a2.1 2.1 0 0 1-3-3l8.6-8.6a4 4 0 0 0-1.9-1.9z"/><path d="M14.5 5.5l2-2 4 4-2 2"/>',
  },
}

export const projects: Project[] = [
  {
    slug: 'ia-lab', // page text: src/content/projects/fr/ia-lab.md and en/ia-lab.md
    lang: 'fr',
    languages: ['fr'], // English greyed out for now — add 'en' when it is ready
    name: 'IA Lab',
    logo: '/logos/ia-lab.png',
    type: 'ai',
    tagline: 'AI training lab for young people in Brazzaville',
    description: 'A hands-on AI training program run with Fondation BantuHub.',
    stack: ['AI', 'Training'],
    status: 'Live',
    year: 2026,
    date: '2026-12-19',
  },
  {
    slug: 'bci-website-agent', // the demo updates itself: wafaso-infra, server/bci-demo
    name: 'BCI Website Agent',
    type: 'web',
    tagline: 'Live demo of the new website for BCI, a bank in Congo',
    description:
      'A redesign of bcicongo.com. The demo is rebuilt and updated by itself each time the code changes.',
    stack: ['Next.js', 'Strapi', 'Docker', 'GitHub Actions'],
    status: 'In progress',
    year: 2027,
    date: '2027-01-01',
    open: '/projects/bci-website-agent/demo',
  },
]

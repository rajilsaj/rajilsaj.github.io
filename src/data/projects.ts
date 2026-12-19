// Projects shown on rajil.me/projects, like apps in an app store.
// Each project gets an icon from its `type`. Click an icon to open /projects/<slug>.
//
// ✎ These are DEMO projects — replace them with real ones.
//    To add a project: copy one block below, change the slug (used in the URL),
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
  links?: { label: string; url: string }[]
  demo?: boolean // true = placeholder project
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
    slug: 'tiny-rag',
    name: 'Tiny RAG',
    type: 'ai',
    tagline: 'Ask questions about your own notes',
    description:
      'A small retrieval-augmented generation demo: it indexes a folder of notes, finds the passages that match a question, and lets a language model answer with sources.',
    features: ['Index Markdown and PDF notes', 'Answers with the passages it used', 'Runs on a laptop'],
    stack: ['Python', 'FAISS', 'LLM API'],
    status: 'Prototype',
    year: 2026,
    demo: true,
  },
  {
    slug: 'noodle-timer',
    name: 'Noodle Timer',
    type: 'mobile',
    tagline: 'Never overcook your ramen again',
    description:
      'A playful kitchen timer with presets for noodles, eggs and rice. A bowl fills with steam as the time runs out.',
    features: ['One-tap presets', 'Works offline', 'Vibrates when it is ready'],
    stack: ['React Native', 'Expo'],
    status: 'In progress',
    year: 2026,
    demo: true,
  },
  {
    slug: 'pixel-weather',
    name: 'Pixel Weather',
    type: 'web',
    tagline: 'Pixel-art forecast for your city',
    description:
      'A tiny web widget that draws today’s forecast as pixel art and changes its colours with the weather.',
    features: ['Animated pixel scenes', 'Light and dark themes', 'Embeddable widget'],
    stack: ['TypeScript', 'Canvas'],
    status: 'Live',
    year: 2026,
    demo: true,
  },
  {
    slug: 'run-stats',
    name: 'Run Stats',
    type: 'data',
    tagline: 'Charts for every run',
    description:
      'Turns exported running sessions into clean charts: distance, pace and heart rate over time, with weekly totals.',
    features: ['Import GPX and CSV', 'Pace and heart-rate charts', 'Weekly and monthly totals'],
    stack: ['Python', 'Pandas', 'Plotly'],
    status: 'Prototype',
    year: 2026,
    demo: true,
  },
  {
    slug: 'auto-archiver',
    name: 'Auto-Archiver',
    type: 'automation',
    tagline: 'Tidies and archives weekly exports',
    description:
      'A small scheduled job that renames, compresses and archives weekly exports so nobody has to do it by hand.',
    features: ['Runs on a schedule', 'Keeps the last 12 weeks', 'Sends a short summary'],
    stack: ['Bash', 'cron'],
    status: 'Live',
    year: 2026,
    demo: true,
  },
  {
    slug: 'vortex-lab',
    name: 'Vortex Lab',
    type: 'research',
    tagline: 'Notes and experiments on dust devils',
    description:
      'A research notebook for detecting dust-devil vortices in time-series data, with the experiments and figures behind each result.',
    features: ['Reproducible notebooks', 'Model comparisons', 'Figures ready for papers'],
    stack: ['Python', 'PyTorch', 'Jupyter'],
    status: 'In progress',
    year: 2026,
    demo: true,
  },
  {
    slug: 'mancala',
    name: 'Mancala',
    type: 'game',
    tagline: 'The classic seed game, in the browser',
    description: 'A two-player mancala game with a simple computer opponent and smooth seed animations.',
    features: ['Play against a friend or the computer', 'Touch friendly', 'No sign-up'],
    stack: ['JavaScript', 'SVG'],
    status: 'Prototype',
    year: 2026,
    demo: true,
  },
  {
    slug: 'qr-maker',
    name: 'QR Maker',
    type: 'tool',
    tagline: 'Branded QR codes in seconds',
    description: 'Paste a link, pick colours and a logo, and download a QR code ready for posters and flyers.',
    features: ['Custom colours and logo', 'PNG and SVG export', 'Works offline'],
    stack: ['TypeScript'],
    status: 'Live',
    year: 2026,
    demo: true,
  },
]

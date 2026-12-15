import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// The site documents one gents release: the tag pinned in gents-release.json.
// scripts/sync-gents-docs.mjs renders the generated reference from that
// release's docs bundle and records what it rendered in the stamp file.
const pin: {tag: string} = JSON.parse(
  readFileSync(path.join(__dirname, 'gents-release.json'), 'utf8'),
);
const stampFile = path.join(__dirname, '.gents-docs', 'stamp.json');
const command = process.argv[2];
if (!existsSync(stampFile) && (command === 'build' || command === 'start')) {
  throw new Error(
    'The generated gents reference is missing. Run `yarn sync-docs` ' +
      '(or `GENTS_DOCS_SOURCE=fixture yarn sync-docs` for local content work).',
  );
}
const stamp: {source: 'release' | 'fixture'; tag: string} | null = existsSync(stampFile)
  ? JSON.parse(readFileSync(stampFile, 'utf8'))
  : null;
const releaseUrl = `https://github.com/gents-ai/gents/releases/tag/${pin.tag}`;

const config: Config = {
  title: 'Gents',
  tagline: 'verifiable, p2p agents.',
  favicon: 'img/favicon.svg',

  // Brand webfonts: Inter (body), Lora (headings), Geist Mono (code)
  stylesheets: [
    {
      href: 'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Inter:wght@400;500;600;700&family=Lora:wght@400;500;600;700&display=swap',
      rel: 'stylesheet',
    },
  ],

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  url: process.env.DOCS_SITE_URL ?? 'https://gents-ai.github.io',
  baseUrl: process.env.DOCS_BASE_URL ?? '/docs.gents.xyz/',
  trailingSlash: false,

  organizationName: 'gents-ai',
  projectName: 'docs.gents.xyz',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  customFields: {
    gentsRelease: {tag: pin.tag, version: pin.tag.replace(/^v/, ''), url: releaseUrl},
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
        },
        blog: {
          showReadingTime: true,
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          editUrl: 'https://github.com/gents-ai/docs.gents.xyz/tree/main/',
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    image: 'img/gents-symbol-green.svg',
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'Gents',
      logo: {
        alt: 'Gents',
        src: 'img/gents-symbol-green.svg',
        srcDark: 'img/gents-symbol-white.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'docsSidebar',
          position: 'left',
          label: 'Docs',
        },
        {
          href: releaseUrl,
          label: stamp?.source === 'fixture' ? `${pin.tag} (fixture reference)` : pin.tag,
          position: 'right',
        },
        {
          href: 'https://github.com/gents-ai/gents',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {label: 'Install', to: '/docs/install'},
            {label: 'First run', to: '/docs/first-run'},
            {label: 'Architecture', to: '/docs/components/architecture'},
            {label: 'CLI Reference', to: '/docs/reference/cli'},
            {label: 'Get help', to: '/docs/get-help'},
          ],
        },
        {
          title: 'More',
          items: [
            {label: 'Releases', href: 'https://github.com/gents-ai/gents/releases'},
            {label: 'GitHub', href: 'https://github.com/gents-ai/gents'},
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Gents.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

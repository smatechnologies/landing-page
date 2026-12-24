/** @type {import('@docusaurus/types').DocusaurusConfig} */
const VersionsArchived = require("./opcon-docs_versionsArchived.json");

// Source repos whose pages are written as MDX (import Tabs, <TabItem>, JSX) even in .md files,
// because Docusaurus 3 parses every file as MDX by default. This site's markdown.format is
// 'detect' (.md is plain CommonMark), which would print their `import` lines as visible text.
// Each repo's own setting is applied per file through front matter below. This list matches
// products with "format": "mdx" in the integrations repo's sources.json.
const MDX_SOURCE_REPOS = new Set([
  'acs-fiservccm-docs', 'acs-fiservdna-docs', 'acs-kubernetes-docs', 'asyscoamt-acs-docs',
  'awsec2-connector-docs', 'azurevm-connector-docs', 'cegid-cbr-connector-docs',
  'cegid-orli-connector-docs', 'commvault-connector-docs',
  'continuoustask-controller-docs', 'corelation-connector-docs',
  'dna-connector-docs', 'ease-acs-docs', 'easyvista-connector-docs', 'episys-connector-docs',
  'exigen-connector-docs', 'fics-connector-docs', 'informatica-onprem-acs-docs',
  'jaspersoft-connector-docs', 'java-agent-docs', 'jboss-connector-docs',
  'jdedwards-connector-docs', 'opcon-deploy-docs', 'opcon-rpa-docs',
  'peoplesoft-connector-docs', 'sap-data-services-docs', 'sapbo-connector-docs',
  'servicenow-connector-docs', 'smart-email-docs', 'sql-agent-docs',
  'symphonysummit-connector-docs', 'tuxedo-art-agent-docs', 'unikix-connector-docs',
  'vmware-connector-docs', 'webservices-acs-docs', 'webservices-connector-docs',
  'wsus-connector-docs', 'xp2-connector-docs',
]);
// zos-agent-docs is "mdx" in sources.json but three of its pages (advanced-features/ispf.md,
// customization.md, reference/saf-resources.md) do not compile as MDX here, so it stays on 'detect'.

// Returns the smatechnologies source repo a file belongs to, or undefined.
const sourceRepo = (filePath) => /[\\/]content[\\/]smatechnologies[\\/]([^\\/]+)[\\/]/.exec(filePath)?.[1];

// Many pages in the MDX repos were converted from Word and still hold text that is valid
// CommonMark but not valid MDX. These rewrites make that text literal so the page compiles.
// They run only on prose (code fences and inline code are excluded by the caller).
// Matches only a "<" that is not already escaped: preceded by an even number of backslashes,
// so "\<" is skipped but "\\<" (an escaped backslash, then a real "<") is not.
const UNESCAPED_LT = String.raw`(?<=(?:^|[^\\])(?:\\\\)*)<`;

const escapeForMdx = (text, fileContent) => {
  // Pandoc span attributes: [Enterprise Manager]{.GeneralDesktopUI} -> Enterprise Manager
  let out = text.replace(/\[([^\]\n]+)\]\{\.[^}\n]*\}/g, '$1');
  // Placeholders written as <Configuration Directory\> -> literal \<Configuration Directory\>
  out = out.replace(new RegExp(UNESCAPED_LT + String.raw`([^<>\n]*?)\\>`, 'gm'), '\\<$1\\>');
  // A "<" that cannot start a JSX tag (<90%, << >>, "a < b") -> literal \<
  // Skips link destinations such as ![](<../static/img/name with spaces.png>)
  out = out.replace(new RegExp(String.raw`(?<!\]\()` + UNESCAPED_LT + '(?![A-Za-z/!>])', 'gm'), '\\<');
  // A capitalized tag that is never closed and never imported, such as "enter <Default> or ...",
  // is a placeholder, not a component. Real components (<Tabs>, <TabItem>) have closing tags.
  out = out.replace(new RegExp(UNESCAPED_LT + '([A-Z][A-Za-z0-9]*)>', 'gm'), (match, name) =>
    fileContent.includes(`</${name}>`) || new RegExp(`^import\\b[^\\n]*\\b${name}\\b`, 'm').test(fileContent)
      ? match
      : `\\<${name}>`);
  // Unfenced JSON (indented blocks are not code in MDX): a "{" that ends a line, and a "}" or
  // "}," that stands alone on a line. Inline JSX expressions such as style={{...}} are untouched.
  out = out.replace(/\{(?=[ \t]*$)/gm, '\\{');
  out = out.replace(/^([ \t]*)\}(?=[ \t]*,?[ \t]*$)/gm, '$1\\}');
  return out;
};

module.exports = {
  title: 'Help',
  tagline: 'Continuous Help',
  url: 'https://help.smatechnologies.com',
  baseUrl: '/',
  onBrokenLinks: 'warn',
  onBrokenMarkdownLinks: 'warn',
  markdown: {
    format: 'detect',
    hooks: {
      onBrokenMarkdownImages: 'warn',
    },
    parseFrontMatter: async (params) => {
      const result = await params.defaultParseFrontMatter(params);
      const repo = sourceRepo(params.filePath);
      if (repo && MDX_SOURCE_REPOS.has(repo) && result.frontMatter.mdx?.format === undefined) {
        result.frontMatter = { ...result.frontMatter, mdx: { ...result.frontMatter.mdx, format: 'mdx' } };
      }
      return result;
    },
    preprocessor: ({ filePath, fileContent }) => {
      // Only process .md files (not .mdx — those have intentional JSX expressions)
      if (!filePath.endsWith('.md')) return fileContent;
      const isMdxSource = MDX_SOURCE_REPOS.has(sourceRepo(filePath));
      // Keep front matter out of the MDX escapes so YAML values are never altered
      const frontMatter = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(fileContent)?.[0] ?? '';
      const body = fileContent.slice(frontMatter.length);
      // Split on code fences and inline code spans so we never escape inside them
      const parts = body.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
      return frontMatter + parts.map((part, i) => {
        if (i % 2 === 1) return part; // code block/span — leave verbatim
        if (isMdxSource) part = escapeForMdx(part, fileContent);
        // Escape {identifier} in prose so MDX doesn't evaluate them as JS variables
        // Excludes {#anchor} (heading IDs) and {/* comments */}
        let result = part.replace(/\{([A-Za-z_$][A-Za-z0-9_$]*)\}/g, '\\{$1\\}');
        // Wrap URLs with non-numeric ports in backticks (e.g. https://server:port/...)
        // remark/MDX URL parser rejects these — wrapping as inline code avoids parsing
        result = result.replace(
          /(?<![`\]]|\]\()https?:\/\/[a-zA-Z0-9._%-]+:[a-zA-Z][a-zA-Z0-9_-]*(?:\/[^\s"'<>`)\n]*)?/g,
          (match) => `\`${match}\``
        );
        return result;
      }).join('');
    },
  },
  favicon: 'img/continuous-favicon.ico',
  // Web-font fallbacks for the Continuous brand fonts (Kaleko / BDO Grotesk are
  // licensed; Poppins/Inter approximate them for display/body, JetBrains Mono for code).
  stylesheets: [
    'https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  ],
  organizationName: 'Continuous',
  projectName: 'help-landing-page',
  // OpenSearch: allows browsers to use this site as a built-in search engine
  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'search',
        type: 'application/opensearchdescription+xml',
        title: 'SMA Technologies Help',
        href: '/opensearch.xml',
      },
    },
  ],
  themeConfig: {
    navbar: {
//      title: 'Home',
      logo: {
        alt: 'Continuous',
        src: 'img/continuous-horizontal-blue.png',
        // The brand mark is navy (#01111f) and disappears against the dark
        // theme background, so dark mode gets the white lockup.
        srcDark: 'img/continuous-horizontal-white.png',
        href: 'https://continuous.com',
      },
      items: [
                 {
          href: 'https://community.smatechnologies.com/',
          label: 'Community & Learning',
          position: 'right',
        },   
        {
           href: 'https://smatech2.my.site.com/SMASupportPortal',
          label: 'Support Portal',
          position: 'right',
        },
        {
          href: 'https://github.com/smatechnologies',
          label: 'Innovation Lab',
          position: 'right',
          className: 'navbar-hide-1',
        },
        {
          href: 'https://help.smatechnologies.com/opcon/core/api/25-1',
          label: "REST API",
          position: 'right',
          className: 'navbar-hide-2',
        },
        {
          to: '/',
          label: 'Help',
        },
        {
          type: "docsVersionDropdown",
          position: "left",
          docsPluginId: 'opcon-docs',
          dropdownItemsAfter: [
            ...Object.entries(VersionsArchived).map(
              ([versionName, versionUrl]) => ({
                label: versionName,
                href: versionUrl,
              })
            ),
          ],
        },
        {
          to: '/integrations/',
          label: 'Integrations',
          position: 'left',
        },
        {
          href: '/opcon/deploy/',
          label: 'Deploy',
          position: 'left',
          className: 'navbar-hide-4',
        },
        {
          href: '/opcon-relay/',
          label: 'Relay',
          position: 'left',
          className: 'navbar-hide-3',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          to: '/opcon/contributor-guide/',
          label: 'Contributor Guide',
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Continuous.`,
    },
  },
  presets: [
    [
      '@docusaurus/preset-classic',
      {
        docs: {
          breadcrumbs: false,
          routeBasePath: '/',
          sidebarPath: require.resolve('./sidebars.js'),
          editUrl:
            'https://github.com/smatechnologies/landing-page/blob/main',
        },
        theme: {
          customCss: require.resolve('./src/css/custom.css'),
        },
        gtag: {
          trackingID: "G-7XYMFXX81Y",
        },
      },
    ],
  ],
  plugins: [
    [
      require.resolve("@easyops-cn/docusaurus-search-local"),
      {
        // Hashed search index for better performance
        hashed: true,

        // Language support
        language: ["en"],

        // Highlight search terms on target page
        highlightSearchTermsOnTargetPage: true,

        // ENHANCED: Show full explicit paths with clear section labels
        explicitSearchResultPath: true,

        // ENHANCED: Use breadcrumbs for clearer navigation context
        useAllContextsWithNoSearchContext: true,

        // Index configuration
        indexDocs: true,
        indexBlog: false,
        indexPages: true,

        // PRIORITY: Prefer "current" (cloud) version in search results
        // This prioritizes the opcon-docs plugin's current version over older versions
        docsPluginIdForPreferredVersion: "opcon-docs",

        // PRIORITY: Search context - prioritize current version paths
        // Results from /opcon/core/ (current) are ranked higher than /opcon/core/v*.0/
        searchContextByPaths: [
          "/opcon/core/",  // Current version (no version prefix) = highest priority
        ],

        // ENHANCED: Improve search relevance and display
        searchBarShortcutHint: true,
        searchBarPosition: "right",

        // ENHANCED: Limit to 5 most relevant results with expanded context
        searchResultLimits: 5,
        searchResultContextMaxLength: 200,

        // Exclude low-value content to reduce noise in search results:
        // - Contributor guide (internal authoring docs)
        // - Training modules (video-based, low text content)
        // - Oldest archived versions (v22.0, v23.0) — still accessible via URL but not indexed
        ignoreFiles: [
          /opcon\/contributor-guide/,
          /training\//,
          /opcon\/core\/v22\.0/,
          /opcon\/core\/v23\.0/,
        ],
      }
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opcon-docs',
        path: '../content/smatechnologies/opcon-docs/docs',
        routeBasePath: 'opcon/core',
        sidebarPath: require.resolve('../content/smatechnologies/opcon-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/opcon-docs/blob/main/',
        lastVersion: "current",
        versions: {
          current: {
            label: "OpCon (Cloud - Current)",
          },
          "26.0": {
            label: "OpCon 26.0 (On-Prem)",
            path: "v26.0",
            banner: "none",
          },
          "25.0": {
            label: "OpCon 25.0 (On-Prem)",
            path: "v25.0",
            banner: "none",
          },
          "23.0": {
            label: "OpCon 23.0 (On-Prem)",
            path: "v23.0",
            banner: "none",
          },
          "22.0": {
            label: "OpCon 22.0 (On-Prem)",
            path: "v22.0",
            banner: "none",
          },
        },
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'wripple-docs',
        path: '../content/smatechnologies/wripple-docs/docs',
        routeBasePath: 'wripple/',
        sidebarPath: require.resolve('../content/smatechnologies/wripple-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/wripple-docs/blob/main/',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opcon-deploy-docs',
        path: '../content/smatechnologies/opcon-deploy-docs/docs',
        routeBasePath: 'opcon/deploy',
        sidebarPath: require.resolve('../content/smatechnologies/opcon-deploy-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/opcon-deploy-docs/blob/main/',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'docs-contributor-guide',
        path: '../content/smatechnologies/docs-contributor-guide/docs',
        routeBasePath: 'opcon/contributor-guide',
        sidebarPath: require.resolve('../content/smatechnologies/docs-contributor-guide/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/docs-contributor-guide/blob/main/',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opcon-mft-training',
        path: '../content/smatechnologies/opcon-mft-training/docs',
        routeBasePath: 'training/opcon-mft-training',
        sidebarPath: require.resolve('../content/smatechnologies/opcon-mft-training/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/opcon-mft-training/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'vc-rpa-training-guide',
        path: '../content/smatechnologies/vc-rpa-training-guide/docs',
        routeBasePath: 'training/vc-rpa-training-guide',
        sidebarPath: require.resolve('../content/smatechnologies/vc-rpa-training-guide/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/vc-rpa-training-guide/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'guidewire-agent-docs',
        path: '../content/smatechnologies/guidewire-agent-docs/docs',
        routeBasePath: 'opcon/agents/guidewire',
        sidebarPath: require.resolve('../content/smatechnologies/guidewire-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/guidewire-agent-docs/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'ibm-i-agent-1801-docs',
        path: '../content/smatechnologies/ibm-i-agent-1801-docs/docs',
        routeBasePath: 'opcon/agents/ibm-i-1801',
        sidebarPath: require.resolve('../content/smatechnologies/ibm-i-agent-1801-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/ibm-i-agent-1801-docs/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'ibm-i-agent-2101-docs',
        path: '../content/smatechnologies/ibm-i-agent-2101-docs/docs',
        routeBasePath: 'opcon/agents/ibm-i-2101',
        sidebarPath: require.resolve('../content/smatechnologies/ibm-i-agent-2101-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/ibm-i-agent-2101-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'jaspersoft-connector-docs',
        path: '../content/smatechnologies/jaspersoft-connector-docs/docs',
        routeBasePath: 'opcon/connectors/jaspersoft',
        sidebarPath: require.resolve('../content/smatechnologies/jaspersoft-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/jaspersoft-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'java-agent-docs',
        path: '../content/smatechnologies/java-agent-docs/docs',
        routeBasePath: 'opcon/agents/java',
        sidebarPath: require.resolve('../content/smatechnologies/java-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/java-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'jboss-connector-docs',
        path: '../content/smatechnologies/jboss-connector-docs/docs',
        routeBasePath: 'opcon/connectors/jboss',
        sidebarPath: require.resolve('../content/smatechnologies/jboss-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/jboss-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'knowledge-base-docs',
        path: '../content/smatechnologies/knowledge-base-docs/docs',
        routeBasePath: 'opcon/knowledge-base',
        sidebarPath: require.resolve('../content/smatechnologies/knowledge-base-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/knowledge-base-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'mcp-agent-docs',
        path: '../content/smatechnologies/mcp-agent-docs/docs',
        routeBasePath: 'opcon/agents/mcp',
        sidebarPath: require.resolve('../content/smatechnologies/mcp-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/mcp-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'mft-agent-docs',
        path: '../content/smatechnologies/mft-agent-docs/docs',
        routeBasePath: 'opcon/agents/opconmft',
        sidebarPath: require.resolve('../content/smatechnologies/mft-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/mft-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opcon-rpa-docs',
        path: '../content/smatechnologies/opcon-rpa-docs/docs',
        routeBasePath: 'opcon/agents/opcon-rpa',
        sidebarPath: require.resolve('../content/smatechnologies/opcon-rpa-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/opcon-rpa-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'os2200-agent-docs',
        path: '../content/smatechnologies/os2200-agent-docs/docs',
        routeBasePath: 'opcon/agents/os2200',
        sidebarPath: require.resolve('../content/smatechnologies/os2200-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/os2200-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sap-agent-docs',
        path: '../content/smatechnologies/sap-agent-docs/docs',
        routeBasePath: 'opcon/agents/sap',
        sidebarPath: require.resolve('../content/smatechnologies/sap-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/sap-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sap-bw-agent-docs',
        path: '../content/smatechnologies/sap-bw-agent-docs/docs',
        routeBasePath: 'opcon/agents/sap-bw',
        sidebarPath: require.resolve('../content/smatechnologies/sap-bw-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/sap-bw-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sap-data-services-docs',
        path: '../content/smatechnologies/sap-data-services-docs/docs',
        routeBasePath: 'opcon/connectors/sap-data-services',
        sidebarPath: require.resolve('../content/smatechnologies/sap-data-services-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/sap-data-services-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sql-agent-docs',
        path: '../content/smatechnologies/sql-agent-docs/docs',
        routeBasePath: 'opcon/agents/sql',
        sidebarPath: require.resolve('../content/smatechnologies/sql-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/sql-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'tuxedo-art-agent-docs',
        path: '../content/smatechnologies/tuxedo-art-agent-docs/docs',
        routeBasePath: 'opcon/agents/tuxedo-art',
        sidebarPath: require.resolve('../content/smatechnologies/tuxedo-art-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/tuxedo-art-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'unix-agent-docs',
        path: '../content/smatechnologies/unix-agent-docs/docs',
        routeBasePath: 'opcon/agents/unix',
        sidebarPath: require.resolve('../content/smatechnologies/unix-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/unix-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'windows-agent-docs',
        path: '../content/smatechnologies/windows-agent-docs/docs',
        routeBasePath: 'opcon/agents/windows',
        sidebarPath: require.resolve('../content/smatechnologies/windows-agent-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/windows-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'zos-agent-docs',
        path: '../content/smatechnologies/zos-agent-docs/docs',
        routeBasePath: 'opcon/agents/zos',
        sidebarPath: require.resolve('../content/smatechnologies/zos-agent-docs/sidebars.js'),
        editUrl:
           'https://github.com/smatechnologies/zos-agent-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'asysco-amt-connector-docs',
        path: '../content/smatechnologies/asysco-amt-connector-docs/docs',
        routeBasePath: 'opcon/connectors/asysco-amt',
        sidebarPath: require.resolve('../content/smatechnologies/asysco-amt-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/asysco-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'awsec2-connector-docs',
        path: '../content/smatechnologies/awsec2-connector-docs/docs',
        routeBasePath: 'opcon/connectors/awsec2',
        sidebarPath: require.resolve('../content/smatechnologies/awsec2-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/awsec2-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'azurestorage-connector-docs',
        path: '../content/smatechnologies/azurestorage-connector-docs/docs',
        routeBasePath: 'opcon/connectors/azure-storage',
        sidebarPath: require.resolve('../content/smatechnologies/azurestorage-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/azurestorage-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'azurevm-connector-docs',
        path: '../content/smatechnologies/azurevm-connector-docs/docs',
        routeBasePath: 'opcon/connectors/azure-vm',
        sidebarPath: require.resolve('../content/smatechnologies/azurevm-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/azurevm-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'cegid-cbr-connector-docs',
        path: '../content/smatechnologies/cegid-cbr-connector-docs/docs',
        routeBasePath: 'opcon/connectors/cegid-cbr',
        sidebarPath: require.resolve('../content/smatechnologies/cegid-cbr-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/cegid-cbr-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'cegid-orli-connector-docs',
        path: '../content/smatechnologies/cegid-orli-connector-docs/docs',
        routeBasePath: 'opcon/connectors/cegid-orli',
        sidebarPath: require.resolve('../content/smatechnologies/cegid-orli-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/cegid-orli-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'commvault-connector-docs',
        path: '../content/smatechnologies/commvault-connector-docs/docs',
        routeBasePath: 'opcon/connectors/commvault',
        sidebarPath: require.resolve('../content/smatechnologies/commvault-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/commvault-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'continuoustask-controller-docs',
        path: '../content/smatechnologies/continuoustask-controller-docs/docs',
        routeBasePath: 'opcon/connectors/continuoustask-controller',
        sidebarPath: require.resolve('../content/smatechnologies/continuoustask-controller-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/continuoustask-controller-docs/blob/main/',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'corelation-connector-docs',
        path: '../content/smatechnologies/corelation-connector-docs/docs',
        routeBasePath: 'opcon/connectors/corelation',
        sidebarPath: require.resolve('../content/smatechnologies/corelation-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/corelation-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'episys-connector-docs',
        path: '../content/smatechnologies/episys-connector-docs/docs',
        routeBasePath: 'opcon/connectors/episys',
        sidebarPath: require.resolve('../content/smatechnologies/episys-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/episys-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'fics-connector-docs',
        path: '../content/smatechnologies/fics-connector-docs/docs',
        routeBasePath: 'opcon/connectors/fics',
        sidebarPath: require.resolve('../content/smatechnologies/fics-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/fics-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'dna-connector-docs',
        path: '../content/smatechnologies/dna-connector-docs/docs',
        routeBasePath: 'opcon/connectors/fiserv-dna',
        sidebarPath: require.resolve('../content/smatechnologies/dna-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/dna-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'easyvista-connector-docs',
        path: '../content/smatechnologies/easyvista-connector-docs/docs',
        routeBasePath: 'opcon/connectors/easyvista',
        sidebarPath: require.resolve('../content/smatechnologies/easyvista-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/easyvista-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'exigen-connector-docs',
        path: '../content/smatechnologies/exigen-connector-docs/docs',
        routeBasePath: 'opcon/connectors/exigen',
        sidebarPath: require.resolve('../content/smatechnologies/exigen-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/exigen-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'jdedwards-connector-docs',
        path: '../content/smatechnologies/jdedwards-connector-docs/docs',
        routeBasePath: 'opcon/connectors/jdedwards',
        sidebarPath: require.resolve('../content/smatechnologies/jdedwards-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/jdedwards-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'peoplesoft-connector-docs',
        path: '../content/smatechnologies/peoplesoft-connector-docs/docs',
        routeBasePath: 'opcon/connectors/peoplesoft',
        sidebarPath: require.resolve('../content/smatechnologies/peoplesoft-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/peoplesoft-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sapbo-connector-docs',
        path: '../content/smatechnologies/sapbo-connector-docs/docs',
        routeBasePath: 'opcon/connectors/sapbo',
        sidebarPath: require.resolve('../content/smatechnologies/sapbo-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/sapbo-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'servicenow-connector-docs',
        path: '../content/smatechnologies/servicenow-connector-docs/docs',
        routeBasePath: 'opcon/connectors/servicenow',
        sidebarPath: require.resolve('../content/smatechnologies/servicenow-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/servicenow-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'smart-email--docs',
        path: '../content/smatechnologies/smart-email-docs/docs',
        routeBasePath: 'opcon/connectors/smart-email',
        sidebarPath: require.resolve('../content/smatechnologies/smart-email-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/smart-email-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'symphonysummit-connector--docs',
        path: '../content/smatechnologies/symphonysummit-connector-docs/docs',
        routeBasePath: 'opcon/connectors/symphonysummit',
        sidebarPath: require.resolve('../content/smatechnologies/symphonysummit-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/symphonysummit-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'unikix-connector-docs',
        path: '../content/smatechnologies/unikix-connector-docs/docs',
        routeBasePath: 'opcon/connectors/unikix',
        sidebarPath: require.resolve('../content/smatechnologies/unikix-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/unikix-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'vmware-connector-docs',
        path: '../content/smatechnologies/vmware-connector-docs/docs',
        routeBasePath: 'opcon/connectors/vmware',
        sidebarPath: require.resolve('../content/smatechnologies/vmware-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/vmware-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'webservices-connector-docs',
        path: '../content/smatechnologies/webservices-connector-docs/docs',
        routeBasePath: 'opcon/connectors/webservices',
        sidebarPath: require.resolve('../content/smatechnologies/webservices-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/webservices-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'wsus-connector-docs',
        path: '../content/smatechnologies/wsus-connector-docs/docs',
        routeBasePath: 'opcon/connectors/wsus',
        sidebarPath: require.resolve('../content/smatechnologies/wsus-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/wsus-connector-docs/main/blob',

      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'xp2-connector-docs',
        path: '../content/smatechnologies/xp2-connector-docs/docs',
        routeBasePath: 'opcon/connectors/xp2',
        sidebarPath: require.resolve('../content/smatechnologies/xp2-connector-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/xp2-connector-docs/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'ease-acs-docs',
        path: '../content/smatechnologies/ease-acs-docs/docs',
        routeBasePath: 'opcon/connectors/ease-acs-docs',
        sidebarPath: require.resolve('../content/smatechnologies/ease-acs-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/ease-acs-docs/main/blob',

      },
    ],
            [
      '@docusaurus/plugin-content-docs',
      {
        id: 'asyscoamt-acs-docs',
        path: '../content/smatechnologies/asyscoamt-acs-docs/docs',
        routeBasePath: 'opcon/connectors/asyscoamt-acs',
        sidebarPath: require.resolve('../content/smatechnologies/asyscoamt-acs-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/asyscoamt-acs-docs/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'webservices-acs-docs',
        path: '../content/smatechnologies/webservices-acs-docs/docs',
        routeBasePath: 'opcon/connectors/webservices-acs',
        sidebarPath: require.resolve('../content/smatechnologies/webservices-acs-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/webservices-acs-docs/main/blob',

      },
    ],
        [
      '@docusaurus/plugin-content-docs',
      {
        id: 'acs-kubernetes-docs',
        path: '../content/smatechnologies/acs-kubernetes-docs/docs',
        routeBasePath: 'opcon/connectors/acs-kubernetes',
        sidebarPath: require.resolve('../content/smatechnologies/acs-kubernetes-docs/sidebars.js'),
        editUrl:
            'https://github.com/smatechnologies/acs-kubernetes-docs/main/blob',

      },
    ],
     [
       '@docusaurus/plugin-content-docs',
       {
       id: 'acs-fiservdna-docs',
         path: '../content/smatechnologies/acs-fiservdna-docs/docs',
         routeBasePath: 'opcon/connectors/acs-fiservdna',
         sidebarPath: require.resolve('../content/smatechnologies/acs-fiservdna-docs/sidebars.js'),
         editUrl:
             'https://github.com/smatechnologies/acs-fiservdna-docs/main/blob',
    
       },
     ],
     [
       '@docusaurus/plugin-content-docs',
       {
       id: 'acs-fiservccm-docs',
         path: '../content/smatechnologies/acs-fiservccm-docs/docs',
         routeBasePath: 'opcon/connectors/acs-fiservccm',
         sidebarPath: require.resolve('../content/smatechnologies/acs-fiservccm-docs/sidebars.js'),
         editUrl:
             'https://github.com/smatechnologies/acs-fiservccm-docs/main/blob',
    
       },
     ],
          [
       '@docusaurus/plugin-content-docs',
       {
       id: 'informatica-onprem-acs-docs',
         path: '../content/smatechnologies/informatica-onprem-acs-docs/docs',
         routeBasePath: 'opcon/connectors/informatica-onprem-acs',
         sidebarPath: require.resolve('../content/smatechnologies/informatica-onprem-acs-docs/sidebars.js'),
         editUrl:
             'https://github.com/smatechnologies/informatica-onprem-acs-docs/main/blob',
    
       },
     ],
],
};

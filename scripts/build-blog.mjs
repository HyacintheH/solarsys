import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_DIR = path.join(ROOT, "content", "blog");
const BLOG_DIR = path.join(ROOT, "blog");
const SITE_URL = (process.env.SITE_URL || "https://solarsys.netlify.app").replace(/\/+$/, "");
const SITE_NAME = "SolarSys";
const AUTHOR = "Hyacinthe Hervé";

export function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function slugify(text = "") {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function parseScalar(raw) {
  const v = raw.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  if (v.startsWith("[") && v.endsWith("]")) {
    return v.slice(1, -1).split(",").map((s) => parseScalar(s)).filter(Boolean);
  }
  return v;
}

export function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) throw new Error("Frontmatter YAML manquant");
  const data = {};
  const lines = match[1].split(/\r?\n/);
  let currentList = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && currentList) {
      const content = item[1].trim();
      const kv = content.match(/^([a-zA-Z_]+)\s*:\s*(.*)$/);
      if (kv) {
        if (currentList.length === 0 || currentList[currentList.length - 1][kv[1]] !== undefined) {
          currentList.push({});
        }
        currentList[currentList.length - 1][kv[1]] = parseScalar(kv[2]);
      } else {
        currentList.push(parseScalar(content));
      }
      continue;
    }
    const kv = line.match(/^([a-zA-Z_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value.trim() === "") {
      data[key] = [];
      currentList = data[key];
    } else {
      data[key] = parseScalar(value);
      currentList = null;
    }
  }
  return {
    data,
    body: raw.slice(match[0].length).trim(),
  };
}

function renderInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) =>
    `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  return out;
}

function renderMarkdown(md) {
  const lines = md.split(/\r?\n/);
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const heading = line.match(/^(#{2,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const id = slugify(heading[2]);
      html.push(`<h${level} id="${escapeHtml(id)}">${renderInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      html.push("<ul>");
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        html.push(`<li>${renderInline(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i++;
      }
      html.push("</ul>");
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      html.push(`<blockquote>${renderInline(quote.join(" "))}</blockquote>`);
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,3})\s+/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) && !/^>\s?/.test(lines[i])) {
      para.push(lines[i].trim());
      i++;
    }
    if (para.length) html.push(`<p>${renderInline(para.join(" "))}</p>`);
  }
  return html.join("\n");
}

function formatDateFr(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

function readingTime(body) {
  const words = body.replace(/[#*_`>\-]/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function readPosts() {
  if (!fs.existsSync(CONTENT_DIR)) return [];
  return fs.readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((file) => {
      const raw = fs.readFileSync(path.join(CONTENT_DIR, file), "utf8");
      const { data, body } = parseFrontmatter(raw);
      const slug = data.slug || path.basename(file, ".md").replace(/^\d{4}-\d{2}-\d{2}-/, "");
      const date = data.date || (file.match(/^(\d{4}-\d{2}-\d{2})/) || [])[1] || "1970-01-01";
      return {
        file,
        title: data.title || slug,
        description: data.description || "",
        date,
        slug,
        tags: Array.isArray(data.tags) ? data.tags : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        canonical: data.canonical || `/blog/${slug}`,
        body,
        readingTime: readingTime(body),
        html: renderMarkdown(body),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

function pageHead({ title, description, canonical, ogType = "website", extra = "", depth }) {
  const prefix = "../".repeat(depth);
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="author" content="${escapeHtml(AUTHOR)}">
  <meta name="robots" content="index, follow">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:locale" content="fr_FR">
  <meta property="og:type" content="${ogType}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(SITE_URL + canonical)}">
  <link rel="canonical" href="${escapeHtml(SITE_URL + canonical)}">
  <link rel="icon" href="${prefix}favicon.ico">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${prefix}css/blog.css">
${extra}
</head>`;
}

function siteHeader(depth) {
  const prefix = "../".repeat(depth);
  return `<header class="blog-header">
  <div class="blog-header-inner">
    <a class="blog-brand" href="${prefix}">SOLARSYS</a>
    <nav class="blog-nav" aria-label="Navigation du blog">
      <a href="${prefix}">Simulateur 3D</a>
      <a href="${depth === 1 ? "./" : "../"}" aria-current="page">Blog</a>
    </nav>
  </div>
</header>`;
}

function siteFooter(depth) {
  const prefix = "../".repeat(depth);
  return `<footer class="blog-footer">
  <p>SolarSys · Observatoire spatial 3D &amp; actualités de l'espace · <a href="${prefix}">Retour au simulateur</a></p>
</footer>`;
}

function generateIndex(posts) {
  const cards = posts.map((p) => `<article class="post-card">
  <div class="post-card-meta">
    <time datetime="${escapeHtml(p.date)}">${escapeHtml(formatDateFr(p.date))}</time>
    <span class="dot">·</span>
    <span>${p.readingTime} min de lecture</span>
  </div>
  <h2><a href="./${escapeHtml(p.slug)}/">${escapeHtml(p.title)}</a></h2>
  <p>${escapeHtml(p.description)}</p>
  <div class="post-tags">${p.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
  <a class="read-more" href="./${escapeHtml(p.slug)}/">Lire l'article →</a>
</article>`).join("\n");

  return `${pageHead({
    title: "Blog spatial | Actualités, télescopes et exploration — SolarSys",
    description: "Actualités spatiales, découvertes astronomiques et décryptages des missions NASA, ESA, Hubble, James Webb et Roman sur le blog de SolarSys.",
    canonical: "/blog",
    depth: 1,
  })}
<body class="blog-page">
${siteHeader(1)}
<main class="blog-main">
  <section class="blog-intro">
    <p class="blog-kicker">JOURNAL DE L'EXPLORATION SPATIALE</p>
    <h1>Le blog de SolarSys</h1>
    <p>Actualités de l'espace, découvertes astronomiques et guides pour explorer l'Univers avec les observations publiques de la NASA, de l'ESA et des grands télescopes.</p>
  </section>
  <section class="post-list" aria-label="Liste des articles">
${cards || '<p class="empty">Aucun article publié pour le moment.</p>'}
  </section>
</main>
${siteFooter(1)}
</body>
</html>
`;
}

function generatePost(post, prev, next, posts) {
  const canonical = post.canonical.startsWith("/") ? post.canonical : `/blog/${post.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.date,
    inLanguage: "fr",
    author: { "@type": "Person", name: AUTHOR },
    publisher: { "@type": "Organization", name: SITE_NAME },
    mainEntityOfPage: { "@type": "WebPage", "@id": SITE_URL + canonical },
    keywords: post.tags.join(", "),
    articleSection: "Espace",
  };
  const sourcesHtml = post.sources.length
    ? `<section class="post-sources">
  <h2>Sources</h2>
  <ul>
${post.sources.map((s) => `    <li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label || s.url)} ↗</a></li>`).join("\n")}
  </ul>
</section>`
    : "";

  const navHtml = `<nav class="post-nav" aria-label="Navigation entre articles">
  <div>${prev ? `<a href="../${escapeHtml(prev.slug)}/">← ${escapeHtml(prev.title)}</a>` : ""}</div>
  <div>${next ? `<a href="../${escapeHtml(next.slug)}/">${escapeHtml(next.title)} →</a>` : ""}</div>
</nav>`;

  const extra = `<script type="application/ld+json">${JSON.stringify(jsonLd, null, 2)}</script>`;

  return `${pageHead({
    title: `${post.title} | Blog SolarSys`,
    description: post.description,
    canonical,
    ogType: "article",
    extra,
    depth: 2,
  })}
<body class="blog-page">
${siteHeader(2)}
<main class="blog-main blog-article-wrap">
  <article class="blog-article" itemscope itemtype="https://schema.org/BlogPosting">
    <div class="post-card-meta">
      <time datetime="${escapeHtml(post.date)}" itemprop="datePublished">${escapeHtml(formatDateFr(post.date))}</time>
      <span class="dot">·</span>
      <span>${post.readingTime} min de lecture</span>
    </div>
    <h1 itemprop="headline">${escapeHtml(post.title)}</h1>
    <p class="post-lead" itemprop="description">${escapeHtml(post.description)}</p>
    <div class="post-tags">${post.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
    <div class="post-body" itemprop="articleBody">
${post.html}
    </div>
${sourcesHtml}
    <div class="post-back">
      <a href="../">← Retour au blog</a>
    </div>
  </article>
${navHtml}
</main>
${siteFooter(2)}
</body>
</html>
`;
}

function generateSitemap(posts) {
  const urls = [
    { loc: `${SITE_URL}/`, lastmod: new Date().toISOString().slice(0, 10), changefreq: "weekly", priority: "1.0" },
    { loc: `${SITE_URL}/blog`, lastmod: posts[0]?.date || new Date().toISOString().slice(0, 10), changefreq: "daily", priority: "0.9" },
    ...posts.map((p) => ({
      loc: `${SITE_URL}${p.canonical.startsWith("/") ? p.canonical : `/blog/${p.slug}`}`,
      lastmod: p.date,
      changefreq: "monthly",
      priority: "0.7",
    })),
  ];
  const entries = urls.map((u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${escapeHtml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function generateRobots() {
  return `User-agent: *
Allow: /
Disallow: /js/
Disallow: /scripts/
Disallow: /content/

Sitemap: ${SITE_URL}/sitemap.xml
`;
}

export function build() {
  const posts = readPosts();
  fs.mkdirSync(BLOG_DIR, { recursive: true });
  fs.writeFileSync(path.join(BLOG_DIR, "index.html"), generateIndex(posts), "utf8");

  const validSlugs = new Set(posts.map((p) => p.slug));
  if (fs.existsSync(BLOG_DIR)) {
    for (const entry of fs.readdirSync(BLOG_DIR, { withFileTypes: true })) {
      if (entry.isDirectory() && !validSlugs.has(entry.name)) {
        fs.rmSync(path.join(BLOG_DIR, entry.name), { recursive: true, force: true });
      }
    }
  }

  posts.forEach((post, index) => {
    const dir = path.join(BLOG_DIR, post.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), generatePost(post, posts[index + 1] || null, posts[index - 1] || null, posts), "utf8");
  });

  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), generateSitemap(posts), "utf8");
  fs.writeFileSync(path.join(ROOT, "robots.txt"), generateRobots(), "utf8");
  return posts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const posts = build();
  console.log(`Blog généré : ${posts.length} article(s), sitemap.xml et robots.txt mis à jour.`);
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, slugify } from "./build-blog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_DIR = path.join(ROOT, "content", "blog");
const DRY_RUN = process.argv.includes("--dry-run");
const DEFAULT_FEEDS = [
  "https://www.nasa.gov/rss/dyn/breaking_news.rss",
  "https://www.esa.int/rssfeed/Our_Activities/Space_Science",
  "https://www.space.com/rss",
];

function decodeEntities(text = "") {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeEntities(m[1]) : "";
}

function clip(text, min, max) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > min ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "") + "…";
}

async function fetchFeed(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "SolarSysBlogBot/1.0 (+https://solarsys.netlify.app)" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} pour ${url}`);
  return res.text();
}

function parseRss(xml, feedUrl) {
  const items = [];
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = tagValue(block, "title");
    const link = tagValue(block, "link");
    const summary = tagValue(block, "description");
    const pubDate = tagValue(block, "pubDate");
    if (!title || !link) continue;
    items.push({
      title,
      link,
      summary,
      pubDate,
      date: pubDate && !Number.isNaN(Date.parse(pubDate))
        ? new Date(pubDate).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      timestamp: pubDate ? Date.parse(pubDate) : 0,
      source: feedUrl.includes("nasa.gov") ? "NASA" : feedUrl.includes("esa.int") ? "ESA" : "Space.com",
    });
  }
  return items;
}

function existingEntries() {
  const slugs = new Set();
  const urls = new Set();
  if (!fs.existsSync(CONTENT_DIR)) return { slugs, urls };
  for (const file of fs.readdirSync(CONTENT_DIR).filter((f) => f.endsWith(".md"))) {
    const raw = fs.readFileSync(path.join(CONTENT_DIR, file), "utf8");
    slugs.add(path.basename(file, ".md").replace(/^\d{4}-\d{2}-\d{2}-/, ""));
    const slugMatch = raw.match(/^slug:\s*"?([^"\r\n]+)"?/m);
    if (slugMatch) slugs.add(slugMatch[1].trim());
    for (const m of raw.matchAll(/url:\s*"?https?:\/\/[^"\s]+"?/g)) {
      urls.add(m[0].replace(/^url:\s*"?/, "").replace(/"$/, ""));
    }
  }
  return { slugs, urls };
}

async function optionalLlmRewrite(item) {
  const apiKey = process.env.LLM_API_KEY;
  const apiUrl = process.env.LLM_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.LLM_MODEL || "gpt-4o-mini";
  if (!apiKey) return null;

  const res = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: "system", content: "Tu es un rédacteur scientifique francophone. Rédige un article de blog SEO de 350 mots maximum en français, structuré avec des H2, sans inventer de faits ni de chiffres absents de la source." },
        { role: "user", content: `Titre source : ${item.title}\nRésumé source : ${item.summary}\nLien source : ${item.link}` },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const json = await res.json();
  return json?.choices?.[0]?.message?.content?.trim() || null;
}

function formatDateFr(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

function buildMarkdown(item, llmBody) {
  const date = item.date;
  const dateFr = formatDateFr(date);
  const slug = slugify(item.title) || `actualite-${date}`;
  const title = clip(`Actualité spatiale du ${dateFr} — ${item.source}`, 50, 60);
  const description = clip(
    `Retrouvez l'essentiel de l'actualité spatiale publiée le ${dateFr} par ${item.source}, avec le lien vers la source officielle et le contexte de cette annonce.`,
    140,
    155
  );
  const body = llmBody || `## L'annonce du jour

Le ${dateFr}, **${item.source}** a publié une nouvelle information sur l'exploration spatiale et l'astronomie. Le titre et le résumé originaux sont repris ci-dessous, fidèlement à la source.

> ${item.title}${item.summary ? ` — ${item.summary}` : ""}

Cette information provient directement du flux public de ${item.source}. Retrouvez le communiqué complet et les crédits image via le lien en bas de cet article.

## Pourquoi suivre cette actualité

Les missions spatiales et les découvertes astronomiques diffusées par les agences permettent de suivre l'évolution de nos connaissances sur le Système solaire, les exoplanètes et l'Univers lointain. SolarSys rassemble ces actualités pour accompagner l'exploration interactive du cosmos.

## Source officielle

Consultez l'article original de ${item.source} pour disposer du contexte complet, des données techniques et des illustrations officielles.`;

  return `---
title: "${title.replace(/"/g, "'")}"
description: "${description.replace(/"/g, "'")}"
date: "${date}"
slug: "${slug}"
tags: ["espace", "actualité", "${item.source.toLowerCase()}"]
sources:
  - label: "${item.source} — ${item.title.replace(/"/g, "'")}"
    url: "${item.link}"
canonical: "/blog/${slug}"
---

${body}
`;
}

async function main() {
  const feeds = (process.env.RSS_FEEDS ? process.env.RSS_FEEDS.split(",") : DEFAULT_FEEDS)
    .map((f) => f.trim()).filter(Boolean);
  const { slugs, urls } = existingEntries();

  const results = await Promise.allSettled(feeds.map(fetchFeed));
  const items = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") items.push(...parseRss(r.value, feeds[i]));
    else console.warn(`Flux indisponible (${feeds[i]}) : ${r.reason.message}`);
  });
  if (items.length === 0) {
    console.log("Aucun flux RSS accessible : aucun article généré.");
    return;
  }

  const cutoff = Date.now() - 45 * 24 * 3600 * 1000;
  const candidate = items
    .filter((it) => !urls.has(it.link) && !slugs.has(slugify(it.title)) && (!it.timestamp || it.timestamp >= cutoff))
    .sort((a, b) => b.timestamp - a.timestamp)[0];

  if (!candidate) {
    console.log("Aucune nouvelle actualité récente à publier (doublons ou flux anciens).");
    return;
  }

  let llmBody = null;
  try {
    llmBody = await optionalLlmRewrite(candidate);
  } catch (err) {
    console.warn(`Réécriture LLM indisponible, fallback éditorial : ${err.message}`);
  }

  const markdown = buildMarkdown(candidate, llmBody);
  if (DRY_RUN) {
    console.log(`--- DRY RUN : ${candidate.date}-${slugify(candidate.title)}.md ---`);
    console.log(markdown);
    return;
  }

  fs.mkdirSync(CONTENT_DIR, { recursive: true });
  const filename = `${candidate.date}-${slugify(candidate.title)}.md`;
  fs.writeFileSync(path.join(CONTENT_DIR, filename), markdown, "utf8");
  build();
  console.log(`Nouvel article généré : content/blog/${filename}`);
}

main().catch((err) => {
  console.error("Erreur génération article :", err);
  process.exit(1);
});

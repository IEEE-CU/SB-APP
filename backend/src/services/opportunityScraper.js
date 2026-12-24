const axios = require("axios");
const parse5 = require("parse5");
const { prisma } = require("../config/prisma");
const sources = require("../config/opportunitySources");
const {
  safeWebUrl,
  isSafeWebUrl,
  createSafeFetchOptions,
} = require("../utils/urlSafety");

// AUD-030: everything the scraper fetches goes through these options - the first URL and
// every redirect hop must be a public http(s) address, and the address actually connected
// to is checked too. Tests inject their own through scrapeSociety's second argument.
const defaultSafeFetch = createSafeFetchOptions();

const REQUEST_TIMEOUT_MS = 15000;
const MAX_ITEMS_PER_SOCIETY = 25;
const MIN_TITLE_LENGTH = 8;
const MAX_TITLE_LENGTH = 160;

const KEYWORDS = [
  "award",
  "scholarship",
  "grant",
  "fellowship",
  "prize",
  "funding",
];

function looksLikeOpportunity(text) {
  const t = text.toLowerCase();
  return (
    t.length >= MIN_TITLE_LENGTH &&
    t.length <= MAX_TITLE_LENGTH &&
    KEYWORDS.some((kw) => t.includes(kw))
  );
}

// AUD-030: a scraped href is untrusted. Only plain web links are kept; javascript:, data:,
// file: and other schemes, links with embedded credentials, and absurdly long ones are
// dropped here, before anything is stored.
function resolveUrl(href, base) {
  return safeWebUrl(href, base);
}

const isBareUrl = (text) => /^(https?:\/\/|www\.)/i.test(text.trim());

/**
 * Some sites (e.g. ieeefoundation.org) link out using the raw URL as the
 * anchor's visible text instead of a human title. Derive something readable
 * from the last path segment instead of showing the URL verbatim.
 */
function humanizeUrl(url) {
  try {
    const { pathname } = new URL(url);
    const slug = pathname.split("/").filter(Boolean).pop() || "";
    const words = slug
      .replace(/\.(html?|php|aspx?)$/i, "")
      .split(/[-_]+/)
      .filter(Boolean);
    if (words.length === 0) return null;
    return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  } catch {
    return null;
  }
}

/** Child nodes, including what a <template> holds. */
const childrenOf = (node) =>
  node.content
    ? [...node.childNodes, ...node.content.childNodes]
    : (node.childNodes ?? []);

// A stack, not recursion: a deeply nested page must not overflow the call stack.
function* descendants(root) {
  const stack = [...childrenOf(root)].reverse();
  while (stack.length) {
    const node = stack.pop();
    yield node;
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
}

/** Every <a href> of the page, in document order, with all the text inside it. */
function* anchorsOf(html) {
  for (const node of descendants(parse5.parse(String(html)))) {
    if (node.tagName !== "a") continue;
    // An SVG link may carry it as xlink:href instead.
    const href =
      node.attrs.find((a) => a.name === "href" && !a.prefix) ??
      node.attrs.find((a) => a.name === "href" && a.prefix === "xlink");
    if (!href) continue;
    let text = "";
    for (const child of descendants(node))
      if (child.nodeName === "#text") text += child.value;
    yield { href: href.value, text };
  }
}

/**
 * Best-effort scrape: looks for anchor tags whose visible text reads like an
 * award/scholarship/grant listing. Structure of these sites is not standardized,
 * so this is a heuristic, not a precise parser per site.
 */
async function scrapeSociety(source, { safeFetch = defaultSafeFetch } = {}) {
  const { society, url } = source;
  const found = new Map();

  try {
    safeFetch.assertUrl(url);
    const { data: html } = await axios.get(url, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; IEEE-SB-APP-Bot/1.0; +https://github.com/IEEE-CU/SB-APP)",
      },
      ...safeFetch.axiosOptions,
    });

    for (const anchor of anchorsOf(html)) {
      if (found.size >= MAX_ITEMS_PER_SOCIETY) break;

      let text = anchor.text.replace(/\s+/g, " ").trim();
      if (!looksLikeOpportunity(text)) continue;

      const link = resolveUrl(anchor.href, url);
      if (!link) continue;

      if (isBareUrl(text)) {
        text = humanizeUrl(link) || text;
      }

      if (!found.has(link)) {
        found.set(link, text);
      }
    }

    return {
      society,
      sourceUrl: url,
      items: Array.from(found, ([link, title]) => ({ title, link })),
      ok: true,
    };
  } catch (error) {
    return {
      society,
      sourceUrl: url,
      items: [],
      ok: false,
      error: error.message,
    };
  }
}

async function scrapeAllSocieties(options) {
  const results = [];

  for (const source of sources) {
    // Sequential, not parallel, to stay polite to external sites.
    // eslint-disable-next-line no-await-in-loop
    const result = await scrapeSociety(source, options);
    results.push(result);

    // Belt and braces: never persist a link that is not a plain web URL.
    result.items = result.items.filter((item) => isSafeWebUrl(item.link));

    if (result.ok && result.items.length > 0) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.all(
        result.items.map((item) =>
          prisma.opportunity.upsert({
            where: {
              society_link: { society: result.society, link: item.link },
            },
            create: {
              society: result.society,
              title: item.title,
              link: item.link,
              sourceUrl: result.sourceUrl,
              scrapedAt: new Date(),
            },
            update: {
              title: item.title,
              sourceUrl: result.sourceUrl,
              scrapedAt: new Date(),
            },
          }),
        ),
      );

      // Drop listings the society page no longer shows. Only done on a
      // successful, non-empty scrape so a failure or broken selector never
      // wipes valid listings.
      await prisma.opportunity.deleteMany({
        where: {
          society: result.society,
          link: { notIn: result.items.map((item) => item.link) },
        },
      });
    }
  }

  return results;
}

module.exports = { scrapeAllSocieties, scrapeSociety };

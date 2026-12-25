"use strict";

// The server's copy of the allowlist in frontend/src/components/ui/RichTextEditor.tsx:
// what is stored is safe to show, whoever called the API.

const { parseFragment, serialize, defaultTreeAdapter } = require("parse5");
const { ValidationError } = require("../db/validation");

const ALLOWED = new Set(
  "p div br strong b em i u h1 h2 h3 h4 ul ol li a blockquote code pre".split(
    " ",
  ),
);
// Removed with everything inside them: their text is not meant for a reader.
const DROPPED = new Set(
  "script style iframe object embed noscript noembed noframes template svg math textarea select title xmp plaintext".split(
    " ",
  ),
);
const LINK = /^(https?:|mailto:|tel:)/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// No real document comes near these. The length also bounds the parser's cost per tag,
// which grows with the square of the number of attributes.
const MAX_LENGTH = 100_000;
const MAX_TAGS = 5000;
// The parser makes far more elements than there are tags: unclosed formatting is reopened
// in every following paragraph. So what it creates is counted too.
const MAX_ELEMENTS = 20_000;
// A reopened element repeats its attributes, so their total size is bounded as well.
const MAX_ATTRIBUTE_TEXT = 2 * MAX_LENGTH;

const tooMuch = () =>
  new ValidationError(["that text is too long or has too much formatting"]);

function parseBounded(value) {
  let elements = 0;
  let attributeText = 0;
  return parseFragment(value, {
    treeAdapter: {
      ...defaultTreeAdapter,
      createElement(tagName, namespace, attrs) {
        elements += 1;
        for (const { name, value: text } of attrs)
          attributeText += name.length + text.length;
        if (elements > MAX_ELEMENTS || attributeText > MAX_ATTRIBUTE_TEXT)
          throw tooMuch();
        return defaultTreeAdapter.createElement(tagName, namespace, attrs);
      },
    },
  });
}
const MAX_DEPTH = 50;

function safeLink(value) {
  // browsers ignore these characters inside a URL: "java<tab>script:" is a script URL
  const url = value.replace(/[\s\p{Cc}]/gu, "");
  return LINK.test(url) || !HAS_SCHEME.test(url);
}

function attributesOf(node) {
  if (node.tagName !== "a") return [];
  const attrs = node.attrs.filter(
    ({ name, value }) =>
      (name === "href" && safeLink(value)) || name === "target",
  );
  if (attrs.some((a) => a.name === "target"))
    attrs.push({ name: "rel", value: "noopener noreferrer" });
  return attrs;
}

/** The node's children with everything outside the allowlist removed or unwrapped. */
function cleanChildren(node, depth) {
  // refused rather than cut off, so nothing is saved with words silently missing
  if (depth > MAX_DEPTH) throw tooMuch();
  const out = [];
  for (const child of node.childNodes ?? []) {
    if (child.nodeName === "#text") {
      out.push(child);
      continue;
    }
    if (!child.tagName || DROPPED.has(child.tagName)) continue;
    const inner = cleanChildren(child, depth + 1);
    if (!ALLOWED.has(child.tagName)) {
      out.push(...inner);
      continue;
    }
    child.attrs = attributesOf(child);
    child.childNodes = inner;
    out.push(child);
  }
  for (const child of out) child.parentNode = node;
  return out;
}

/**
 * Rich text reduced to the allowlist. Missing values, and text with no tags
 * in it (so "a < b & c" stays as typed), comes back unchanged.
 */
function cleanRichText(value) {
  if (value === undefined || value === null) return value;
  // an object would be read by Prisma as a write operator and skip the cleaning
  if (typeof value !== "string")
    throw new ValidationError(["that text must be a string"]);
  if (!/<[a-z!/?]/i.test(value)) return value;
  if (value.length > MAX_LENGTH || value.split("<").length > MAX_TAGS)
    throw tooMuch();
  const fragment = parseBounded(value);
  fragment.childNodes = cleanChildren(fragment, 0);
  return serialize(fragment);
}

module.exports = { cleanRichText };

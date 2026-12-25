"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { cleanRichText } = require("../../src/utils/richText");

test("what the editor produces is kept", () => {
  const html =
    '<h2>Agenda</h2><p><strong>One</strong> &amp; <em>two</em></p><ul><li><a href="https://ieee.org">link</a></li></ul>';
  assert.equal(cleanRichText(html), html);
});

test("scripts, handlers and unsafe links are removed", () => {
  const cases = [
    ['<p onclick="x()">hi<script>alert(1)</script></p>', "<p>hi</p>"],
    ['<img src=x onerror="x()">after', "after"],
    ["<svg><a>in</a></svg>out", "out"],
    ['<a href="java\tscript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="&#106;avascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="data:text/html,x">x</a>', "<a>x</a>"],
    [
      '<a href="/events" target="_blank">x</a>',
      '<a href="/events" target="_blank" rel="noopener noreferrer">x</a>',
    ],
  ];
  for (const [input, expected] of cases)
    assert.equal(cleanRichText(input), expected);
});

test("unknown tags lose the tag and keep the words", () => {
  assert.equal(cleanRichText("<section><span>words</span></section>"), "words");
  assert.equal(cleanRichText("one<div>two</div>"), "one<div>two</div>");
});

test("an object cannot stand in for text", () => {
  for (const value of [{ set: "<script>x</script>" }, ["<b>"], 5])
    assert.throws(() => cleanRichText(value), { name: "ValidationError" });
});

test("text with no tags, and missing values, are left alone", () => {
  assert.equal(cleanRichText("a < b & c > d"), "a < b & c > d");
  assert.equal(cleanRichText(null), null);
  assert.equal(cleanRichText(undefined), undefined);
});

test("deep or enormous markup cannot stall the server", () => {
  assert.equal(
    cleanRichText(`${"<b>".repeat(40)}x`),
    `${"<b>".repeat(40)}x${"</b>".repeat(40)}`,
  );
  assert.throws(() => cleanRichText(`${"<b>".repeat(400)}x`), {
    name: "ValidationError",
  });
  assert.throws(() => cleanRichText("<b>".repeat(20000)), {
    name: "ValidationError",
  });
});

test("reopened formatting and huge attribute lists are refused quickly", () => {
  const unclosed = Array.from({ length: 2000 }, (_, i) => `<b a${i}>`).join("");
  const started = Date.now();
  for (const value of [
    `<p>${unclosed}` + "<p>x".repeat(2000),
    `<p ${"a ".repeat(100_000)}>`,
    `<p><a href="${"x".repeat(50_000)}">` + "<p>x".repeat(3000),
  ])
    assert.throws(() => cleanRichText(value), { name: "ValidationError" });
  assert.ok(Date.now() - started < 3000);
});

// What the scraper reads out of a page's HTML. No network: axios.get is replaced.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const { scrapeSociety } = require("../../src/services/opportunityScraper");

const safeFetch = { assertUrl() {}, axiosOptions: {} };

const scrape = async (html) => {
  mock.method(axios, "get", async () => ({ data: html }));
  const result = await scrapeSociety(
    { society: "X", url: "https://example.org/awards/" },
    { safeFetch },
  );
  mock.restoreAll();
  assert.equal(result.ok, true, result.error);
  return result.items;
};

test("link text includes nested elements and entities, in page order", async () => {
  const items = await scrape(`
    <a href="one">Student <b>Travel</b>&amp; Grant</a>
    <!-- <a href="hidden">Commented out award</a> -->
    <a name="x">An award with no link</a>
    <svg><a xlink:href="svg">A prize drawn in SVG</a></svg>
    <template><a href="/two">Scholarship in a template</a></template>
    <a href="one">A second award for the same link</a>`);
  assert.deepEqual(items, [
    { title: "Student Travel& Grant", link: "https://example.org/awards/one" },
    { title: "A prize drawn in SVG", link: "https://example.org/awards/svg" },
    { title: "Scholarship in a template", link: "https://example.org/two" },
  ]);
});

test("a very deeply nested page does not overflow the stack", async () => {
  const depth = 20000;
  const items = await scrape(
    `${"<div>".repeat(depth)}<a href="deep">${"<i>".repeat(depth)}Deep award`,
  );
  assert.deepEqual(items, [
    { title: "Deep award", link: "https://example.org/awards/deep" },
  ]);
});

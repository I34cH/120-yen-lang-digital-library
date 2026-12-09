import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchPath, readFilters, toSearchParams } from "../src/features/catalog/catalogApi.js";
import { describeAvailability } from "../src/features/catalog/availability.js";
import { buildPageNumbers } from "../src/features/catalog/pagination.js";

const filtersFrom = (query) => readFilters(new URLSearchParams(query));

test("readFilters reads a full search from the URL", () => {
  assert.deepEqual(filtersFrom("q=%20co%20so%20&doc_type=thesis&year_from=2020&year_to=2025&available_only=true&sort=year&page=3"), {
    q: "co so",
    doc_type: "thesis",
    year_from: "2020",
    year_to: "2025",
    available_only: true,
    sort: "year",
    page: 3,
  });
});

test("readFilters drops values it does not recognise", () => {
  assert.deepEqual(filtersFrom("doc_type=magazine&year_from=20x5&year_to=99999&sort=price&page=-4&available_only=yes"), {
    q: "",
    doc_type: "",
    year_from: "",
    year_to: "",
    available_only: false,
    sort: "relevance",
    page: 1,
  });
});

test("toSearchParams leaves out empty values and defaults", () => {
  assert.equal(toSearchParams(filtersFrom("")).toString(), "");
  assert.equal(toSearchParams(filtersFrom("q=sql&page=1&sort=relevance")).toString(), "q=sql");
});

test("buildSearchPath sends an empty keyword as a plain list request", () => {
  assert.equal(buildSearchPath(filtersFrom("")), "/api/v1/documents?page_size=10");
  assert.equal(
    buildSearchPath(filtersFrom("q=cơ sở&available_only=true&page=2")),
    "/api/v1/documents?q=c%C6%A1+s%E1%BB%9F&available_only=true&page=2&page_size=10"
  );
});

test("describeAvailability follows the five cases of spec 5.6", () => {
  assert.equal(describeAvailability({ total: 5, lend_total: 5, lend_available: 2, out_of_service: 0 }), "available");
  assert.equal(describeAvailability({ total: 3, lend_total: 3, lend_available: 0, out_of_service: 1 }), "out");
  assert.equal(describeAvailability({ total: 2, lend_total: 0, lend_available: 0, out_of_service: 0 }), "reference");
  assert.equal(describeAvailability({ total: 2, lend_total: 2, lend_available: 0, out_of_service: 2 }), "unavailable");
  assert.equal(describeAvailability({ total: 0 }), "none");
});

test("describeAvailability treats a title with no availability data as having no copies", () => {
  assert.equal(describeAvailability(undefined), "none");
  assert.equal(describeAvailability(null), "none");
});

test("buildPageNumbers returns full list for small page counts and compact ellipsis for large catalogues", () => {
  assert.deepEqual(buildPageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPageNumbers(1, 10000), [1, 2, "…", 10000]);
  assert.deepEqual(buildPageNumbers(50, 10000), [1, "…", 49, 50, 51, "…", 10000]);
});

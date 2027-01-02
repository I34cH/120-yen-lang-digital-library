import test from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/core/i18n/translate.js";
import {
  localizeAcademicMeta,
  localizeCategory,
  localizeContributorName,
  localizeFaculty,
  localizeLanguage,
  localizePublisher,
  localizeReaderType,
} from "../src/core/i18n/localizeTaxonomy.js";
import vi from "../src/core/i18n/messages/vi.js";
import en from "../src/core/i18n/messages/en.js";

test("translate returns the text of the current language and fills in placeholders", () => {
  assert.equal(translate(en, vi, "nav.search"), "Search");
  assert.equal(translate(vi, vi, "avail.available", { available: 2, total: 5 }), "Còn 2/5 bản");
  assert.equal(translate(vi, vi, "search.count", { count: 0 }), "0 kết quả");
});

test("translate falls back to Vietnamese, then to the key, when a text is missing", () => {
  assert.equal(translate({}, vi, "nav.search"), "Tra cứu");
  assert.equal(translate({}, vi, "no.such.key"), "no.such.key");
  assert.equal(translate(vi, vi, "avail.available"), "Còn {available}/{total} bản");
});

test("Vietnamese and English dictionaries have exactly the same keys", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
});

test("localizeCategory translates seeded DB categories by code or Vietnamese name and keeps custom names intact", () => {
  assert.equal(
    localizeCategory({ code: "KHDL", name: "Khoa học dữ liệu & Học máy" }, "en"),
    "Data Science & Machine Learning"
  );
  assert.equal(localizeCategory("Khoa học dữ liệu & Học máy", "en"), "Data Science & Machine Learning");
  assert.equal(localizeCategory("Khoa học dữ liệu & Học máy", "vi"), "Khoa học dữ liệu & Học máy");
  assert.equal(localizeCategory("Cơ sở dữ liệu & Hệ thống thông tin", "en"), "Databases & Information Systems");
  assert.equal(localizeCategory("Chuyên đề mới tự tạo", "en"), "Chuyên đề mới tự tạo");
});

test("localizeLanguage, localizeFaculty, localizeReaderType, localizeContributorName, and localizeAcademicMeta translate cleanly", () => {
  assert.equal(localizeLanguage("vi", "en"), "Vietnamese");
  assert.equal(localizeLanguage("vi", "vi"), "Tiếng Việt");
  assert.equal(localizeLanguage("en", "vi"), "Tiếng Anh");
  assert.equal(localizeLanguage("en", "en"), "English");

  assert.equal(localizeFaculty("Khoa Toán - Cơ - Tin học", "en"), "Faculty of Mathematics, Mechanics & Informatics");
  assert.equal(localizePublisher("Trung tâm Tư liệu Khoa", "en"), "Faculty Documentation Centre");
  assert.equal(localizePublisher("NXB Đại học Quốc gia Hà Nội", "en"), "VNU Press, Hanoi");
  assert.equal(localizeReaderType("student", "en"), "Student");
  assert.equal(localizeReaderType("student", "vi"), "Sinh viên");

  assert.equal(localizeContributorName("Nhiều tác giả", "en"), "Various authors");
  assert.equal(localizeContributorName("Nhiều tác giả", "vi"), "Nhiều tác giả");
  assert.equal(localizeContributorName("PGS.TS. Nguyễn Văn An", "en"), "PGS.TS. Nguyễn Văn An");

  assert.equal(localizeAcademicMeta("Thạc sĩ", "en"), "Master's");
  assert.equal(localizeAcademicMeta("Chính quy", "en"), "Full-time");
});

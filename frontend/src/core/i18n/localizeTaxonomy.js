// Bilingual localization for database-backed controlled vocabularies (categories,
// faculties, reader types, ISO language codes, collective authors, academic metadata).
// Bibliographic proper titles, abstracts, and personal author names remain in their
// original catalogued script per international library standards (CERN / MIT Primo).

function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const CATEGORY_MAP = new Map([
  // Seeded taxonomy codes + Vietnamese names
  ["csdl", { vi: "Cơ sở dữ liệu & Hệ thống thông tin", en: "Databases & Information Systems" }],
  ["cơ sở dữ liệu & hệ thống thông tin", { vi: "Cơ sở dữ liệu & Hệ thống thông tin", en: "Databases & Information Systems" }],
  ["khdl", { vi: "Khoa học dữ liệu & Học máy", en: "Data Science & Machine Learning" }],
  ["khoa học dữ liệu & học máy", { vi: "Khoa học dữ liệu & Học máy", en: "Data Science & Machine Learning" }],
  ["ls", { vi: "Lịch sử & Tư liệu khoa học", en: "History & Scientific Archives" }],
  ["lịch sử & tư liệu khoa học", { vi: "Lịch sử & Tư liệu khoa học", en: "History & Scientific Archives" }],
  ["lt", { vi: "Lý thuyết & Ngôn ngữ lập trình", en: "Programming Languages & Theory" }],
  ["lý thuyết & ngôn ngữ lập trình", { vi: "Lý thuyết & Ngôn ngữ lập trình", en: "Programming Languages & Theory" }],
  ["toan", { vi: "Toán học ứng dụng", en: "Applied Mathematics" }],
  ["toán học ứng dụng", { vi: "Toán học ứng dụng", en: "Applied Mathematics" }],
  ["vb", { vi: "Văn bản quản lý & Pháp quy", en: "Regulations & Governance" }],
  ["văn bản quản lý & pháp quy", { vi: "Văn bản quản lý & Pháp quy", en: "Regulations & Governance" }],
  // Common academic categories librarians may add later
  ["kỹ thuật phần mềm", { vi: "Kỹ thuật phần mềm", en: "Software Engineering" }],
  ["mạng máy tính & an toàn thông tin", { vi: "Mạng máy tính & An toàn thông tin", en: "Computer Networks & Security" }],
  ["an toàn thông tin", { vi: "An toàn thông tin", en: "Information Security" }],
  ["trí tuệ nhân tạo", { vi: "Trí tuệ nhân tạo", en: "Artificial Intelligence" }],
  ["toán học", { vi: "Toán học", en: "Mathematics" }],
  ["tin học", { vi: "Tin học", en: "Informatics" }],
  ["vật lý", { vi: "Vật lý", en: "Physics" }],
  ["hoá học", { vi: "Hoá học", en: "Chemistry" }],
  ["hóa học", { vi: "Hoá học", en: "Chemistry" }],
  ["sinh học", { vi: "Sinh học", en: "Biology" }],
]);

const FACULTY_MAP = new Map([
  ["bio", { vi: "Khoa Sinh học", en: "Faculty of Biology" }],
  ["khoa sinh học", { vi: "Khoa Sinh học", en: "Faculty of Biology" }],
  ["chem", { vi: "Khoa Hoá học", en: "Faculty of Chemistry" }],
  ["khoa hoá học", { vi: "Khoa Hoá học", en: "Faculty of Chemistry" }],
  ["khoa hóa học", { vi: "Khoa Hoá học", en: "Faculty of Chemistry" }],
  ["it", { vi: "Công nghệ thông tin", en: "Information Technology" }],
  ["công nghệ thông tin", { vi: "Công nghệ thông tin", en: "Information Technology" }],
  ["lib", { vi: "Trung tâm Tư liệu Khoa", en: "Faculty Documentation Centre" }],
  ["trung tâm tư liệu khoa", { vi: "Trung tâm Tư liệu Khoa", en: "Faculty Documentation Centre" }],
  ["mim", { vi: "Khoa Toán - Cơ - Tin học", en: "Faculty of Mathematics, Mechanics & Informatics" }],
  ["khoa toán - cơ - tin học", { vi: "Khoa Toán - Cơ - Tin học", en: "Faculty of Mathematics, Mechanics & Informatics" }],
  ["phy", { vi: "Khoa Vật lý", en: "Faculty of Physics" }],
  ["khoa vật lý", { vi: "Khoa Vật lý", en: "Faculty of Physics" }],
]);

const PUBLISHER_MAP = new Map([
  ["nxb đại học quốc gia hà nội", { vi: "NXB Đại học Quốc gia Hà Nội", en: "VNU Press, Hanoi" }],
  ["nhà xuất bản đại học quốc gia hà nội", { vi: "Nhà xuất bản Đại học Quốc gia Hà Nội", en: "VNU Press, Hanoi" }],
  ["nxb khoa học và kỹ thuật", { vi: "NXB Khoa học và Kỹ thuật", en: "Science and Technics Publishing House" }],
  ["nhà xuất bản khoa học và kỹ thuật", { vi: "Nhà xuất bản Khoa học và Kỹ thuật", en: "Science and Technics Publishing House" }],
  ["nxb giáo dục việt nam", { vi: "NXB Giáo dục Việt Nam", en: "Vietnam Education Publishing House" }],
  ["nhà xuất bản giáo dục việt nam", { vi: "Nhà xuất bản Giáo dục Việt Nam", en: "Vietnam Education Publishing House" }],
  ["nxb thông tin và truyền thông", { vi: "NXB Thông tin và Truyền thông", en: "Information and Communications Publishing House" }],
  ["nxb bách khoa hà nội", { vi: "NXB Bách khoa Hà Nội", en: "Hanoi University of Science and Technology Press" }],
]);

const READER_TYPE_MAP = new Map([
  ["student", { vi: "Sinh viên", en: "Student" }],
  ["sinh viên", { vi: "Sinh viên", en: "Student" }],
  ["lecturer", { vi: "Giảng viên", en: "Lecturer" }],
  ["giảng viên", { vi: "Giảng viên", en: "Lecturer" }],
  ["staff", { vi: "Cán bộ", en: "Staff" }],
  ["cán bộ", { vi: "Cán bộ", en: "Staff" }],
  ["postgraduate", { vi: "Học viên cao học", en: "Postgraduate" }],
  ["học viên cao học", { vi: "Học viên cao học", en: "Postgraduate" }],
  ["phd", { vi: "Nghiên cứu sinh", en: "Doctoral researcher" }],
  ["nghiên cứu sinh", { vi: "Nghiên cứu sinh", en: "Doctoral researcher" }],
]);

const LANGUAGE_MAP = new Map([
  ["vi", { vi: "Tiếng Việt", en: "Vietnamese" }],
  ["vie", { vi: "Tiếng Việt", en: "Vietnamese" }],
  ["tiếng việt", { vi: "Tiếng Việt", en: "Vietnamese" }],
  ["vietnamese", { vi: "Tiếng Việt", en: "Vietnamese" }],
  ["en", { vi: "Tiếng Anh", en: "English" }],
  ["eng", { vi: "Tiếng Anh", en: "English" }],
  ["tiếng anh", { vi: "Tiếng Anh", en: "English" }],
  ["english", { vi: "Tiếng Anh", en: "English" }],
  ["fr", { vi: "Tiếng Pháp", en: "French" }],
  ["fra", { vi: "Tiếng Pháp", en: "French" }],
  ["fre", { vi: "Tiếng Pháp", en: "French" }],
  ["tiếng pháp", { vi: "Tiếng Pháp", en: "French" }],
  ["french", { vi: "Tiếng Pháp", en: "French" }],
  ["de", { vi: "Tiếng Đức", en: "German" }],
  ["deu", { vi: "Tiếng Đức", en: "German" }],
  ["ger", { vi: "Tiếng Đức", en: "German" }],
  ["tiếng đức", { vi: "Tiếng Đức", en: "German" }],
  ["german", { vi: "Tiếng Đức", en: "German" }],
  ["ja", { vi: "Tiếng Nhật", en: "Japanese" }],
  ["jpn", { vi: "Tiếng Nhật", en: "Japanese" }],
  ["tiếng nhật", { vi: "Tiếng Nhật", en: "Japanese" }],
  ["japanese", { vi: "Tiếng Nhật", en: "Japanese" }],
  ["zh", { vi: "Tiếng Trung", en: "Chinese" }],
  ["zho", { vi: "Tiếng Trung", en: "Chinese" }],
  ["chi", { vi: "Tiếng Trung", en: "Chinese" }],
  ["tiếng trung", { vi: "Tiếng Trung", en: "Chinese" }],
  ["chinese", { vi: "Tiếng Trung", en: "Chinese" }],
  ["ru", { vi: "Tiếng Nga", en: "Russian" }],
  ["rus", { vi: "Tiếng Nga", en: "Russian" }],
  ["tiếng nga", { vi: "Tiếng Nga", en: "Russian" }],
  ["russian", { vi: "Tiếng Nga", en: "Russian" }],
  ["vi/en", { vi: "Song ngữ Việt – Anh", en: "Bilingual (Vietnamese / English)" }],
  ["en/vi", { vi: "Song ngữ Việt – Anh", en: "Bilingual (Vietnamese / English)" }],
  ["vi-en", { vi: "Song ngữ Việt – Anh", en: "Bilingual (Vietnamese / English)" }],
  ["en-vi", { vi: "Song ngữ Việt – Anh", en: "Bilingual (Vietnamese / English)" }],
  ["song ngữ", { vi: "Song ngữ", en: "Bilingual" }],
  ["bilingual", { vi: "Song ngữ", en: "Bilingual" }],
  ["multi", { vi: "Đa ngôn ngữ", en: "Multilingual" }],
  ["đa ngôn ngữ", { vi: "Đa ngôn ngữ", en: "Multilingual" }],
  ["multilingual", { vi: "Đa ngôn ngữ", en: "Multilingual" }],
]);

const COLLECTIVE_AUTHOR_MAP = new Map([
  ["nhiều tác giả", { vi: "Nhiều tác giả", en: "Various authors" }],
  ["tập thể tác giả", { vi: "Tập thể tác giả", en: "Collective authors" }],
  ["khuyết danh", { vi: "Khuyết danh", en: "Anonymous" }],
  ["vô danh", { vi: "Khuyết danh", en: "Anonymous" }],
  ["không rõ tác giả", { vi: "Chưa rõ tác giả", en: "Unknown author" }],
  ["chưa rõ tác giả", { vi: "Chưa rõ tác giả", en: "Unknown author" }],
]);

const ACADEMIC_META_MAP = new Map([
  ["cử nhân", { vi: "Cử nhân", en: "Bachelor's" }],
  ["đại học", { vi: "Đại học", en: "Undergraduate" }],
  ["thạc sĩ", { vi: "Thạc sĩ", en: "Master's" }],
  ["cao học", { vi: "Cao học", en: "Master's" }],
  ["tiến sĩ", { vi: "Tiến sĩ", en: "Doctorate" }],
  ["chính quy", { vi: "Chính quy", en: "Full-time" }],
  ["chất lượng cao", { vi: "Chất lượng cao", en: "Honours" }],
  ["tài năng", { vi: "Tài năng", en: "Talented programme" }],
  ["cử nhân khoa học tài năng", { vi: "Cử nhân khoa học tài năng", en: "Talented Science programme" }],
  ["tiên tiến", { vi: "Tiên tiến", en: "Advanced programme" }],
  ["tại chức", { vi: "Tại chức", en: "Part-time" }],
  ["vừa làm vừa học", { vi: "Vừa làm vừa học", en: "Part-time" }],
  ["liên kết quốc tế", { vi: "Liên kết quốc tế", en: "International joint programme" }],
]);

function resolveEntry(map, input, lang) {
  const safeLang = lang === "en" ? "en" : "vi";
  if (!input) return "";
  if (typeof input === "object") {
    const byCode = input.code ? map.get(normalizeKey(input.code)) : null;
    if (byCode) return byCode[safeLang];
    const byName = input.name ? map.get(normalizeKey(input.name)) : null;
    if (byName) return byName[safeLang];
    return String(input.name || input.code || "").trim();
  }
  const raw = String(input).trim();
  if (!raw) return "";
  const entry = map.get(normalizeKey(raw));
  return entry ? entry[safeLang] : raw;
}

export function localizeCategory(category, lang) {
  return resolveEntry(CATEGORY_MAP, category, lang);
}

export function localizeFaculty(faculty, lang) {
  return resolveEntry(FACULTY_MAP, faculty, lang);
}

export function localizePublisher(publisher, lang) {
  if (!publisher) return "";
  const safeLang = lang === "en" ? "en" : "vi";
  const key = normalizeKey(typeof publisher === "object" ? publisher.name || publisher.code : publisher);
  const fromPub = PUBLISHER_MAP.get(key);
  if (fromPub) return fromPub[safeLang];
  const fromFaculty = FACULTY_MAP.get(key);
  if (fromFaculty) return fromFaculty[safeLang];
  return resolveEntry(PUBLISHER_MAP, publisher, lang);
}

export function localizeReaderType(readerType, lang) {
  return resolveEntry(READER_TYPE_MAP, readerType, lang);
}

export function localizeLanguage(codeOrName, lang) {
  return resolveEntry(LANGUAGE_MAP, codeOrName, lang);
}

export function localizeContributorName(name, lang) {
  return resolveEntry(COLLECTIVE_AUTHOR_MAP, name, lang);
}

export function localizeAcademicMeta(value, lang) {
  return resolveEntry(ACADEMIC_META_MAP, value, lang);
}

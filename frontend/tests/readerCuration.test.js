import test from "node:test";
import assert from "node:assert/strict";
import { readReaderTab, validateSuggestionForm } from "../src/features/reader/readerApi.js";
import {
  MAX_IMPORT_BYTES,
  buildQualityQueuePath,
  summarizeBatchUpdateResult,
  validateImportFile,
} from "../src/features/backoffice/curationApi.js";

test("readReaderTab parses valid tabs and falls back to loans for unknown or missing values", () => {
  assert.equal(readReaderTab(new URLSearchParams("tab=holds")), "holds");
  assert.equal(readReaderTab(new URLSearchParams("tab=notifications")), "notifications");
  assert.equal(readReaderTab(new URLSearchParams("tab=unknown")), "loans");
  assert.equal(readReaderTab(new URLSearchParams("")), "loans");
});

test("validateSuggestionForm accepts complete suggestion and flags empty fields", () => {
  assert.deepEqual(
    validateSuggestionForm({
      title: "Giải tích thực và hàm phức",
      author: "Nguyễn Văn A",
      reason: "Tài liệu tham khảo cho học phần K68",
    }),
    {}
  );

  const bad = validateSuggestionForm({ title: " ", author: "", reason: "   " });
  assert.equal(bad.title, "reader.err.titleRequired");
  assert.equal(bad.author, "reader.err.authorRequired");
  assert.equal(bad.reason, "reader.err.reasonRequired");
});

test("validateImportFile enforces .xlsx/.csv extensions and 5 MB size cap", () => {
  assert.equal(validateImportFile({ name: "danh_muc_2026.xlsx", size: 1024 }), "");
  assert.equal(validateImportFile({ name: "BATCH.CSV", size: MAX_IMPORT_BYTES }), "");
  assert.match(validateImportFile(null), /chọn tệp/i);
  assert.match(validateImportFile({ name: "notes.pdf", size: 1024 }), /\.xlsx hoặc \.csv/i);
  assert.match(validateImportFile({ name: "huge.xlsx", size: MAX_IMPORT_BYTES + 1 }), /5 MB/i);
});

test("buildQualityQueuePath omits empty filters and serializes active ones", () => {
  assert.equal(buildQualityQueuePath(), "/api/v1/catalog/quality-queue");
  assert.equal(
    buildQualityQueuePath({ doc_type: "thesis", missing_field: "supervisor", max_score: "70" }),
    "/api/v1/catalog/quality-queue?doc_type=thesis&missing_field=supervisor&max_score=70"
  );
});

test("summarizeBatchUpdateResult uses server updated_count and handles no-op batches cleanly", () => {
  assert.deepEqual(
    summarizeBatchUpdateResult({ batch_edit_id: "batch-1", updated_count: 2 }, 5),
    {
      updatedCount: 2,
      batchEditId: "batch-1",
      toastKind: "success",
      titleKey: "ops.quality.batchApplied",
    }
  );
  assert.deepEqual(
    summarizeBatchUpdateResult({ batch_edit_id: null, updated_count: 0 }, 4),
    {
      updatedCount: 0,
      batchEditId: null,
      toastKind: "info",
      titleKey: "ops.quality.batchNoOp",
    }
  );
  assert.deepEqual(
    summarizeBatchUpdateResult({ batch_edit_id: "batch-2" }, 3),
    {
      updatedCount: 3,
      batchEditId: "batch-2",
      toastKind: "success",
      titleKey: "ops.quality.batchApplied",
    }
  );
});

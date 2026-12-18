import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CHAT_LENGTH,
  MAX_HISTORY_TURNS,
  classifyChatError,
  normalizeChatReply,
  prepareChatRetry,
  trimChatHistory,
  validateChatQuestion,
} from "../src/features/chatbot/chatbotApi.js";

test("validateChatQuestion enforces non-empty text and max length", () => {
  assert.equal(validateChatQuestion("Tìm giáo trình CSDL"), "");
  assert.equal(validateChatQuestion("   "), "chat.err.empty");
  assert.equal(validateChatQuestion("a".repeat(MAX_CHAT_LENGTH + 1)), "chat.err.tooLong");
});

test("trimChatHistory drops error items and keeps only the latest turns", () => {
  const raw = [
    { role: "error", text: "timeout" },
    ...Array.from({ length: 10 }, (_, idx) => ({
      role: idx % 2 === 0 ? "user" : "assistant",
      text: `msg-${idx}`,
    })),
  ];
  const trimmed = trimChatHistory(raw);
  assert.equal(trimmed.length, MAX_HISTORY_TURNS);
  assert.equal(trimmed[0].content, "msg-4");
  assert.equal(trimmed[trimmed.length - 1].content, "msg-9");
});

test("prepareChatRetry removes trailing error without duplicating the user message", () => {
  const messages = [
    { id: "u-1", role: "user", text: "Giờ mở cửa?" },
    { id: "a-1", role: "assistant", text: "Thứ Hai đến thứ Sáu." },
    { id: "u-2", role: "user", text: "Cách gia hạn sách?" },
    { id: "e-2", role: "error", text: "Network error" },
  ];
  const { nextMessages, historyBefore } = prepareChatRetry(messages);
  assert.equal(nextMessages.length, 3);
  assert.equal(nextMessages.filter((m) => m.role === "user").length, 2);
  assert.equal(nextMessages[2].text, "Cách gia hạn sách?");
  assert.equal(historyBefore.length, 2);
  assert.equal(historyBefore[1].role, "assistant");
});

test("normalizeChatReply extracts answer and valid source citations, rejecting empty answers", () => {
  const reply = normalizeChatReply({
    answer: "Thư viện có 2 tài liệu phù hợp.",
    sources: [
      { id: 12, title: "Cơ sở dữ liệu", call_number: "S-TV.012" },
      null,
      { id: null, title: "Quy chế mượn trả" },
    ],
  });
  assert.equal(reply.answer, "Thư viện có 2 tài liệu phù hợp.");
  assert.equal(reply.sources.length, 2);
  assert.equal(reply.sources[0].call_number, "S-TV.012");

  assert.throws(() => normalizeChatReply({ answer: "   " }), /không hợp lệ/i);
});

test("classifyChatError distinguishes M12 422, 429, 503 and network errors", () => {
  assert.equal(classifyChatError({ status: 422 }), "chat.err.invalid");
  assert.equal(classifyChatError({ status: 429 }), "chat.err.rateLimit");
  assert.equal(classifyChatError({ status: 503 }), "chat.err.unavailable");
  assert.equal(classifyChatError(new Error("offline")), "chat.err.network");
});

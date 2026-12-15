import { apiRequest } from "../../core/apiClient.js";

export const MAX_CHAT_LENGTH = 500;
export const MAX_HISTORY_TURNS = 6;

export function validateChatQuestion(raw) {
  const text = String(raw || "").trim();
  if (!text) return "chat.err.empty";
  if (text.length > MAX_CHAT_LENGTH) return "chat.err.tooLong";
  return "";
}

export function trimChatHistory(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim())
    .slice(-MAX_HISTORY_TURNS)
    .map((m) => ({ role: m.role, content: m.text.trim() }));
}

// Strips trailing error messages when retrying so the user's question bubble is never duplicated.
export function prepareChatRetry(messages) {
  const list = Array.isArray(messages) ? [...messages] : [];
  while (list.length > 0 && list[list.length - 1]?.role === "error") {
    list.pop();
  }
  const lastUserIndex = list.findLastIndex((m) => m?.role === "user");
  const historyBefore = lastUserIndex >= 0 ? list.slice(0, lastUserIndex) : list;
  return { nextMessages: list, historyBefore };
}

export function normalizeChatReply(payload) {
  const answer = String(payload?.answer || "").trim();
  if (!answer) {
    throw new Error("Phản hồi từ trợ lý thư viện không hợp lệ.");
  }
  const sources = Array.isArray(payload?.sources)
    ? payload.sources
        .filter((s) => s && (s.id || s.title))
        .map((s) => ({
          id: s.id ?? null,
          title: String(s.title || ""),
          call_number: s.call_number ? String(s.call_number) : "",
        }))
    : [];
  return { answer, sources };
}

// Spec M12 edge cases: distinguish 422 (invalid input), 429 (rate limit), 503 (AI unavailable), and network errors.
export function classifyChatError(error) {
  const status = Number(error?.status);
  if (status === 422) return "chat.err.invalid";
  if (status === 429) return "chat.err.rateLimit";
  if (status === 503) return "chat.err.unavailable";
  return "chat.err.network";
}

export async function sendChatMessage({ question, history = [], lang = "vi" }, token, options) {
  const data = await apiRequest("/api/v1/chat/ask", {
    method: "POST",
    token,
    body: {
      question: String(question).trim(),
      history: trimChatHistory(history),
      lang,
    },
    ...options,
  });
  return normalizeChatReply(data);
}

from typing import Literal

from pydantic import BaseModel, Field, field_validator

ChatLang = Literal["vi", "en"]
ChatRole = Literal["user", "assistant"]
MAX_HISTORY_CONTENT_CHARS = 4000


class ChatHistoryItem(BaseModel):
    role: ChatRole
    content: str

    @field_validator("content")
    @classmethod
    def _strip_and_cap_content(cls, value: str) -> str:
        clean = value.strip()
        if not clean:
            raise ValueError("Nội dung lượt hội thoại không được để trống.")
        # Safely truncate long prior assistant replies to context window instead of rejecting multi-turn chats with 422.
        if len(clean) > MAX_HISTORY_CONTENT_CHARS:
            return clean[:MAX_HISTORY_CONTENT_CHARS]
        return clean


class ChatAskRequest(BaseModel):
    question: str
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=50)
    lang: ChatLang = "vi"

    @field_validator("question")
    @classmethod
    def _validate_question(cls, value: str) -> str:
        clean = value.strip()
        if not clean:
            raise ValueError("Câu hỏi không được để trống.")
        if len(clean) > 500:
            raise ValueError("Câu hỏi tối đa 500 ký tự.")
        return clean


class ChatSourceOut(BaseModel):
    id: int
    title: str
    call_number: str


class ChatAskResponse(BaseModel):
    answer: str
    sources: list[ChatSourceOut] = []

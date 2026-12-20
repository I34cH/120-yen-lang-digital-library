from typing import Literal

from pydantic import BaseModel, Field, field_validator

ChatLang = Literal["vi", "en"]
ChatRole = Literal["user", "assistant"]


class ChatHistoryItem(BaseModel):
    role: ChatRole
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def _strip_content(cls, value: str) -> str:
        clean = value.strip()
        if not clean:
            raise ValueError("Nội dung lượt hội thoại không được để trống.")
        return clean


class ChatAskRequest(BaseModel):
    question: str
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=20)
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

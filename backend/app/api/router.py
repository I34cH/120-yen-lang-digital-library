from fastapi import APIRouter

from backend.app.modules.catalog.router import router as catalog_router
from backend.app.modules.documents.router import router as documents_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(catalog_router)
api_router.include_router(documents_router)

# Đăng ký router của từng module tại đây khi phát triển:
# from app.modules.auth.router import router as auth_router
# api_router.include_router(auth_router)

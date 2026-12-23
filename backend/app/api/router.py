from fastapi import APIRouter

from backend.app.modules.admin.router import router as admin_router
from backend.app.modules.auth.router import router as auth_router
from backend.app.modules.borrowing.router import router as borrowing_router
from backend.app.modules.catalog.admin_router import router as catalog_admin_router
from backend.app.modules.catalog.router import router as catalog_router
from backend.app.modules.chat.router import router as chat_router
from backend.app.modules.documents.router import router as documents_router
from backend.app.modules.fines.router import router as fines_router
from backend.app.modules.purchase_requests.router import router as purchase_requests_router
from backend.app.modules.reader.router import router as reader_router
from backend.app.modules.readers.router import router as readers_router
from backend.app.modules.reports.router import router as reports_router
from backend.app.modules.reservations.router import router as reservations_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth_router)
api_router.include_router(borrowing_router)
api_router.include_router(catalog_router)
api_router.include_router(documents_router)
api_router.include_router(catalog_admin_router)
api_router.include_router(reservations_router)
api_router.include_router(fines_router)
api_router.include_router(readers_router)
api_router.include_router(reader_router)
api_router.include_router(purchase_requests_router)
api_router.include_router(admin_router)
api_router.include_router(reports_router)
api_router.include_router(chat_router)

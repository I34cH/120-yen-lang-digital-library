-- 001_sample_data.sql
-- Dữ liệu nền phát triển (không chứa mật khẩu, bí mật hay dữ liệu cá nhân thật).
-- Chạy sau khi đã áp dụng đầy đủ migrations 001..004.

BEGIN;

INSERT INTO reader_types (
    code, name, max_items, loan_days, max_renewals, renew_days,
    max_reservations, hold_days, fine_per_day, lost_fee, card_fee, max_debt
)
VALUES
    ('student', 'Sinh viên', 5, 14, 2, 7, 3, 3, 5000.00, 30000.00, 20000.00, 100000.00),
    ('lecturer', 'Giảng viên', 10, 30, 3, 14, 5, 5, 5000.00, 30000.00, 20000.00, 200000.00),
    ('staff', 'Cán bộ', 7, 21, 2, 7, 3, 3, 5000.00, 30000.00, 20000.00, 150000.00)
ON CONFLICT (code) DO NOTHING;

INSERT INTO faculties (code, name)
VALUES
    ('MIM', 'Khoa Toán - Cơ - Tin học'),
    ('PHY', 'Khoa Vật lý'),
    ('CHEM', 'Khoa Hoá học'),
    ('BIO', 'Khoa Sinh học'),
    ('IT', 'Công nghệ thông tin'),
    ('LIB', 'Trung tâm Tư liệu Khoa')
ON CONFLICT (code) DO NOTHING;

INSERT INTO shelves (code, location)
VALUES
    ('A1-01', 'Tầng 1 - Kệ Sách chuyên ngành'),
    ('A1-02', 'Tầng 1 - Kệ Sách tham khảo'),
    ('B1-11', 'Tầng 2 - Kho Luận văn & Luận án'),
    ('B2-04', 'Tầng 2 - Kho Khoá luận & BCKH'),
    ('C1-01', 'Tầng 3 - Kho Kỷ yếu & Lưu trữ'),
    ('HOLD-01', 'Quầy lưu thông - Kệ giữ chỗ chờ lấy')
ON CONFLICT (code) DO NOTHING;

INSERT INTO categories (code, name)
VALUES
    ('CSDL', 'Cơ sở dữ liệu & Hệ thống thông tin'),
    ('KHDL', 'Khoa học dữ liệu & Học máy'),
    ('TOAN', 'Toán học ứng dụng'),
    ('LT', 'Lý thuyết & Ngôn ngữ lập trình'),
    ('VB', 'Văn bản quản lý & Pháp quy'),
    ('LS', 'Lịch sử & Tư liệu khoa học')
ON CONFLICT (code) DO NOTHING;

COMMIT;

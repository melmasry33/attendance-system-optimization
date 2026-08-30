-- ============================================================
-- Sirin Attendance — إضافة تتبع الموقع + تأمين قاعدة البيانات
-- شغّل هذا الملف مرة واحدة في: Supabase → SQL Editor
-- لا يحذف أي بيانات ولا يؤثر على برنامج الـ Python
-- ============================================================

-- 1) أعمدة الموقع في جدول الحضور
ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS clock_in_lat        DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_in_lng        DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_in_accuracy   DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_in_device     TEXT,
  ADD COLUMN IF NOT EXISTS clock_in_ip         TEXT,
  ADD COLUMN IF NOT EXISTS clock_out_lat       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_out_lng       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_out_accuracy  DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS clock_out_device    TEXT,
  ADD COLUMN IF NOT EXISTS clock_out_ip        TEXT;

-- 2) تأمين الجداول: منع أي كتابة أو قراءة من المتصفح مباشرة
--    (التطبيق يقرأ ويكتب عبر السيرفر بمفتاح service_role الذي يتخطى هذه القيود،
--     وبرنامج الـ Python يتصل بقاعدة البيانات مباشرة فلا يتأثر)
ALTER TABLE employees          ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE payrolls           ENABLE ROW LEVEL SECURITY;
ALTER TABLE users              ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON employees, attendance_records, payrolls, users FROM anon, authenticated;
GRANT ALL ON employees, attendance_records, payrolls, users TO service_role;

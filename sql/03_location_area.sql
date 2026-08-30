-- ============================================================
-- Sirin Attendance — تسجيل اسم المنطقة/المدينة لتصفية برنامج Python
-- شغّل هذا الملف مرة واحدة في: Supabase → SQL Editor
-- لا يحذف أي بيانات
-- ============================================================

ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS clock_in_area  TEXT,
  ADD COLUMN IF NOT EXISTS clock_out_area TEXT;

-- فهرس لتسريع التجميع والفلترة في برنامج Python الرئيسي
CREATE INDEX IF NOT EXISTS idx_attendance_clock_in_area  ON attendance_records(clock_in_area);
CREATE INDEX IF NOT EXISTS idx_attendance_clock_out_area ON attendance_records(clock_out_area);

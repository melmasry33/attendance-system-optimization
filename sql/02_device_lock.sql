-- ============================================================
-- Sirin Attendance — ربط كل جهاز بعامل واحد فقط
-- يمنع أن يسجّل أكثر من عامل (اسم مستخدم مختلف) من نفس الهاتف
-- شغّل هذا الملف مرة واحدة في: Supabase → SQL Editor
-- ============================================================

CREATE TABLE IF NOT EXISTS public.device_bindings (
  device_id   TEXT PRIMARY KEY,
  fingerprint TEXT,
  employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
  first_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_bindings_fp  ON public.device_bindings (fingerprint);
CREATE INDEX IF NOT EXISTS idx_device_bindings_emp ON public.device_bindings (employee_id);

ALTER TABLE public.device_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_bindings FROM anon, authenticated;
GRANT ALL  ON public.device_bindings TO service_role;

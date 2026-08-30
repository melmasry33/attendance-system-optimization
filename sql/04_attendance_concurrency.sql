-- ============================================================
-- Sirin Attendance — تحسين الأداء والتزامن لتسجيل الحضور (punch)
-- شغّل هذا الملف مرة واحدة في: Supabase → SQL Editor
-- لا يحذف أي بيانات ولا يؤثر على برنامج الـ Python
--
-- الهدف:
--   1) منع تسجيل حضور مكرر لنفس العامل في نفس اليوم عند حدوث
--      طلبين متزامنين (race condition) — عبر قيد UNIQUE.
--   2) نقل منطق "تحقّق ثم إدراج/تحديث" إلى إجراء واحد داخل
--      قاعدة البيانات (RPC) يعمل ضمن معاملة واحدة مع قفل صفوف،
--      بدل عدة رحلات شبكة متتالية من السيرفر.
--   3) فهارس تسريع لعمليات البحث المتكرّرة (تسجيل الدخول، التاريخ).
-- ============================================================

-- 1) فهرس فريد يمنع أكثر من سجل حضور للعامل في نفس اليوم
--    (يحمي من التسجيل المزدوج تحت الحمل العالي/الطلبات المتزامنة)
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_employee_date
  ON public.attendance_records (employee_id, date);

-- 2) فهارس تسريع لعمليات البحث الشائعة في مسار تسجيل الحضور
CREATE INDEX IF NOT EXISTS idx_employees_username
  ON public.employees (username);

CREATE INDEX IF NOT EXISTS idx_attendance_date
  ON public.attendance_records (date);

-- 3) إجراء واحد (RPC) يجمع منطق "قفل الجهاز + تسجيل حضور/انصراف"
--    في معاملة واحدة (transaction) مع قفل صفوف (row lock)، لتفادي
--    السباق بين الطلبات المتزامنة ولتقليل رحلات الشبكة من 4-5 إلى واحدة.
--
--    ملاحظات:
--    - لا يتحقق من كلمة المرور (هذا يبقى في كود السيرفر لأن صيغ
--      التجزئة القديمة bcrypt/sha256/نص صريح يصعب إعادة تنفيذها في SQL).
--    - يستقبل بيانات الموقع/الجهاز الجاهزة من السيرفر (بما فيها اسم
--      المنطقة area الذي يُحسب بموازاة عملية البحث عن الموظف).
--    - يُرجع كود حالة نصي (status) يترجمه كود السيرفر إلى رسائل
--      الخطأ العربية الحالية بالضبط، دون تغيير أي نص يراه المستخدم.
CREATE OR REPLACE FUNCTION public.punch_attendance(
  p_employee_id     INTEGER,
  p_date            DATE,
  p_action          TEXT,        -- 'in' | 'out'
  p_device_id       TEXT,
  p_fingerprint     TEXT,        -- may be NULL/''
  p_lat             DOUBLE PRECISION,
  p_lng             DOUBLE PRECISION,
  p_accuracy        DOUBLE PRECISION,
  p_device          TEXT,
  p_ip              TEXT,
  p_area            TEXT
) RETURNS TABLE (status TEXT, owner_name TEXT, clock_time TIMESTAMPTZ)
LANGUAGE plpgsql
AS $$
DECLARE
  v_conflict_employee_id INTEGER;
  v_owner_name           TEXT;
  v_existing_id          BIGINT;
  v_existing_clock_out   TIMESTAMPTZ;
  v_now                  TIMESTAMPTZ := now();
BEGIN
  -- --- قفل الجهاز: كل هاتف مرتبط بعامل واحد فقط ---
  -- نقفل صفوف device_bindings المطابقة لتفادي إدراج متزامن يتجاوز الفحص
  SELECT employee_id INTO v_conflict_employee_id
  FROM public.device_bindings
  WHERE device_id = p_device_id
     OR (p_fingerprint IS NOT NULL AND p_fingerprint <> '' AND fingerprint = p_fingerprint)
  ORDER BY employee_id
  FOR UPDATE;

  IF v_conflict_employee_id IS NOT NULL AND v_conflict_employee_id <> p_employee_id THEN
    SELECT full_name INTO v_owner_name
    FROM public.employees
    WHERE employee_id = v_conflict_employee_id;

    RETURN QUERY SELECT 'device_conflict'::TEXT, v_owner_name, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  INSERT INTO public.device_bindings (device_id, fingerprint, employee_id, last_seen)
  VALUES (p_device_id, NULLIF(p_fingerprint, ''), p_employee_id, v_now)
  ON CONFLICT (device_id) DO UPDATE
    SET fingerprint = COALESCE(NULLIF(EXCLUDED.fingerprint, ''), public.device_bindings.fingerprint),
        last_seen   = v_now
    WHERE public.device_bindings.employee_id = p_employee_id;

  -- --- تسجيل الحضور/الانصراف ---
  IF p_action = 'in' THEN
    -- إدراج مباشر يعتمد على القيد الفريد (employee_id, date) لمنع الازدواج
    -- عند التزامن، بدل فحص وجود السجل ثم إدراجه على دفعتين.
    INSERT INTO public.attendance_records (
      employee_id, date, clock_in, auto_marked,
      clock_in_lat, clock_in_lng, clock_in_accuracy,
      clock_in_device, clock_in_ip, clock_in_area
    ) VALUES (
      p_employee_id, p_date, v_now, false,
      p_lat, p_lng, p_accuracy, p_device, p_ip, p_area
    )
    ON CONFLICT (employee_id, date) DO NOTHING;

    IF NOT FOUND THEN
      RETURN QUERY SELECT 'already_clocked_in'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    RETURN QUERY SELECT 'ok'::TEXT, NULL::TEXT, v_now;
    RETURN;
  END IF;

  IF p_action = 'out' THEN
    -- نقفل صف السجل الحالي لليوم لمنع تحديثين متزامنين لنفس السجل
    SELECT record_id, clock_out INTO v_existing_id, v_existing_clock_out
    FROM public.attendance_records
    WHERE employee_id = p_employee_id AND date = p_date
    FOR UPDATE;

    IF v_existing_id IS NULL THEN
      RETURN QUERY SELECT 'not_clocked_in'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    IF v_existing_clock_out IS NOT NULL THEN
      RETURN QUERY SELECT 'already_clocked_out'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    UPDATE public.attendance_records
    SET clock_out = v_now,
        clock_out_lat = p_lat,
        clock_out_lng = p_lng,
        clock_out_accuracy = p_accuracy,
        clock_out_device = p_device,
        clock_out_ip = p_ip,
        clock_out_area = p_area
    WHERE record_id = v_existing_id;

    RETURN QUERY SELECT 'ok'::TEXT, NULL::TEXT, v_now;
    RETURN;
  END IF;

  RAISE EXCEPTION 'invalid action: %', p_action;
END;
$$;

-- الإجراء يعمل بصلاحيات مالكه (service_role عادة) ويتخطى RLS كما تفعل
-- استدعاءات service_role الحالية من السيرفر — لا تغيير في نموذج الأمان.
REVOKE ALL ON FUNCTION public.punch_attendance FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.punch_attendance TO service_role;

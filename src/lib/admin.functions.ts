import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const adminLogin = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ username: z.string().trim().min(1), password: z.string().min(1) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getAdminClient, verifyPassword, createAdminToken } = await import("./sirin.server");
    const supabase = getAdminClient();
    const { data: user } = await supabase
      .from("users")
      .select("user_id, full_name, password_hash, role")
      .eq("username", data.username)
      .maybeSingle();
    if (!user || !(await verifyPassword(data.password, user.password_hash)))
      throw new Error("بيانات الدخول غير صحيحة");
    return {
      token: await createAdminToken(user.user_id, user.full_name, user.role),
      name: user.full_name,
      role: user.role,
    };
  });

export const listRecords = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        token: z.string(),
        from: z.string(),
        to: z.string(),
        employeeId: z.number().nullable().optional(),
        area: z.string().trim().default(""),
        page: z.number().int().min(0).default(0),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getAdminClient, requireAdmin } = await import("./sirin.server");
    await requireAdmin(data.token);
    const supabase = getAdminClient();
    const size = 50;
    let query = supabase
      .from("attendance_records")
      .select(
        "record_id, date, clock_in, clock_out, total_hours, daily_pay, notes, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_area, clock_out_lat, clock_out_lng, clock_out_accuracy, clock_out_area, employees(employee_id, full_name, job_title)",
        { count: "exact" },
      )
      .gte("date", data.from)
      .lte("date", data.to)
      .order("date", { ascending: false })
      .order("record_id", { ascending: false })
      .range(data.page * size, data.page * size + size - 1);
    if (data.employeeId) query = query.eq("employee_id", data.employeeId);
    if (data.area.trim()) {
      const term = data.area.trim();
      query = query.or(`clock_in_area.ilike.%${term}%,clock_out_area.ilike.%${term}%`);
    }
    const { data: rows, count, error } = await query;
    if (error) throw new Error(error.message);
    return { rows: rows ?? [], count: count ?? 0, size };
  });

export const listWorkers = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ token: z.string(), search: z.string().default("") }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getAdminClient, requireAdmin } = await import("./sirin.server");
    await requireAdmin(data.token);
    const supabase = getAdminClient();
    let query = supabase
      .from("employees")
      .select("employee_id, full_name, username, job_title, hourly_rate, is_supervisor, is_active")
      .order("full_name");
    if (data.search.trim())
      query = query.or(`full_name.ilike.%${data.search.trim()}%,username.ilike.%${data.search.trim()}%`);
    const { data: rows, error } = await query.limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const saveWorker = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        token: z.string(),
        employeeId: z.number().nullable(),
        fullName: z.string().trim().min(1),
        username: z.string().trim().min(1),
        jobTitle: z.string().trim().default(""),
        hourlyRate: z.number().min(0),
        isSupervisor: z.boolean().default(false),
        isActive: z.boolean().default(true),
        password: z.string().default(""),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getAdminClient, requireAdmin, hashPassword } = await import("./sirin.server");
    await requireAdmin(data.token);
    const supabase = getAdminClient();
    const payload: Record<string, unknown> = {
      full_name: data.fullName,
      username: data.username,
      job_title: data.jobTitle,
      hourly_rate: data.hourlyRate,
      is_supervisor: data.isSupervisor,
      is_active: data.isActive,
    };
    if (data.password) payload["password_hash"] = await hashPassword(data.password);

    if (data.employeeId) {
      const { error } = await supabase
        .from("employees")
        .update(payload)
        .eq("employee_id", data.employeeId);
      if (error) throw new Error(error.message);
    } else {
      if (!data.password) throw new Error("كلمة المرور مطلوبة للعامل الجديد");
      const { error } = await supabase.from("employees").insert(payload);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

/** يحرّر ربط الأجهزة لعامل معيّن (عند تغيير الهاتف أو خطأ في التسجيل). */
export const releaseWorkerDevices = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ token: z.string(), employeeId: z.number() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getAdminClient, requireAdmin } = await import("./sirin.server");
    await requireAdmin(data.token);
    const supabase = getAdminClient();
    const { error, count } = await supabase
      .from("device_bindings")
      .delete({ count: "exact" })
      .eq("employee_id", data.employeeId);
    if (error) throw new Error(error.message);
    return { released: count ?? 0 };
  });

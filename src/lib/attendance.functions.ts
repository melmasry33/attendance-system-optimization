import { createServerFn } from "@tanstack/react-start";
import { getRequest, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { resolveArea } from "./geo.functions";

const punchSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative(),
  action: z.enum(["in", "out"]),
  deviceId: z.string().trim().min(1),
  fingerprint: z.string().trim().default(""),
});

export const punch = createServerFn({ method: "POST" })
  .inputValidator((input) => punchSchema.parse(input))
  .handler(async ({ data }) => {
    const { getAdminClient, verifyPassword, romeDate } = await import("./sirin.server");
    const supabase = getAdminClient();

    const { data: employee } = await supabase
      .from("employees")
      .select("employee_id, full_name, password_hash, is_active")
      .eq("username", data.username)
      .maybeSingle();

    if (!employee) throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
    if (!(await verifyPassword(data.password, employee.password_hash)))
      throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
    if (employee.is_active === false) throw new Error("هذا الحساب موقوف، راجع الإدارة");

    // --- قفل الجهاز: كل هاتف مرتبط بعامل واحد فقط ---
    const fp = data.fingerprint || null;
    const orFilter = fp
      ? `device_id.eq.${data.deviceId},fingerprint.eq.${fp}`
      : `device_id.eq.${data.deviceId}`;
    const { data: bindings, error: bindErr } = await supabase
      .from("device_bindings")
      .select("device_id, employee_id")
      .or(orFilter);

    if (!bindErr) {
      const conflict = (bindings ?? []).find((b) => b.employee_id !== employee.employee_id);
      if (conflict) {
        const { data: owner } = await supabase
          .from("employees")
          .select("full_name")
          .eq("employee_id", conflict.employee_id)
          .maybeSingle();
        throw new Error(
          `هذا الهاتف مسجَّل باسم ${owner?.full_name ?? "عامل آخر"}. لا يمكن تسجيل الحضور لأكثر من عامل من نفس الجهاز. راجع الإدارة.`,
        );
      }
      await supabase.from("device_bindings").upsert(
        {
          device_id: data.deviceId,
          fingerprint: fp,
          employee_id: employee.employee_id,
          last_seen: new Date().toISOString(),
        },
        { onConflict: "device_id" },
      );
    }

    let device = "";
    let ip = "";
    try {
      device = (getRequestHeader("user-agent") ?? "").slice(0, 300);
      const req = getRequest();
      ip =
        req.headers.get("cf-connecting-ip") ??
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        "";
    } catch {
      /* headers unavailable */
    }

    const today = romeDate();
    const now = new Date().toISOString();

    const { data: existing } = await supabase
      .from("attendance_records")
      .select("record_id, clock_in, clock_out")
      .eq("employee_id", employee.employee_id)
      .eq("date", today)
      .maybeSingle();

    if (data.action === "in") {
      if (existing) throw new Error("لقد سجّلت حضورك اليوم بالفعل");
      const { area } = await resolveArea({ data: { lat: data.lat, lng: data.lng } });
      const { error } = await supabase.from("attendance_records").insert({
        employee_id: employee.employee_id,
        date: today,
        clock_in: now,
        auto_marked: false,
        clock_in_lat: data.lat,
        clock_in_lng: data.lng,
        clock_in_accuracy: data.accuracy,
        clock_in_device: device,
        clock_in_ip: ip,
        clock_in_area: area,
      });
      if (error) throw new Error(error.message);
      return { name: employee.full_name, action: "in" as const, time: now, area };
    }

    if (!existing) throw new Error("يجب تسجيل الحضور أولاً قبل الانصراف");
    if (existing.clock_out) throw new Error("لقد سجّلت انصرافك اليوم بالفعل");

    const { area } = await resolveArea({ data: { lat: data.lat, lng: data.lng } });
    const { error } = await supabase
      .from("attendance_records")
      .update({
        clock_out: now,
        clock_out_lat: data.lat,
        clock_out_lng: data.lng,
        clock_out_accuracy: data.accuracy,
        clock_out_device: device,
        clock_out_ip: ip,
        clock_out_area: area,
      })
      .eq("record_id", existing.record_id);
    if (error) throw new Error(error.message);

    return { name: employee.full_name, action: "out" as const, time: now, area };
  });

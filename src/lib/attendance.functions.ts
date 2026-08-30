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

type PunchRpcRow = {
  status: "ok" | "device_conflict" | "already_clocked_in" | "already_clocked_out" | "not_clocked_in";
  owner_name: string | null;
  clock_time: string | null;
};

export const punch = createServerFn({ method: "POST" })
  .inputValidator((input) => punchSchema.parse(input))
  .handler(async ({ data }) => {
    const { getAdminClient, verifyPassword, romeDate } = await import("./sirin.server");
    const supabase = getAdminClient();

    // Look up the employee and resolve the area name from GPS coordinates in
    // parallel — resolveArea() hits an external geocoding service, so there is
    // no reason to wait for it before checking credentials.
    const [employeeResult, areaResult, requestInfo] = await Promise.all([
      supabase
        .from("employees")
        .select("employee_id, full_name, password_hash, is_active")
        .eq("username", data.username)
        .maybeSingle(),
      resolveArea({ data: { lat: data.lat, lng: data.lng } }),
      Promise.resolve().then(() => {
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
        return { device, ip };
      }),
    ]);

    const employee = employeeResult.data;
    const area = areaResult.area;
    const { device, ip } = requestInfo;

    if (!employee) throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
    if (!(await verifyPassword(data.password, employee.password_hash)))
      throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
    if (employee.is_active === false) throw new Error("هذا الحساب موقوف، راجع الإدارة");

    const today = romeDate();

    // Single round trip: the RPC atomically handles the device-binding
    // conflict check + upsert and the idempotent clock-in/out, using row
    // locks and a unique constraint (employee_id, date) inside one
    // transaction. This replaces what used to be 4-5 sequential
    // check-then-write network calls (and a check-then-insert race).
    const { data: rows, error } = await supabase.rpc("punch_attendance", {
      p_employee_id: employee.employee_id,
      p_date: today,
      p_action: data.action,
      p_device_id: data.deviceId,
      p_fingerprint: data.fingerprint || null,
      p_lat: data.lat,
      p_lng: data.lng,
      p_accuracy: data.accuracy,
      p_device: device,
      p_ip: ip,
      p_area: area,
    });

    if (error) throw new Error(error.message);

    const result = (rows as PunchRpcRow[] | null)?.[0];
    if (!result) throw new Error("حدث خطأ غير متوقع، حاول مرة أخرى");

    switch (result.status) {
      case "device_conflict":
        throw new Error(
          `هذا الهاتف مسجَّل باسم ${result.owner_name ?? "عامل آخر"}. لا يمكن تسجيل الحضور لأكثر من عامل من نفس الجهاز. راجع الإدارة.`,
        );
      case "already_clocked_in":
        throw new Error("لقد سجّلت حضورك اليوم بالفعل");
      case "not_clocked_in":
        throw new Error("يجب تسجيل الحضور أولاً قبل الانصراف");
      case "already_clocked_out":
        throw new Error("لقد سجّلت انصرافك اليوم بالفعل");
      case "ok":
        return {
          name: employee.full_name,
          action: data.action,
          time: result.clock_time ?? new Date().toISOString(),
          area,
        };
      default:
        throw new Error("حدث خطأ غير متوقع، حاول مرة أخرى");
    }
  });

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { adminClient } from "../_shared/db.ts";
import { tokenMatches } from "../_shared/auth.ts";
import { corsHeaders, errorResponse, json, readJson } from "../_shared/http.ts";
import { isValidDate, parseList, parseRange, parseTotalCars } from "../_shared/validation.ts";

const PAYMENT_FIELDS = ["mada", "visa", "mastercard", "cash"] as const;

/** Owner switch (admin panel). Enforced here, so a hidden value never leaves the server. */
async function paymentsVisible(db: SupabaseClient): Promise<boolean> {
  const { data, error } = await db.from("app_settings").select("value").eq("key", "show_payments_to_accountant").maybeSingle();
  if (error) throw error;
  return data?.value !== false;
}

// Read-only API, with ONE narrow write: the accountant records total cars per day (table daily_totals).
// It never touches employee records (expenses, daily_reports).
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return errorResponse(req, "method_not_allowed", 405);

  // Server-side authorization: only the ACCOUNTANT token is accepted here.
  if (!(await tokenMatches(req.headers.get("x-access-token"), "ACCOUNTANT_ACCESS_TOKEN"))) {
    return errorResponse(req, "unauthorized", 401);
  }

  const body = await readJson(req);
  if (!body) return errorResponse(req, "bad_request", 400);

  try {
    const db = adminClient();

    switch (body.action) {
      case "ping":
        // Lets the frontend learn which role a token belongs to (the URL itself carries no role).
        return json(req, { ok: true });


      case "categories": {
        const { data, error } = await db.from("expense_categories")
          .select("id, name_ar, name_en, name_bn, icon, is_active, sort_order").order("sort_order");
        if (error) throw error;
        return json(req, { categories: data });
      }

      case "summary": {
        const r = parseRange(body);
        if (!r.ok) return errorResponse(req, r.error, 400);
        const [{ data, error }, visible, items] = await Promise.all([
          db.rpc("report_summary", { p_from: r.value.from, p_to: r.value.to }),
          paymentsVisible(db),
          // What was bought under "Other" in this period, so the dashboard can name the items right on the card.
          db.from("expenses").select("id, report_date, amount, payment_method, note_ar, note_en, note_bn, note_src")
            .eq("category_id", "other").gte("report_date", r.value.from).lte("report_date", r.value.to)
            .order("report_date", { ascending: false }).order("id", { ascending: false }).limit(200),
        ]);
        if (error) throw error;
        if (items.error) throw items.error;
        if (!visible && data && typeof data === "object") for (const f of PAYMENT_FIELDS) delete (data as Record<string, unknown>)[f];
        return json(req, { summary: data, other_items: items.data ?? [] });
      }

      case "daily": {
        const r = parseList(body);
        if (!r.ok) return errorResponse(req, r.error, 400);
        const { data, error } = await db.rpc("report_daily", {
          p_from: r.value.from, p_to: r.value.to, p_sort: r.value.sort,
          p_dir: r.value.dir, p_limit: r.value.limit, p_offset: r.value.offset,
        });
        if (error) throw error;
        if (!(await paymentsVisible(db)) && data && Array.isArray(data.rows)) {
          for (const row of data.rows as Record<string, unknown>[]) for (const f of PAYMENT_FIELDS) row[f] = null;
        }
        return json(req, data);
      }

      case "my_total": {
        // The accountant's own recorded count for a day. It is final as soon as it exists.
        if (!isValidDate(body.date)) return errorResponse(req, "invalid_date", 400);
        const [mine, theirs] = await Promise.all([
          db.from("daily_totals").select("total_cars, large_cars, small_cars, breakdown, count_notes, updated_at").eq("report_date", body.date).maybeSingle(),
          db.from("daily_reports").select("employee_total_cars, free_large, free_small").eq("report_date", body.date).maybeSingle(),
        ]);
        if (mine.error) throw mine.error;
        if (theirs.error) throw theirs.error;
        const total = mine.data?.total_cars ?? null;
        // Same blind rule as the table: the employee's number is shown only after the accountant recorded theirs.
        const employee = total !== null ? (theirs.data?.employee_total_cars ?? null) : null;
        return json(req, { total_cars: total, large_cars: mine.data?.large_cars ?? null, small_cars: mine.data?.small_cars ?? null, breakdown: mine.data?.breakdown ?? null, notes: mine.data?.count_notes ?? [], confirmed_at: mine.data?.updated_at ?? null, employee_total_cars: employee, free_large: total !== null ? (theirs.data?.free_large ?? 0) : null, free_small: total !== null ? (theirs.data?.free_small ?? 0) : null, locked: total !== null });
      }

      case "settings": {
        const { data: biz, error: bizErr } = await db.rpc("business_today");
        if (bizErr) throw bizErr;
        return json(req, { show_payments: await paymentsVisible(db), today: biz });
      }

      case "day_entries": {
        if (!isValidDate(body.date)) return errorResponse(req, "invalid_date", 400);
        const { data, error } = await db.from("expenses")
          .select("id, category_id, amount, created_at, payment_method, note_ar, note_en, note_bn, note_src").eq("report_date", body.date)
          .order("created_at", { ascending: true }).limit(1000);
        if (error) throw error;
        return json(req, { entries: data });
      }

      case "set_total_cars": {
        const r = parseTotalCars(body);
        if (!r.ok) return errorResponse(req, r.error, 400);
        const { data: today, error: tErr } = await db.rpc("business_today");
        if (tErr || typeof today !== "string") throw tErr ?? new Error("no_date");
        if (r.value.date > today) return errorResponse(req, "invalid_date", 400);
        // The count is FINAL the moment it is confirmed: the accountant can never edit it afterwards (only the owner can).
        const { data: mine, error: mineErr } = await db.from("daily_totals").select("total_cars").eq("report_date", r.value.date).maybeSingle();
        if (mineErr) throw mineErr;
        if (mine) return errorResponse(req, "count_locked", 409);
        // A plain insert (not an upsert): if two requests race, the database rejects the second one.
        const { data, error } = await db.from("daily_totals")
          .insert({ report_date: r.value.date, total_cars: r.value.total_cars, large_cars: r.value.large_cars ?? null, small_cars: r.value.small_cars ?? null, breakdown: r.value.breakdown ?? null, count_notes: r.value.notes ?? [] })
          .select("report_date, total_cars, large_cars, small_cars").single();
        if (error?.code === "23505") return errorResponse(req, "count_locked", 409);
        if (error) throw error;
        return json(req, { total: data });
      }

      default:
        return errorResponse(req, "unknown_action", 400);
    }
  } catch (e) {
    console.error("accountant-api error", e instanceof Error ? e.message : e);
    return errorResponse(req, "server_error", 500);
  }
});

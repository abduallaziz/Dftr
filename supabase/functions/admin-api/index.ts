import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { adminClient } from "../_shared/db.ts";
import { completeTranslations, inBackground, sourceText, type ItemRow } from "../_shared/items.ts";
import { activeProvider } from "../_shared/translator.ts";
import { buildCountDetails, buildMonthReport, monthRange } from "../_shared/monthly.ts";
import { tokenMatches } from "../_shared/auth.ts";
import { corsHeaders, errorResponse, json, readJson } from "../_shared/http.ts";
import {
  parseCategory, parseDate, parseTransfer, parseTransferAll, parseRange, parseSetting, parseDayEdit, parseExpensePatch, parseId, parseList, parseNewExpense,
} from "../_shared/validation.ts";

const EXP = "id, category_id, amount, report_date, created_at, payment_method, note_ar, note_en, note_bn, note_src";
const DAILY = "report_date, employee_total_cars, free_large, free_small, mada, visa, mastercard, cash";

async function audit(db: SupabaseClient, action: string, table: string, key: string, before: unknown, after: unknown) {
  const { error } = await db.from("audit_log").insert({ action, table_name: table, record_key: key, before: before ?? null, after: after ?? null });
  if (error) throw error;
}

async function countPendingTranslations(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from("expenses").select("id", { count: "exact", head: true })
    .not("note_src", "is", null).or("note_ar.is.null,note_en.is.null,note_bn.is.null");
  if (error) throw error;
  return count ?? 0;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return errorResponse(req, "method_not_allowed", 405);
  if (!(await tokenMatches(req.headers.get("x-access-token"), "ADMIN_ACCESS_TOKEN"))) {
    return errorResponse(req, "unauthorized", 401);
  }
  const body = await readJson(req);
  if (!body) return errorResponse(req, "bad_request", 400);
  if (body.action === "ping") return json(req, { ok: true });

  try {
    const db = adminClient();
    const { data: today, error: tErr } = await db.rpc("business_today");
    if (tErr || typeof today !== "string") throw tErr ?? new Error("no_date");

    switch (body.action) {
      case "get_day": {
        const d = parseDate(body.date);
        if (!d.ok) return errorResponse(req, d.error, 400);
        const [daily, total, expenses, cats] = await Promise.all([
          db.from("daily_reports").select(DAILY).eq("report_date", d.value).maybeSingle(),
          db.from("daily_totals").select("report_date, total_cars, large_cars, small_cars, breakdown, count_notes").eq("report_date", d.value).maybeSingle(),
          db.from("expenses").select(EXP).eq("report_date", d.value).order("created_at", { ascending: true }).limit(1000),
          db.from("expense_categories").select("*").order("sort_order"),
        ]);
        const err = daily.error ?? total.error ?? expenses.error ?? cats.error;
        if (err) throw err;
        return json(req, { today, daily: daily.data, total: total.data, expenses: expenses.data, categories: cats.data });
      }

      case "days": {
        const l = parseList(body);
        if (!l.ok) return errorResponse(req, l.error, 400);
        const { data, error } = await db.rpc("report_daily", {
          p_from: l.value.from, p_to: l.value.to, p_sort: l.value.sort, p_dir: l.value.dir,
          p_limit: l.value.limit, p_offset: l.value.offset,
        });
        if (error) throw error;
        return json(req, data);
      }

      case "update_expense": {
        const p = parseExpensePatch(body);
        if (!p.ok) return errorResponse(req, p.error, 400);
        const { data: before, error: bErr } = await db.from("expenses").select(EXP).eq("id", p.value.id).maybeSingle();
        if (bErr) throw bErr;
        if (!before) return errorResponse(req, "not_found", 404);
        const patch: Record<string, unknown> = {};
        if (p.value.amount !== undefined) patch.amount = p.value.amount;
        if (p.value.category_id !== undefined) patch.category_id = p.value.category_id;
        if (p.value.payment_method !== undefined) patch.payment_method = p.value.payment_method;
        for (const [l, v] of Object.entries(p.value.notes ?? {})) patch[`note_${l}`] = v;
        const { data, error } = await db.from("expenses").update(patch).eq("id", p.value.id).select(EXP).single();
        if (error) {
          if (error.code === "23503") return errorResponse(req, "invalid_category", 400);
          throw error;
        }
        await audit(db, "update", "expenses", String(p.value.id), before, data);
        return json(req, { expense: data });
      }

      case "delete_expense": {
        const id = parseId(body.id);
        if (!id.ok) return errorResponse(req, id.error, 400);
        const { data: before, error: bErr } = await db.from("expenses").select(EXP).eq("id", id.value).maybeSingle();
        if (bErr) throw bErr;
        if (!before) return errorResponse(req, "not_found", 404);
        const { error } = await db.from("expenses").delete().eq("id", id.value);
        if (error) throw error;
        await audit(db, "delete", "expenses", String(id.value), before, null);
        return json(req, { ok: true });
      }

      case "add_expense": {
        const n = parseNewExpense(body);
        if (!n.ok) return errorResponse(req, n.error, 400);
        if (n.value.date > today) return errorResponse(req, "invalid_date", 400);
        const { data, error } = await db.from("expenses").insert({
          category_id: n.value.category_id, amount: n.value.amount, payment_method: n.value.payment_method,
          ...(n.value.item ? { [`note_${n.value.item.lang}`]: n.value.item.text, note_src: n.value.item.lang } : {}),
          report_date: n.value.date, client_key: crypto.randomUUID(),
        }).select(EXP).single();
        if (error) {
          if (error.code === "23503") return errorResponse(req, "invalid_category", 400);
          throw error;
        }
        await audit(db, "insert", "expenses", String(data.id), null, data);
        if (n.value.item) await inBackground(completeTranslations(db, data.id, n.value.item.text, n.value.item.lang));
        return json(req, { expense: data });
      }

      case "save_day": {
        const e = parseDayEdit(body);
        if (!e.ok) return errorResponse(req, e.error, 400);
        if (e.value.date > today) return errorResponse(req, "invalid_date", 400);
        const date = e.value.date;
        if (Object.keys(e.value.daily).length > 0) {
          const { data: before } = await db.from("daily_reports").select(DAILY).eq("report_date", date).maybeSingle();
          const { data, error } = await db.from("daily_reports")
            .upsert({ report_date: date, ...e.value.daily, updated_at: new Date().toISOString() }, { onConflict: "report_date" })
            .select(DAILY).single();
          if (error) throw error;
          await audit(db, before ? "update" : "insert", "daily_reports", date, before, data);
        }
        if (e.value.total_cars !== undefined) {
          const { data: before } = await db.from("daily_totals").select("report_date, total_cars").eq("report_date", date).maybeSingle();
          if (e.value.total_cars === null) {
            if (before) {
              const { error } = await db.from("daily_totals").delete().eq("report_date", date);
              if (error) throw error;
              await audit(db, "delete", "daily_totals", date, before, null);
            }
          } else {
            const { data, error } = await db.from("daily_totals")
              .upsert({ report_date: date, total_cars: e.value.total_cars, large_cars: null, small_cars: null, breakdown: null, updated_at: new Date().toISOString() }, { onConflict: "report_date" })
              .select("report_date, total_cars").single();
            if (error) throw error;
            await audit(db, before ? "update" : "insert", "daily_totals", date, before, data);
          }
        }
        return json(req, { ok: true });
      }

      case "delete_day_data": {
        // Removes the daily report (cars/payments) and accountant count for a day. Expenses are deleted one by one.
        const d = parseDate(body.date);
        if (!d.ok) return errorResponse(req, d.error, 400);
        const [dr, dt] = await Promise.all([
          db.from("daily_reports").select(DAILY).eq("report_date", d.value).maybeSingle(),
          db.from("daily_totals").select("report_date, total_cars").eq("report_date", d.value).maybeSingle(),
        ]);
        if (dr.data) {
          const { error } = await db.from("daily_reports").delete().eq("report_date", d.value);
          if (error) throw error;
          await audit(db, "delete", "daily_reports", d.value, dr.data, null);
        }
        if (dt.data) {
          const { error } = await db.from("daily_totals").delete().eq("report_date", d.value);
          if (error) throw error;
          await audit(db, "delete", "daily_totals", d.value, dt.data, null);
        }
        return json(req, { ok: true });
      }

      case "delete_day_all": {
        // Removes EVERYTHING for one day: expenses, the daily report (cars/payments) and the accountant count.
        // The full snapshot is written to the audit log first, so nothing is lost without a trace.
        const d = parseDate(body.date);
        if (!d.ok) return errorResponse(req, d.error, 400);
        const [dr, dt, ex] = await Promise.all([
          db.from("daily_reports").select(DAILY).eq("report_date", d.value).maybeSingle(),
          db.from("daily_totals").select("report_date, total_cars, large_cars, small_cars, breakdown, count_notes").eq("report_date", d.value).maybeSingle(),
          db.from("expenses").select(EXP).eq("report_date", d.value).order("id", { ascending: true }).limit(5000),
        ]);
        const err = dr.error ?? dt.error ?? ex.error;
        if (err) throw err;
        const snapshot = { daily_report: dr.data, accountant_count: dt.data, expenses: ex.data ?? [] };
        if (!dr.data && !dt.data && snapshot.expenses.length === 0) return json(req, { ok: true, deleted: { expenses: 0 } });
        await audit(db, "delete", "day", d.value, snapshot, null);
        const e1 = await db.from("expenses").delete().eq("report_date", d.value);
        if (e1.error) throw e1.error;
        const e2 = await db.from("daily_reports").delete().eq("report_date", d.value);
        if (e2.error) throw e2.error;
        const e3 = await db.from("daily_totals").delete().eq("report_date", d.value);
        if (e3.error) throw e3.error;
        return json(req, { ok: true, deleted: { expenses: snapshot.expenses.length } });
      }

      case "save_category": {
        const c = parseCategory(body);
        if (!c.ok) return errorResponse(req, c.error, 400);
        const { create, ...row } = c.value;
        const { data: before } = await db.from("expense_categories").select("*").eq("id", row.id).maybeSingle();
        if (create && before) return errorResponse(req, "already_exists", 409);
        if (!create && !before) return errorResponse(req, "not_found", 404);
        const { data, error } = await db.from("expense_categories").upsert(row, { onConflict: "id" }).select("*").single();
        if (error) throw error;
        await audit(db, create ? "insert" : "update", "expense_categories", row.id, before, data);
        return json(req, { category: data });
      }

      case "month_report": {
        // Owner's month-end report: income by method, expenses grouped as "amount x count", cash net.
        // A month ("2026-12") or any day / range (from, to): day, month and year views share this report.
        let range = monthRange(body.month);
        if (!range) {
          const r = parseRange(body);
          if (!r.ok) return errorResponse(req, r.error, 400);
          range = r.value;
        }
        const [days, cats, tot] = await Promise.all([
          db.from("daily_reports").select("report_date, free_large, free_small, employee_total_cars, cash, mada, visa, mastercard").gte("report_date", range.from).lte("report_date", range.to),
          db.from("expense_categories").select("id").order("sort_order"),
          db.from("daily_totals").select("report_date, total_cars, breakdown").gte("report_date", range.from).lte("report_date", range.to),
        ]);
        if (days.error) throw days.error;
        if (tot.error) throw tot.error;
        if (cats.error) throw cats.error;
        const rows: Record<string, unknown>[] = [];
        for (let off = 0; ; off += 1000) {
          const { data, error } = await db.from("expenses")
            .select("category_id, amount, payment_method, note_ar, note_en, note_bn, note_src")
            .gte("report_date", range.from).lte("report_date", range.to).order("id").range(off, off + 999);
          if (error) throw error;
          rows.push(...(data ?? []));
          if ((data?.length ?? 0) < 1000) break;
        }
        // Settlement: book balances at the end of the period, transfers inside it, and what is available to transfer now.
        const next = new Date(Date.parse(`${range.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        const [balEnd, balNow, trs, opening] = await Promise.all([
          db.rpc("account_balances", { p_upto: range.to > today ? today : range.to }),
          db.rpc("account_balances", { p_upto: null }),
          db.from("owner_transfers").select("id, source, amount, transferred_at, reference, note")
            .gte("transferred_at", `${range.from}T00:00:00+03:00`).lt("transferred_at", `${next}T00:00:00+03:00`)
            .order("transferred_at", { ascending: false }).limit(1000),
          db.from("app_settings").select("key, value").in("key", ["opening_cash", "opening_card"]),
        ]);
        if (balEnd.error) throw balEnd.error;
        if (balNow.error) throw balNow.error;
        if (trs.error) throw trs.error;
        if (opening.error) throw opening.error;
        const list = (trs.data ?? []) as { id: number; source: "cash" | "card"; amount: number | string }[];
        const sumOf = (src: "cash" | "card") => Math.round(list.filter((x) => x.source === src).reduce((a, x) => a + Number(x.amount), 0) * 100) / 100;
        const op = Object.fromEntries((opening.data ?? []).map((r: { key: string; value: unknown }) => [r.key, Number(r.value) || 0]));
        const settlement = {
          cash_balance: Number(balEnd.data.cash), card_balance: Number(balEnd.data.card),
          transferred_cash: sumOf("cash"), transferred_card: sumOf("card"),
          transferred_total: Math.round((sumOf("cash") + sumOf("card")) * 100) / 100,
          remaining_total: Math.round((Number(balEnd.data.cash) + Number(balEnd.data.card)) * 100) / 100,
          available_cash: Number(balNow.data.cash), available_card: Number(balNow.data.card),
          opening_cash: op.opening_cash ?? 0, opening_card: op.opening_card ?? 0,
          transfers: list.slice(0, 50),
        };
        return json(req, { from: range.from, to: range.to, settlement, count_details: buildCountDetails(tot.data ?? []), ...buildMonthReport(days.data ?? [], rows as never, (cats.data ?? []).map((c: { id: string }) => c.id), Object.fromEntries((tot.data ?? []).map((t: { report_date: string; total_cars: number }) => [t.report_date, t.total_cars]))) });
      }

      case "counts": {
        // Unmasked comparison of both counts (the owner sees what each person recorded).
        const r = parseRange(body);
        if (!r.ok) return errorResponse(req, r.error, 400);
        const [emp, acc] = await Promise.all([
          db.from("daily_reports").select("report_date, employee_total_cars").gte("report_date", r.value.from).lte("report_date", r.value.to).not("employee_total_cars", "is", null),
          db.from("daily_totals").select("report_date, total_cars").gte("report_date", r.value.from).lte("report_date", r.value.to),
        ]);
        if (emp.error) throw emp.error;
        if (acc.error) throw acc.error;
        const byDate = new Map<string, { report_date: string; employee: number | null; accountant: number | null }>();
        for (const e of emp.data ?? []) byDate.set(e.report_date, { report_date: e.report_date, employee: e.employee_total_cars, accountant: null });
        for (const a of acc.data ?? []) {
          const row = byDate.get(a.report_date) ?? { report_date: a.report_date, employee: null, accountant: null };
          row.accountant = a.total_cars;
          byDate.set(a.report_date, row);
        }
        const rows = [...byDate.values()].sort((x, y) => (x.report_date < y.report_date ? 1 : -1));
        return json(req, { rows });
      }

      case "record_transfer": {
        // Registers a transfer the owner already made. The balance check runs inside the database (serialized),
        // so two parallel requests can never spend the same money twice.
        const t = parseTransfer(body);
        if (!t.ok) return errorResponse(req, t.error, 400);
        const { data, error } = await db.rpc("record_transfer", {
          p_source: t.value.source, p_amount: t.value.amount, p_at: t.value.at ?? new Date().toISOString(),
          p_ref: t.value.reference, p_note: t.value.note, p_key: t.value.client_key,
        });
        if (error) throw error;
        return json(req, data);
      }

      case "transfer_all": {
        const t = parseTransferAll(body);
        if (!t.ok) return errorResponse(req, t.error, 400);
        const { data, error } = await db.rpc("record_transfer_all", {
          p_at: t.value.at ?? new Date().toISOString(), p_ref: t.value.reference, p_note: t.value.note,
          p_key_cash: t.value.key_cash, p_key_card: t.value.key_card,
        });
        if (error) throw error;
        return json(req, { transfers: data });
      }

      case "delete_transfer": {
        const id = parseId(body.id);
        if (!id.ok) return errorResponse(req, id.error, 400);
        const { data: before, error: e1 } = await db.from("owner_transfers").select("*").eq("id", id.value).maybeSingle();
        if (e1) throw e1;
        if (!before) return errorResponse(req, "not_found", 404);
        await audit(db, "delete", "owner_transfers", String(id.value), before, null);
        const { error } = await db.from("owner_transfers").delete().eq("id", id.value);
        if (error) throw error;
        return json(req, { ok: true });
      }

      case "translate_pending": {
        // Retry the translation of items that still lack a language (service was down or not configured yet).
        const { data: rows, error } = await db.from("expenses").select("id, note_src, note_ar, note_en, note_bn")
          .not("note_src", "is", null).or("note_ar.is.null,note_en.is.null,note_bn.is.null").order("id", { ascending: true }).limit(15);
        if (error) throw error;
        let completed = 0;
        for (const r of (rows ?? []) as ItemRow[]) {
          const text = sourceText(r);
          if (text && r.note_src && (await completeTranslations(db, r.id, text, r.note_src))) completed++;
        }
        return json(req, { provider: activeProvider(), tried: rows?.length ?? 0, completed, remaining: await countPendingTranslations(db) });
      }

      case "get_settings": {
        const { data, error } = await db.from("app_settings").select("key, value");
        if (error) throw error;
        const map = Object.fromEntries((data ?? []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
        const cutoff = typeof map.day_cutoff_hour === "number" ? map.day_cutoff_hour : 0;
        return json(req, {
          show_payments_to_accountant: map.show_payments_to_accountant !== false, day_cutoff_hour: cutoff, business_today: today,
          translation_provider: activeProvider(), pending_translations: await countPendingTranslations(db),
          opening_cash: Number(map.opening_cash) || 0, opening_card: Number(map.opening_card) || 0,
        });
      }

      case "set_setting": {
        const s = parseSetting(body);
        if (!s.ok) return errorResponse(req, s.error, 400);
        const { data: before } = await db.from("app_settings").select("key, value").eq("key", s.value.key).maybeSingle();
        const { data, error } = await db.from("app_settings")
          .upsert({ key: s.value.key, value: s.value.value, updated_at: new Date().toISOString() }, { onConflict: "key" })
          .select("key, value").single();
        if (error) throw error;
        await audit(db, before ? "update" : "insert", "app_settings", s.value.key, before, data);
        return json(req, { ok: true });
      }

      case "audit": {
        const { data, error } = await db.from("audit_log").select("*").order("id", { ascending: false }).limit(200);
        if (error) throw error;
        return json(req, { entries: data });
      }

      default:
        return errorResponse(req, "unknown_action", 400);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : (e as { message?: string } | null)?.message ?? "";
    console.error("admin-api error", msg || e);
    if (msg.includes("insufficient_balance")) return errorResponse(req, "insufficient_balance", 409);
    if (msg.includes("invalid_transfer")) return errorResponse(req, "invalid_transfer", 400);
    return errorResponse(req, "server_error", 500);
  }
});

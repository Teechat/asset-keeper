import { supabaseAdmin } from "./supabase";
import { calcNextDueDate } from "./reminder-scheduler";

export type CompleteResult =
  | { status: "done"; nextDue: string | null }
  | { status: "already" }
  | { status: "missing" };

/**
 * Marks one reminder done and schedules the next occurrence.
 * The caller must already have checked that the asset belongs to the user.
 * Safe to call twice: only the first call completes the reminder and
 * creates the next one, so a double tap can't create duplicate reminders.
 */
export async function completeReminder(reminderId: string, assetId: string): Promise<CompleteResult> {
  const { data: reminder } = await supabaseAdmin
    .from("reminders")
    .select("*")
    .eq("id", reminderId)
    .eq("asset_id", assetId)
    .maybeSingle();

  if (!reminder) return { status: "missing" };

  const { data: updated, error } = await supabaseAdmin
    .from("reminders")
    .update({ is_completed: true, completed_at: new Date().toISOString() })
    .eq("id", reminderId)
    .eq("is_completed", false)
    .select("id");

  if (error) throw new Error("Failed to complete reminder: " + error.message);
  if (!updated || updated.length === 0) return { status: "already" };

  let nextDue: string | null = null;
  if (reminder.recurrence !== "none") {
    nextDue = calcNextDueDate(
      reminder.due_date,
      reminder.recurrence,
      reminder.recurrence_value,
      reminder.recurrence_unit
    );
    if (nextDue) {
      const { error: insertError } = await supabaseAdmin.from("reminders").insert({
        asset_id: assetId,
        due_date: nextDue,
        recurrence: reminder.recurrence,
        recurrence_value: reminder.recurrence_value,
        recurrence_unit: reminder.recurrence_unit,
        advance_notice_days: reminder.advance_notice_days,
        is_completed: false,
      });
      if (insertError) throw new Error("Failed to schedule next reminder: " + insertError.message);
    }
  }

  return { status: "done", nextDue };
}

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionUserId, notSignedIn } from "@/lib/auth";
import { isUuid } from "@/lib/security";
import { completeReminder } from "@/lib/complete-reminder";
import {
  ValidationError,
  isoDate,
  noticeDays,
  optionalPrice,
  optionalText,
  readJsonObject,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const NOT_FOUND = () => NextResponse.json({ error: "Asset not found" }, { status: 404 });

/** True only if the asset exists and belongs to this user. */
async function ownsAsset(assetId: string, userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("assets")
    .select("id")
    .eq("id", assetId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

// PATCH /api/assets/[id]
//   { action: "update", notes?, itemName?, purchasePrice?, reminderId?, dueDate?, advanceNoticeDays? }
//   { action: "done", reminderId }
export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = getSessionUserId(req);
  if (!userId) return notSignedIn();

  const { id } = await params;
  // Someone else's asset gets the same answer as one that doesn't exist.
  if (!isUuid(id) || !(await ownsAsset(id, userId))) return NOT_FOUND();

  try {
    const body = await readJsonObject(req);

    if (body.action === "update") {
      const assetChanges: Record<string, unknown> = {};
      if (body.notes !== undefined) assetChanges.notes = optionalText(body.notes, "Notes", 1000);
      if (body.itemName !== undefined) assetChanges.item_name = optionalText(body.itemName, "Item", 120);
      if (body.purchasePrice !== undefined) assetChanges.purchase_price = optionalPrice(body.purchasePrice);

      // Reminder fields only apply when the card has an active reminder.
      const reminderChanges: Record<string, unknown> = {};
      const hasReminder = body.reminderId !== undefined && body.reminderId !== null;
      if (hasReminder) {
        if (!isUuid(body.reminderId)) throw new ValidationError("Reminder not recognised");
        if (body.dueDate !== undefined && body.dueDate !== "") reminderChanges.due_date = isoDate(body.dueDate);
        if (body.advanceNoticeDays !== undefined) reminderChanges.advance_notice_days = noticeDays(body.advanceNoticeDays);
      }

      if (Object.keys(assetChanges).length) {
        const { error } = await supabaseAdmin
          .from("assets")
          .update({ ...assetChanges, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("user_id", userId);
        if (error) throw error;
      }

      if (Object.keys(reminderChanges).length) {
        const { error } = await supabaseAdmin
          .from("reminders")
          .update(reminderChanges)
          .eq("id", body.reminderId as string)
          .eq("asset_id", id);
        if (error) throw error;
      }

      return NextResponse.json({ ok: true });
    }

    if (body.action === "done") {
      if (!isUuid(body.reminderId)) throw new ValidationError("Missing reminder");
      const result = await completeReminder(body.reminderId, id);
      if (result.status === "missing") return NextResponse.json({ error: "Reminder not found" }, { status: 404 });
      if (result.status === "already") return NextResponse.json({ ok: true, alreadyDone: true });
      return NextResponse.json({ ok: true, nextDue: result.nextDue });
    }

    throw new ValidationError("Unknown action");
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("Update asset failed:", err);
    return NextResponse.json({ error: "Could not save your changes. Please try again." }, { status: 500 });
  }
}

// DELETE /api/assets/[id] — reminders are removed with it (ON DELETE CASCADE)
export async function DELETE(req: NextRequest, { params }: Params) {
  const userId = getSessionUserId(req);
  if (!userId) return notSignedIn();

  const { id } = await params;
  if (!isUuid(id)) return NOT_FOUND();

  const { data, error } = await supabaseAdmin
    .from("assets")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");

  if (error) {
    console.error("Delete asset failed:", error);
    return NextResponse.json({ error: "Could not delete the asset. Please try again." }, { status: 500 });
  }
  if (!data || data.length === 0) return NOT_FOUND();
  return NextResponse.json({ ok: true });
}

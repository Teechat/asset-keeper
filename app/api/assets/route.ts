import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionUserId, notSignedIn } from "@/lib/auth";
import {
  ValidationError,
  isoDate,
  noticeDays,
  optionalPrice,
  optionalText,
  readJsonObject,
  recurrence,
  recurrenceUnit,
  recurrenceValue,
  requiredText,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

// GET /api/assets — the signed-in user's assets with their reminders
export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return notSignedIn();

  const { data: assets, error } = await supabaseAdmin
    .from("assets")
    .select("*, reminders(*)")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("List assets failed:", error);
    return NextResponse.json({ error: "Could not load your assets. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ assets: assets ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

// POST /api/assets — create an asset and its first reminder for the signed-in user
export async function POST(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return notSignedIn();

  let input;
  try {
    const body = await readJsonObject(req);
    input = {
      name: requiredText(body.name, "Name", 120),
      category: requiredText(body.category, "Category", 40),
      item_name: optionalText(body.item_name, "Item", 120),
      subcategory: optionalText(body.subcategory, "Type", 120),
      notes: optionalText(body.notes, "Notes", 1000),
      purchase_price: optionalPrice(body.purchasePrice),
      due_date: isoDate(body.dueDate),
      recurrence: recurrence(body.recurrence),
      recurrence_value: recurrenceValue(body.recurrenceValue),
      recurrence_unit: recurrenceUnit(body.recurrenceUnit),
      advance_notice_days: noticeDays(body.advanceNoticeDays),
    };
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const { data: asset, error: assetError } = await supabaseAdmin
    .from("assets")
    .insert({
      user_id: userId,
      name: input.name,
      category: input.category,
      item_name: input.item_name,
      subcategory: input.subcategory,
      notes: input.notes,
      purchase_price: input.purchase_price,
    })
    .select()
    .single();

  if (assetError || !asset) {
    console.error("Create asset failed:", assetError);
    return NextResponse.json({ error: "Could not save the asset. Please try again." }, { status: 500 });
  }

  const { data: reminder, error: reminderError } = await supabaseAdmin
    .from("reminders")
    .insert({
      asset_id: asset.id,
      due_date: input.due_date,
      recurrence: input.recurrence,
      recurrence_value: input.recurrence_value,
      recurrence_unit: input.recurrence_unit,
      advance_notice_days: input.advance_notice_days,
      is_completed: false,
    })
    .select()
    .single();

  if (reminderError) {
    console.error("Create reminder failed:", reminderError);
    // Don't leave an asset behind with no reminder.
    await supabaseAdmin.from("assets").delete().eq("id", asset.id).eq("user_id", userId);
    return NextResponse.json({ error: "Could not save the reminder. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ asset, reminder }, { status: 201 });
}

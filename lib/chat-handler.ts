import { messagingApi } from "@line/bot-sdk";
import { supabaseAdmin } from "./supabase";
import { lineClient, buildWelcomeMessage } from "./line";
import { getDaysUntilDue, formatDueDate } from "./reminder-scheduler";
import { createLoginLink, LOGIN_LINK_LIFETIME_MINUTES } from "./auth";
import { completeReminder } from "./complete-reminder";
import { isUuid } from "./security";
import { format, addDays } from "date-fns";
import type { AssetWithReminder } from "./database.types";

// Commands accepted in both Thai and English
const COMMANDS: Record<string, string> = {
  "/add": "add",
  "/เพิ่ม": "add",
  "/list": "list",
  "/รายการ": "list",
  "/today": "today",
  "/วันนี้": "today",
  "/done": "done",
  "/เสร็จ": "done",
  "/delete": "delete",
  "/ลบ": "delete",
  "/dashboard": "dashboard",
  "/แดชบอร์ด": "dashboard",
  "/help": "help",
  "/ช่วยเหลือ": "help",
};

// Create the user on first contact (or refresh their name and picture); return users.id
async function ensureUser(
  lineUserId: string,
  displayName: string,
  pictureUrl?: string
): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from("users")
    .upsert(
      { line_user_id: lineUserId, display_name: displayName, picture_url: pictureUrl ?? null },
      { onConflict: "line_user_id" }
    )
    .select("id")
    .single();

  if (error || !data) throw new Error("Failed to save user: " + error?.message);
  return data.id;
}

// LINE profile lookups can fail (e.g. privacy settings, LINE API hiccup).
// Never let that stop a family member from being registered.
async function getProfileSafe(lineUserId: string) {
  try {
    return await lineClient.getProfile(lineUserId);
  } catch (err) {
    console.error("getProfile failed, using fallback name:", err);
    return { displayName: "LINE user", pictureUrl: undefined as string | undefined };
  }
}

const LINK_NOTE =
  `🔒 This link signs you in on this phone. It works once, for ${LOGIN_LINK_LIFETIME_MINUTES} minutes — don't forward it.\n` +
  `ลิงก์นี้ใช้เข้าสู่ระบบบนโทรศัพท์เครื่องนี้ ใช้ได้ครั้งเดียวภายใน ${LOGIN_LINK_LIFETIME_MINUTES} นาที — อย่าส่งต่อให้ผู้อื่น`;

// Handle a LINE Follow event (user adds the OA)
export async function handleFollow(event: messagingApi.FollowEvent) {
  const lineUserId = event.source.userId!;
  const profile = await getProfileSafe(lineUserId);

  const userId = await ensureUser(lineUserId, profile.displayName, profile.pictureUrl);
  const link = await createLoginLink(userId);

  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [buildWelcomeMessage(profile.displayName, link)],
  });
}

// Handle incoming text messages
export async function handleMessage(event: messagingApi.MessageEvent) {
  if (event.message.type !== "text") return;

  const lineUserId = event.source.userId!;
  const text = event.message.text.trim();
  const lower = text.toLowerCase();

  // Get first word to identify command
  const firstWord = lower.split(/\s+/)[0];
  const command = COMMANDS[firstWord];

  // Ensure user exists
  const profile = await getProfileSafe(lineUserId);
  const userId = await ensureUser(lineUserId, profile.displayName, profile.pictureUrl);

  switch (command) {
    case "add":
      await handleAdd(event, userId);
      break;
    case "list":
      await handleList(event, lineUserId);
      break;
    case "today":
      await handleToday(event, lineUserId);
      break;
    case "dashboard":
      await handleDashboard(event, userId);
      break;
    case "help":
      await handleHelp(event);
      break;
    default:
      // Not a command — send hint
      await lineClient.replyMessage({
        replyToken: event.replyToken,
        messages: [
          {
            type: "text",
            text:
              "I didn't understand that. ไม่เข้าใจครับ\n\n" +
              "Try: /add, /list, /today, /dashboard, /help\n" +
              "ลอง: /เพิ่ม, /รายการ, /วันนี้, /แดชบอร์ด, /ช่วยเหลือ",
            quickReply: {
              items: [
                { type: "action", action: { type: "message", label: "➕ Add", text: "/add" } },
                { type: "action", action: { type: "message", label: "📋 List", text: "/list" } },
                // Asks the bot for a fresh sign-in link rather than putting an ID in a URL
                { type: "action", action: { type: "message", label: "📊 Dashboard", text: "/dashboard" } },
              ],
            },
          },
        ],
      });
  }
}

// /add command — one-time sign-in link that opens the Add form
async function handleAdd(event: messagingApi.MessageEvent, userId: string) {
  const link = await createLoginLink(userId, "add");
  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [
      {
        type: "text",
        text:
          "➕ Add a new asset maintenance reminder:\n" +
          "เพิ่มรายการบำรุงรักษาใหม่:\n\n" +
          "Tap the button below to open the form 👇\n\n" +
          LINK_NOTE,
        quickReply: {
          items: [
            { type: "action", action: { type: "uri", label: "📋 Open Add Form", uri: link } },
          ],
        },
      },
    ],
  });
}

// /list command — show next 10 upcoming reminders
async function handleList(event: messagingApi.MessageEvent, lineUserId: string) {
  const { data: userRow } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("line_user_id", lineUserId)
    .single();

  if (!userRow) {
    await lineClient.replyMessage({
      replyToken: event.replyToken,
      messages: [{ type: "text", text: "Please type /add first to add your first asset." }],
    });
    return;
  }

  const { data: assets } = await supabaseAdmin
    .from("assets")
    .select("*, reminders(*)")
    .eq("user_id", userRow.id)
    .eq("reminders.is_completed", false)
    .order("reminders.due_date", { foreignTable: "reminders", ascending: true })
    .limit(10);

  if (!assets || assets.length === 0) {
    await lineClient.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: "text",
          text:
            "No upcoming reminders! ยังไม่มีรายการ 🎉\n\nType /add to add your first asset.",
          quickReply: {
            items: [
              {
                type: "action",
                action: { type: "message", label: "➕ Add Asset", text: "/add" },
              },
            ],
          },
        },
      ],
    });
    return;
  }

  // Build text list
  const lines: string[] = ["📋 Upcoming Reminders / รายการที่จะถึง:\n"];
  for (const asset of assets as unknown as AssetWithReminder[]) {
    if (!asset.reminders?.length) continue;
    const r = asset.reminders[0];
    const days = getDaysUntilDue(r.due_date);
    const label =
      days < 0
        ? `⚠️ ${Math.abs(days)}d overdue`
        : days === 0
          ? "⚠️ DUE TODAY"
          : `in ${days}d`;
    lines.push(`• ${asset.name} [${asset.category}]\n  📅 ${formatDueDate(r.due_date)} (${label})`);
  }
  lines.push("\nType /dashboard to see all assets");

  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [{ type: "text", text: lines.join("\n") }],
  });
}

// /today command — tasks due within 7 days
async function handleToday(event: messagingApi.MessageEvent, lineUserId: string) {
  const { data: userRow } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("line_user_id", lineUserId)
    .single();

  if (!userRow) {
    await lineClient.replyMessage({
      replyToken: event.replyToken,
      messages: [{ type: "text", text: "No assets yet. Type /add to get started." }],
    });
    return;
  }

  const { data: reminders } = await supabaseAdmin
    .from("reminders")
    .select("*, assets!inner(*)")
    .eq("assets.user_id", userRow.id)
    .eq("is_completed", false)
    .lte("due_date", format(addDays(new Date(), 7), "yyyy-MM-dd"))
    .order("due_date");

  if (!reminders || reminders.length === 0) {
    await lineClient.replyMessage({
      replyToken: event.replyToken,
      messages: [{ type: "text", text: "✅ No tasks due in the next 7 days. ไม่มีรายการในสัปดาห์นี้" }],
    });
    return;
  }

  const lines = reminders.map((r) => {
    const asset = r.assets as unknown as { name: string; category: string };
    const days = getDaysUntilDue(r.due_date);
    const label =
      days <= 0 ? "⚠️ OVERDUE" : days === 1 ? "tomorrow" : `in ${days} days`;
    return `• ${asset.name} — ${formatDueDate(r.due_date)} (${label})`;
  });

  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [
      {
        type: "text",
        text: `📅 Next 7 days / 7 วันข้างหน้า:\n\n${lines.join("\n")}`,
      },
    ],
  });
}

// /dashboard command — one-time sign-in link
async function handleDashboard(event: messagingApi.MessageEvent, userId: string) {
  const link = await createLoginLink(userId);
  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [
      {
        type: "text",
        text: "📊 Open your dashboard: / เปิดแดชบอร์ด:\n\n" + LINK_NOTE,
        quickReply: {
          items: [
            { type: "action", action: { type: "uri", label: "Open Dashboard", uri: link } },
          ],
        },
      },
    ],
  });
}

// /help command
async function handleHelp(event: messagingApi.MessageEvent) {
  await lineClient.replyMessage({
    replyToken: event.replyToken,
    messages: [
      {
        type: "text",
        text:
          "🔧 AssetKeeper Commands:\n\n" +
          "/add • /เพิ่ม — Add new asset\n" +
          "/list • /รายการ — Upcoming reminders\n" +
          "/today • /วันนี้ — Due in 7 days\n" +
          "/dashboard • /แดชบอร์ด — Open full dashboard\n" +
          "/help • /ช่วยเหลือ — Show this help\n\n" +
          "You'll get:\n" +
          "• 📅 Monthly overview on the 1st — full picture of the month\n" +
          "• ⏰ 7 days before due — advance reminder\n" +
          "• 🔔 1 day before due — final reminder",
      },
    ],
  });
}

// Handle postback events (e.g., "Done" button taps)
export async function handlePostback(event: messagingApi.PostbackEvent) {
  const params = new URLSearchParams(event.postback.data);
  const action = params.get("action");
  const reminderId = params.get("reminderId");
  const assetId = params.get("assetId");

  if (action !== "done") return;

  const reply = (text: string) =>
    lineClient.replyMessage({ replyToken: event.replyToken, messages: [{ type: "text", text }] });

  if (!isUuid(reminderId) || !isUuid(assetId)) {
    await reply("Reminder not found. / ไม่พบรายการนี้");
    return;
  }

  // Only the asset's owner can mark it done, even from a forwarded card.
  const { data: owner } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("line_user_id", event.source.userId!)
    .maybeSingle();
  const { data: asset } = owner
    ? await supabaseAdmin
        .from("assets")
        .select("name")
        .eq("id", assetId)
        .eq("user_id", owner.id)
        .maybeSingle()
    : { data: null };

  if (!asset) {
    await reply("Reminder not found. / ไม่พบรายการนี้");
    return;
  }

  const result = await completeReminder(reminderId, assetId);

  if (result.status === "missing") {
    await reply("Reminder not found. / ไม่พบรายการนี้");
  } else if (result.status === "already") {
    await reply(`"${asset.name}" is already marked as done. / รายการนี้ทำเสร็จแล้ว`);
  } else {
    await reply(
      `✅ "${asset.name}" marked as done!\n\n` +
        (result.nextDue
          ? `Next reminder: ${formatDueDate(result.nextDue)}.`
          : "It was a one-time task, so there's no next reminder.")
    );
  }
}

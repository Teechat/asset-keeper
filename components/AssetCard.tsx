"use client";

import { useState } from "react";
import type { AssetWithReminder } from "@/lib/database.types";
import { CATEGORY_EMOJI } from "@/lib/constants";
import { useLang } from "@/lib/lang-context";
import { translations, CATEGORY_NAMES } from "@/lib/i18n";

interface Props {
  asset: AssetWithReminder;
  onRefresh: () => void;
  showAll?: boolean;
}

function getDaysUntil(dueDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDateStr);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

const NOTICE_PRESETS = [1, 3, 7, 14, 30];

function formatDate(str: string): string {
  return new Date(str).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatMoney(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

async function errorMessage(res: Response | null): Promise<string> {
  if (!res) return "Network error. Please check your connection and try again.";
  if (res.status === 401) return "You've been signed out. Type /dashboard in LINE to sign in again.";
  const data = await res.json().catch(() => ({}));
  return data.error ?? "Something went wrong. Please try again.";
}

export default function AssetCard({ asset, onRefresh, showAll }: Props) {
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDueDate, setEditDueDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editItemName, setEditItemName] = useState("");
  const [editNoticeDays, setEditNoticeDays] = useState<number[]>([]);
  const [editPurchasePrice, setEditPurchasePrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const lang = useLang();
  const tc = translations[lang].card;

  const activeReminders = asset.reminders?.filter((r) => !r.is_completed) ?? [];
  const nextReminder = activeReminders[0];
  const history = (asset.reminders ?? [])
    .filter((r) => r.is_completed && r.completed_at)
    .sort((a, b) => (b.completed_at! > a.completed_at! ? 1 : -1));
  const daysUntil = nextReminder ? getDaysUntil(nextReminder.due_date) : null;

  const urgency =
    daysUntil === null
      ? "none"
      : daysUntil < 0
        ? "overdue"
        : daysUntil <= 7
          ? "soon"
          : daysUntil <= 30
            ? "upcoming"
            : "ok";

  const urgencyColor = {
    overdue: "text-red-600 bg-red-50",
    soon: "text-orange-600 bg-orange-50",
    upcoming: "text-yellow-700 bg-yellow-50",
    ok: "text-green-700 bg-green-50",
    none: "text-gray-500 bg-gray-50",
  }[urgency];

  const urgencyLabel =
    daysUntil === null
      ? tc.noReminder
      : daysUntil < 0
        ? tc.overdue(Math.abs(daysUntil))
        : daysUntil === 0
          ? tc.today
          : daysUntil === 1
            ? tc.tomorrow
            : tc.days(daysUntil);

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    const res = await fetch(`/api/assets/${asset.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setDeleting(false);
      alert(await errorMessage(res));
    }
    onRefresh();
  }

  function startEdit() {
    setEditDueDate(nextReminder?.due_date ?? "");
    setEditNotes(asset.notes ?? "");
    setEditItemName(asset.item_name ?? "");
    setEditPurchasePrice(asset.purchase_price != null ? String(asset.purchase_price) : "");
    setEditNoticeDays(nextReminder?.advance_notice_days ?? [7, 1]);
    setEditing(true);
    setConfirmDelete(false);
  }

  function toggleNoticeDay(day: number) {
    setEditNoticeDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  }

  async function handleSave() {
    setSaving(true);
    const res = await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        notes: editNotes,
        itemName: editItemName,
        purchasePrice: editPurchasePrice.trim() ? Number(editPurchasePrice) : null,
        reminderId: nextReminder?.id,
        dueDate: editDueDate,
        advanceNoticeDays: editNoticeDays,
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      alert(await errorMessage(res));
      return;
    }
    setEditing(false);
    onRefresh();
  }

  async function handleMarkDone(reminderId: string) {
    const res = await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reminderId, action: "done" }),
    }).catch(() => null);
    if (!res?.ok) alert(await errorMessage(res));
    onRefresh();
  }

  if (!showAll && activeReminders.length === 0) return null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl flex-shrink-0">
              {CATEGORY_EMOJI[asset.category.toLowerCase()] ?? "📦"}
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate">{asset.name}</p>
              <p className="text-xs text-gray-400">
                {CATEGORY_NAMES[lang][asset.category] ?? asset.category}
                {asset.item_name && (
                  <span className="text-gray-600 font-medium"> · {asset.item_name}</span>
                )}
                {asset.subcategory && asset.subcategory !== asset.name && (
                  <span className="text-gray-400"> · {asset.subcategory}</span>
                )}
              </p>
            </div>
          </div>
          {daysUntil !== null && (
            <span
              className={`text-xs font-medium px-2 py-1 rounded-full whitespace-nowrap ${urgencyColor}`}
            >
              {urgencyLabel}
            </span>
          )}
        </div>

        {/* Due date */}
        {nextReminder && (
          <div className="mt-3 flex items-center gap-1.5 text-sm text-gray-600">
            <span>📅</span>
            <span>{formatDate(nextReminder.due_date)}</span>
            <span className="text-gray-400 text-xs">
              ({nextReminder.recurrence === "none" ? tc.oneTime : nextReminder.recurrence})
            </span>
          </div>
        )}

        {/* Purchase price */}
        {asset.purchase_price != null && (
          <div className="mt-2 text-sm text-gray-600">
            💵 ฿{formatMoney(asset.purchase_price)}
          </div>
        )}

        {/* Notes */}
        {asset.notes && (
          <p className="mt-2 text-xs text-gray-500 bg-gray-50 rounded px-2 py-1">
            {asset.notes}
          </p>
        )}

        {/* History toggle */}
        {history.length > 0 && !editing && (
          <button
            onClick={() => setShowHistory((v) => !v)}
            className="mt-2 text-xs text-gray-400 font-medium underline"
          >
            {showHistory ? "Hide history" : `History (${history.length})`}
          </button>
        )}
        {showHistory && !editing && (
          <div className="mt-2 space-y-1.5 border-t pt-2">
            {history.map((r) => (
              <div key={r.id} className="flex items-center justify-between text-xs text-gray-500">
                <span>✅ Done {formatDate(r.completed_at!)}</span>
                <span className="text-gray-400">was due {formatDate(r.due_date)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Inline edit form */}
        {editing && (
          <div className="mt-3 space-y-2 border-t pt-3">
            {nextReminder && (
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">Due date</label>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                />
              </div>
            )}
            {nextReminder && (
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">Remind me before</label>
                <div className="flex flex-wrap gap-2">
                  {NOTICE_PRESETS.map((day) => (
                    <button key={day} type="button" onClick={() => toggleNoticeDay(day)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        editNoticeDays.includes(day) ? "bg-[#06C755] text-white border-[#06C755]" : "bg-white text-gray-600 border-gray-200"
                      }`}>
                      {day}d
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Which one? (e.g. SCB, KBank)</label>
              <input
                type="text"
                value={editItemName}
                onChange={(e) => setEditItemName(e.target.value)}
                placeholder="e.g. SCB card, KBank card"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Purchase price</label>
              <input
                type="number"
                inputMode="decimal"
                value={editPurchasePrice}
                onChange={(e) => setEditPurchasePrice(e.target.value)}
                placeholder="e.g. 850000"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Notes</label>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={2}
                placeholder="Optional notes…"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755] resize-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 bg-[#06C755] text-white text-sm font-medium py-2 rounded-lg disabled:opacity-60"
              >
                {saving ? "…" : "Save"}
              </button>
              <button
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-lg text-sm bg-gray-100 text-gray-500"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Actions */}
        {!editing && (
          <div className="mt-3 flex gap-2">
            {nextReminder && (
              <button
                onClick={() => handleMarkDone(nextReminder.id)}
                className="flex-1 bg-[#06C755] text-white text-sm font-medium py-2 rounded-lg"
              >
                {tc.markDone}
              </button>
            )}
            <button
              onClick={startEdit}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 text-gray-500"
            >
              ✏️
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                confirmDelete
                  ? "bg-red-500 text-white"
                  : "bg-gray-100 text-gray-500"
              }`}
            >
              {deleting ? "…" : confirmDelete ? tc.confirm : "🗑️"}
            </button>
            {confirmDelete && (
              <button
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-2 rounded-lg text-sm bg-gray-100 text-gray-500"
              >
                {tc.cancel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

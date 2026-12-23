"use client";

import { useEffect, useState, useCallback } from "react";
import type { AssetWithReminder } from "@/lib/database.types";
import AssetCard from "@/components/AssetCard";
import AddAssetForm from "@/components/AddAssetForm";
import { LangContext } from "@/lib/lang-context";
import { translations, CATEGORY_NAMES, type Lang } from "@/lib/i18n";

type Tab = "upcoming" | "all" | "value" | "add";
type AuthState = "checking" | "signedIn" | "signedOut";

export default function Dashboard() {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [linkExpired, setLinkExpired] = useState(false);
  const [displayName, setDisplayName] = useState<string>("");
  const [pictureUrl, setPictureUrl] = useState<string>("");
  const [assets, setAssets] = useState<AssetWithReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [lang, setLang] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("ak_lang") as Lang | null;
    if (saved === "th" || saved === "en") setLang(saved);
  }, []);

  function toggleLang() {
    const next: Lang = lang === "en" ? "th" : "en";
    setLang(next);
    localStorage.setItem("ak_lang", next);
  }

  const tr = translations[lang];

  // Who is signed in? The server decides from the HttpOnly session cookie that
  // a one-time link from the LINE bot set. Nothing in the URL identifies you.
  useEffect(() => {
    // Remove the user ID older versions stored in this browser.
    try { localStorage.removeItem("ak_uid"); } catch {}

    const params = new URLSearchParams(window.location.search);
    if (params.get("signin") === "expired") setLinkExpired(true);

    fetch("/api/session", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          setAuth("signedOut");
          return;
        }
        const me = await res.json();
        setDisplayName(me.displayName ?? "");
        setPictureUrl(me.pictureUrl ?? "");
        setAuth("signedIn");
      })
      .catch(() => setAuth("signedOut"));
  }, []);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/assets", { cache: "no-store" });
      if (res.status === 401) {
        setAuth("signedOut");
        return;
      }
      const data = await res.json();
      setAssets(data.assets ?? []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (auth === "signedIn") fetchAssets();
  }, [auth, fetchAssets]);

  async function signOut() {
    await fetch("/api/session", { method: "DELETE" }).catch(() => {});
    setAssets([]);
    setAuth("signedOut");
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") === "add") setTab("add");
    if (params.get("edit")) setTab("all");
  }, []);

  const sortedAssets = [...assets].sort((a, b) => {
    const aDate = a.reminders?.[0]?.due_date ?? "9999";
    const bDate = b.reminders?.[0]?.due_date ?? "9999";
    return aDate.localeCompare(bDate);
  });

  const upcomingAssets = sortedAssets.filter((a) => {
    const r = a.reminders?.[0];
    if (!r || r.is_completed) return false;
    const days =
      (new Date(r.due_date).getTime() - new Date().setHours(0, 0, 0, 0)) /
      86400000;
    return days <= 30;
  });

  if (auth === "checking") {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500">{tr.loading}</p>
        </div>
      </div>
    );
  }

  if (auth === "signedOut") {
    return (
      <div className="flex items-center justify-center min-h-screen p-6">
        <div className="text-center max-w-sm">
          <div className="text-6xl mb-4">🔧</div>
          <h1 className="text-2xl font-bold mb-2">{tr.noAuth.title}</h1>
          {linkExpired && (
            <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mb-4">{tr.noAuth.expired}</p>
          )}
          <p className="text-gray-500 mb-4">{tr.noAuth.msg}</p>
          <button
            onClick={toggleLang}
            className="text-xs font-semibold text-gray-500 underline"
          >
            {lang === "en" ? "ภาษาไทย" : "English"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <LangContext.Provider value={lang}>
      <div className="max-w-md mx-auto pb-20">
        {/* Header */}
        <div className="bg-[#06C755] text-white px-4 py-4 sticky top-0 z-10">
          <div className="flex items-center gap-3">
            {pictureUrl && (
              <img
                src={pictureUrl}
                alt={displayName}
                className="w-9 h-9 rounded-full border-2 border-white"
              />
            )}
            <div>
              <h1 className="font-bold text-lg leading-tight">AssetKeeper</h1>
              <p className="text-green-100 text-xs">{displayName}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-green-100 text-xs">
                {assets.length} {tr.header.assets}
              </span>
              <button
                onClick={toggleLang}
                className="text-xs font-semibold bg-white/20 hover:bg-white/30 transition-colors px-2 py-1 rounded-full"
                aria-label="Toggle language"
              >
                {lang === "en" ? "ภาษาไทย" : "English"}
              </button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b bg-white sticky top-[68px] z-10">
          {(
            [
              { key: "upcoming", label: tr.tabs.upcoming },
              { key: "all", label: tr.tabs.all },
              { key: "value", label: lang === "th" ? "💰 มูลค่า" : "💰 Value" },
              { key: "add", label: tr.tabs.add },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex-1 py-3 text-xs font-medium transition-colors ${
                tab === key
                  ? "border-b-2 border-[#06C755] text-[#06C755]"
                  : "text-gray-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-4">
          {loading && (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 border-4 border-[#06C755] border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!loading && tab === "upcoming" && (
            <div>
              {upcomingAssets.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-4xl mb-3">✅</div>
                  <p className="text-gray-500 font-medium">{tr.upcoming.empty}</p>
                  <p className="text-gray-400 text-sm mt-1">{tr.upcoming.emptySub}</p>
                  <button
                    onClick={() => setTab("add")}
                    className="mt-4 bg-[#06C755] text-white px-6 py-2 rounded-full text-sm font-medium"
                  >
                    {tr.upcoming.addBtn}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-gray-400 font-medium uppercase tracking-wide">
                    {tr.upcoming.label(upcomingAssets.length)}
                  </p>
                  {upcomingAssets.map((asset) => (
                    <AssetCard
                      key={asset.id}
                      asset={asset}
                      onRefresh={fetchAssets}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && tab === "all" && (
            <div>
              {sortedAssets.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-4xl mb-3">📦</div>
                  <p className="text-gray-500">{tr.all.empty}</p>
                  <button
                    onClick={() => setTab("add")}
                    className="mt-4 bg-[#06C755] text-white px-6 py-2 rounded-full text-sm font-medium"
                  >
                    {tr.all.addBtn}
                  </button>
                </div>
              ) : (
                (() => {
                  const groups = new Map<string, typeof sortedAssets>();
                  for (const asset of sortedAssets) {
                    const catDisplay = CATEGORY_NAMES[lang][asset.category] ?? asset.category;
                    const key = asset.item_name
                      ? `${catDisplay} · ${asset.item_name}`
                      : catDisplay;
                    if (!groups.has(key)) groups.set(key, []);
                    groups.get(key)!.push(asset);
                  }
                  return (
                    <div className="space-y-6">
                      {Array.from(groups.entries()).map(([groupKey, groupAssets]) => (
                        <div key={groupKey}>
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                            {groupKey}
                          </p>
                          <div className="space-y-3">
                            {groupAssets.map((asset) => (
                              <AssetCard
                                key={asset.id}
                                asset={asset}
                                onRefresh={fetchAssets}
                                showAll
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {!loading && tab === "value" && (
            (() => {
              const valued = assets.filter((a) => a.purchase_price != null);
              const total = valued.reduce((sum, a) => sum + (a.purchase_price ?? 0), 0);

              if (valued.length === 0) {
                return (
                  <div className="text-center py-12">
                    <div className="text-4xl mb-3">💰</div>
                    <p className="text-gray-500">
                      {lang === "th" ? "ยังไม่มีข้อมูลราคาซื้อ" : "No purchase prices recorded yet"}
                    </p>
                    <p className="text-gray-400 text-sm mt-1">
                      {lang === "th"
                        ? "แก้ไขสินทรัพย์เพื่อเพิ่มราคาซื้อ"
                        : "Edit an asset to add its purchase price"}
                    </p>
                  </div>
                );
              }

              const byCategory = new Map<string, number>();
              for (const a of valued) {
                const catDisplay = CATEGORY_NAMES[lang][a.category] ?? a.category;
                byCategory.set(catDisplay, (byCategory.get(catDisplay) ?? 0) + (a.purchase_price ?? 0));
              }
              const sortedByValue = [...valued].sort((a, b) => (b.purchase_price ?? 0) - (a.purchase_price ?? 0));

              return (
                <div className="space-y-6">
                  <div className="bg-[#06C755] text-white rounded-xl p-5 text-center">
                    <p className="text-green-100 text-xs uppercase tracking-wide">
                      {lang === "th" ? "มูลค่าทรัพย์สินรวม" : "Total Asset Value"}
                    </p>
                    <p className="text-3xl font-bold mt-1">฿{total.toLocaleString("en-US", { maximumFractionDigits: 0 })}</p>
                    <p className="text-green-100 text-xs mt-1">
                      {valued.length} {lang === "th" ? "รายการ" : "items"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-2">
                      {lang === "th" ? "แยกตามหมวดหมู่" : "By category"}
                    </p>
                    <div className="space-y-2">
                      {Array.from(byCategory.entries())
                        .sort((a, b) => b[1] - a[1])
                        .map(([cat, sum]) => (
                          <div key={cat} className="flex items-center justify-between bg-white rounded-lg border border-gray-100 px-3 py-2.5 text-sm">
                            <span className="text-gray-700">{cat}</span>
                            <span className="font-semibold text-gray-900">฿{sum.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-2">
                      {lang === "th" ? "แยกตามรายการ" : "By asset"}
                    </p>
                    <div className="space-y-2">
                      {sortedByValue.map((a) => (
                        <div key={a.id} className="flex items-center justify-between bg-white rounded-lg border border-gray-100 px-3 py-2.5 text-sm">
                          <span className="text-gray-700 truncate">
                            {a.name}
                            {a.item_name && <span className="text-gray-400"> · {a.item_name}</span>}
                          </span>
                          <span className="font-semibold text-gray-900 flex-shrink-0 ml-2">
                            ฿{(a.purchase_price ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}

          {tab === "add" && (
            <AddAssetForm
              existingAssets={assets}
              onSuccess={() => {
                fetchAssets();
                setTab("all");
              }}
            />
          )}
        </div>

        <div className="text-center pb-6">
          <button onClick={signOut} className="text-xs text-gray-400 underline">
            {tr.noAuth.signOut}
          </button>
        </div>
      </div>
    </LangContext.Provider>
  );
}

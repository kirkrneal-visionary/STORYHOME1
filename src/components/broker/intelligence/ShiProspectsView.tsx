"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Loader2,
  MapPin,
  NotebookPen,
  Search,
  Tag,
  UserRound,
  X,
} from "lucide-react";
import {
  shiAddProspectNote,
  shiConvertProspectToSellerLead,
  shiGetProspect,
  shiListProspects,
  shiUpdateProspectStatus,
  shiUpdateProspectTags,
} from "@/lib/shi/client";
import {
  SHI_PROSPECT_TAG_LEN,
  SHI_PROSPECT_TAG_MAX,
  parseTagInput,
} from "@/lib/shi/prospect-tags";
import {
  SHI_PROSPECT_STATUSES,
  type ShiProspectStatus,
} from "@/lib/shi/prospect-statuses";
import type {
  ShiProspect,
  ShiProspectDetail,
  ShiProspectNote,
} from "@/lib/shi/types";
import { cn } from "@/lib/utils";

function money(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function acres(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} ac`;
}

function when(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function isSystemNote(body: string) {
  return (
    body.startsWith("Status changed:") ||
    body.startsWith("Created Story Pro seller lead")
  );
}

type ProspectsProps = {
  onOpenMarketStudy?: () => void;
  onOpenResearch?: () => void;
  /** @deprecated Use onOpenMarketStudy */
  onOpenFarms?: () => void;
};

/**
 * Prospect — Archie's Intelligence opportunity pipeline.
 * Public parcel reference + private notes/status/tags. Never writes CAD.
 * Archie module tiles (Research · Market Study · Prospect) live in the ribbon.
 */
export function ShiProspectsView({
  onOpenMarketStudy,
  onOpenResearch,
  onOpenFarms,
}: ProspectsProps = {}) {
  const openStudy = onOpenMarketStudy ?? onOpenFarms;
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [prospects, setProspects] = useState<ShiProspect[]>([]);
  const [summary, setSummary] = useState<{
    total: number;
    byStatus: Partial<Record<ShiProspectStatus, number>>;
  }>({ total: 0, byStatus: {} });
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ShiProspectDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState("");

  function goResearchProperty(
    p: Pick<ShiProspect, "propId" | "source" | "countyFips">,
    focusDiscover = false,
  ) {
    const params = new URLSearchParams();
    params.set("propId", p.propId);
    params.set("source", p.source);
    if (p.countyFips) params.set("countyFips", p.countyFips);
    if (focusDiscover) params.set("focus", "discover");
    params.set("researchMode", "general");
    router.replace(`/portal/intelligence?${params.toString()}`, {
      scroll: false,
    });
  }

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const body = await shiListProspects({
        status: statusFilter || undefined,
        q: q.trim() || undefined,
      });
      setProspects(body.prospects);
      setSummary(body.summary);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not load prospects. Try again.",
      );
      setProspects([]);
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      if (!cancelled) void refresh();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [refresh]);

  const openDetail = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setError("");
    setTagDraft("");
    try {
      const p = await shiGetProspect(id);
      setDetail(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open prospect");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const closeDetail = useCallback(() => {
    setSelectedId(null);
    setDetail(null);
    setNoteDraft("");
    setTagDraft("");
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") closeDetail();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, closeDetail]);

  useEffect(() => {
    if (!selectedId) return;
    const prev = document.body.style.overflow;
    // Lock scroll only when mobile sheet is likely open (narrow viewport).
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selectedId]);

  const empty = !loading && !error && prospects.length === 0;
  const loadFailed = !loading && Boolean(error) && prospects.length === 0;

  const statusOptions = useMemo(
    () => ["", ...SHI_PROSPECT_STATUSES] as const,
    [],
  );

  const metricChips = useMemo(
    () =>
      [
        { key: "", label: "All", value: summary.total },
        {
          key: "Researching",
          label: "Researching",
          value: summary.byStatus.Researching ?? 0,
        },
        {
          key: "Watching",
          label: "Watching",
          value: summary.byStatus.Watching ?? 0,
        },
        {
          key: "Contacted",
          label: "Contacted",
          value: summary.byStatus.Contacted ?? 0,
        },
        {
          key: "Opportunity",
          label: "Opportunity",
          value: summary.byStatus.Opportunity ?? 0,
        },
      ] as const,
    [summary],
  );

  async function reloadDetail(id: string) {
    const p = await shiGetProspect(id);
    setDetail(p);
  }

  const dossier =
    selectedId && (detailLoading || !detail) ? (
      <div className="flex justify-center py-16 text-[var(--muted)]">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    ) : detail ? (
      <ProspectDossier
        detail={detail}
        busy={busy}
        noteDraft={noteDraft}
        tagDraft={tagDraft}
        onNoteDraft={setNoteDraft}
        onTagDraft={setTagDraft}
        onClose={closeDetail}
        onError={setError}
        onBusy={setBusy}
        onRefreshList={() => void refresh()}
        onReloadDetail={() => reloadDetail(detail.id)}
        onResearch={() => goResearchProperty(detail)}
        onDiscover={() => goResearchProperty(detail, true)}
        onOpenMarketStudy={openStudy}
      />
    ) : null;

  return (
    <div className="space-y-5" data-archie-prospect>
      <div
        data-archie-prospect-tiles
        className="grid grid-cols-3 gap-2"
        role="navigation"
        aria-label="Archie destinations"
      >
        {(
          [
            {
              id: "research",
              label: "Research",
              onClick: () => onOpenResearch?.(),
            },
            {
              id: "market-study",
              label: "Market Study",
              onClick: () => openStudy?.(),
            },
            {
              id: "prospect",
              label: "Prospect",
              onClick: undefined,
              active: true,
            },
          ] as const
        ).map((tile) => (
          <button
            key={tile.id}
            type="button"
            data-archie-tile={tile.id}
            disabled={"active" in tile && tile.active}
            onClick={tile.onClick}
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-xl px-2 text-center text-[11px] font-semibold sm:text-xs",
              "active" in tile && tile.active
                ? "bg-[color-mix(in_srgb,var(--gold)_16%,transparent)] text-gold"
                : "bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] text-ink hover:bg-[color-mix(in_srgb,var(--gold)_8%,transparent)]",
            )}
          >
            {tile.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {metricChips.map((chip) => (
          <SummaryChip
            key={chip.key || "all"}
            label={chip.label}
            value={chip.value}
            active={statusFilter === chip.key}
            onClick={() => setStatusFilter(chip.key)}
          />
        ))}
      </div>
      <p className="text-[10px] text-[var(--muted)]">
        Counts are real pipeline totals (not Archived). Tap a chip to filter —
        not a forecast or AI score.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search address, owner, tag, property id…"
            className="field-input pl-9"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="field-input sm:w-44"
          aria-label="Filter by status"
        >
          {statusOptions.map((s) => (
            <option key={s || "all"} value={s}>
              {s || "All statuses"}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="story-well flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <p className="text-sm text-ink">{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="story-press min-h-11 rounded-lg border border-hairline px-3 text-xs font-semibold text-ink"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <section className="min-h-[28rem] story-surface">
          <div className="border-b border-hairline px-4 py-3">
            <h3 className="text-sm font-bold text-ink">Pipeline</h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Properties you saved from Research. Public records stay public —
              notes, tags, and status stay private.
            </p>
          </div>

          {loading ? (
            <div className="flex justify-center py-16 text-[var(--muted)]">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : loadFailed ? (
            <div className="px-4 py-14 text-center">
              <p className="text-sm font-semibold text-ink">
                Prospects could not load
              </p>
              <p className="mx-auto mt-2 max-w-sm text-xs text-[var(--muted)]">
                This is not an empty pipeline. Try again.
              </p>
              <button
                type="button"
                onClick={() => void refresh()}
                className="story-press mt-4 inline-flex h-11 items-center rounded-xl bg-gold px-4 text-sm font-bold text-navy"
              >
                Retry
              </button>
            </div>
          ) : empty ? (
            <div className="px-4 py-14 text-center">
              <p className="text-sm font-semibold text-ink">No prospects yet</p>
              <p className="mx-auto mt-2 max-w-sm text-xs text-[var(--muted)]">
                Open Research, select a property, then choose{" "}
                <span className="text-gold">Save Prospect</span>. Archie keeps
                the public property linked so you never retype the parcel.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenResearch
                    ? onOpenResearch()
                    : router.replace("/portal/intelligence", { scroll: false })
                }
                className="story-press mt-4 inline-flex h-11 items-center rounded-xl bg-gold px-4 text-sm font-bold text-navy"
              >
                Go to Research
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {prospects.map((p) => {
                const active = p.id === selectedId;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => void openDetail(p.id)}
                      className={cn(
                        "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors",
                        active
                          ? "bg-[color-mix(in_srgb,var(--gold)_12%,transparent)]"
                          : "hover:bg-white/5",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 truncate text-sm font-semibold text-ink">
                          {p.label}
                        </p>
                        <span className="shrink-0 rounded-md bg-navy px-2 py-0.5 font-mono text-[10px] font-bold text-gold">
                          {p.status}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {p.ownerNameSnapshot || "Owner not listed"} ·{" "}
                        {p.countyName}
                      </p>
                      {p.tags.length > 0 ? (
                        <p className="flex flex-wrap gap-1">
                          {p.tags.slice(0, 4).map((t) => (
                            <span
                              key={t}
                              className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--muted)] uppercase"
                            >
                              {t}
                            </span>
                          ))}
                          {p.tags.length > 4 ? (
                            <span className="font-mono text-[9px] text-[var(--muted)]">
                              +{p.tags.length - 4}
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      <p className="flex flex-wrap gap-x-3 text-[10px] text-[var(--muted)]">
                        <span>{acres(p.legalAcreageSnapshot)}</span>
                        <span>{money(p.marketValueSnapshot)}</span>
                        <span>Updated {when(p.lastActivityAt)}</span>
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Desktop dossier */}
        <aside className="hidden min-h-[28rem] story-surface p-4 lg:block">
          {!selectedId ? (
            <p className="mt-10 text-center text-sm text-[var(--muted)]">
              Select a prospect to open the dossier.
            </p>
          ) : (
            dossier
          )}
        </aside>
      </div>

      {/* Mobile bottom sheet */}
      {selectedId ? (
        <div className="fixed inset-0 z-[1200] flex items-end justify-center story-scrim p-0 lg:hidden">
          <button
            type="button"
            aria-label="Close dossier"
            className="absolute inset-0 cursor-default"
            onClick={closeDetail}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="archie-prospect-dossier-title"
            className="relative z-10 flex max-h-[88vh] w-full flex-col story-sheet rounded-b-none shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
              <p className="font-mono text-[10px] font-bold tracking-wider text-gold uppercase">
                Prospect dossier
              </p>
              <button
                type="button"
                onClick={closeDetail}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-hairline text-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4">{dossier}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProspectDossier({
  detail,
  busy,
  noteDraft,
  tagDraft,
  onNoteDraft,
  onTagDraft,
  onClose,
  onError,
  onBusy,
  onRefreshList,
  onReloadDetail,
  onResearch,
  onDiscover,
  onOpenMarketStudy,
}: {
  detail: ShiProspectDetail;
  busy: string;
  noteDraft: string;
  tagDraft: string;
  onNoteDraft: (v: string) => void;
  onTagDraft: (v: string) => void;
  onClose: () => void;
  onError: (v: string) => void;
  onBusy: (v: string) => void;
  onRefreshList: () => void;
  onReloadDetail: () => Promise<void>;
  onResearch: () => void;
  onDiscover: () => void;
  onOpenMarketStudy?: () => void;
}) {
  void onClose;

  async function saveTags(next: string[]) {
    onBusy("tags");
    onError("");
    try {
      await shiUpdateProspectTags(detail.id, next);
      await onReloadDetail();
      onRefreshList();
      onTagDraft("");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save tags");
    } finally {
      onBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p
          id="archie-prospect-dossier-title"
          className="hidden font-mono text-[10px] font-bold tracking-wider text-gold uppercase lg:block"
        >
          Prospect dossier
        </p>
        <h3 className="mt-1 type-card-title text-ink">
          {detail.label}
        </h3>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {detail.ownerNameSnapshot || "Owner not listed"}
        </p>
        <p className="mt-1 font-mono text-[10px] text-[var(--muted)]">
          Last activity {when(detail.lastActivityAt)}
        </p>
      </div>

      <div className="story-well p-3">
        <p className="font-mono text-[10px] font-bold text-[var(--muted)] uppercase">
          Public property data
        </p>
        <p className="mt-1 text-[10px] text-[var(--muted)]">
          Snapshot from county records when saved. Live research always
          re-checks the source.
        </p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <Fact label="County" value={detail.countyName} />
          <Fact label="Property ID" value={detail.propId} mono />
          <Fact label="Acres" value={acres(detail.legalAcreageSnapshot)} />
          <Fact
            label="Market value"
            value={money(detail.marketValueSnapshot)}
          />
          <Fact label="City" value={detail.situsCitySnapshot ?? "—"} />
          <Fact label="Address" value={detail.situsAddressSnapshot ?? "—"} />
        </dl>
      </div>

      <div className="rounded-xl border border-gold/35 bg-[color-mix(in_srgb,var(--gold)_8%,transparent)] p-3">
        <p className="font-mono text-[10px] font-bold text-gold uppercase">
          Private workspace
        </p>
        <label className="mt-2 block text-xs font-semibold text-ink">
          Status
          <select
            value={detail.status}
            disabled={busy === "status"}
            onChange={(e) => {
              const next = e.target.value as ShiProspectStatus;
              onBusy("status");
              onError("");
              void shiUpdateProspectStatus(detail.id, next)
                .then(async () => {
                  await onReloadDetail();
                  onRefreshList();
                })
                .catch((err) =>
                  onError(
                    err instanceof Error
                      ? err.message
                      : "Could not update status",
                  ),
                )
                .finally(() => onBusy(""));
            }}
            className="field-input mt-1"
          >
            {SHI_PROSPECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Tag className="h-3.5 w-3.5 text-gold" />
            Tags
            <span className="font-mono text-[10px] font-normal text-[var(--muted)]">
              {detail.tags.length}/{SHI_PROSPECT_TAG_MAX}
            </span>
          </p>
          <p className="mt-0.5 text-[10px] text-[var(--muted)]">
            Private labels for your pipeline — not county data.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {detail.tags.length === 0 ? (
              <span className="text-[10px] text-[var(--muted)]">No tags yet</span>
            ) : (
              detail.tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={busy === "tags"}
                  onClick={() =>
                    void saveTags(detail.tags.filter((x) => x !== t))
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-ink uppercase disabled:opacity-50"
                  title="Remove tag"
                >
                  {t}
                  <X className="h-3 w-3 text-[var(--muted)]" />
                </button>
              ))
            )}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              value={tagDraft}
              onChange={(e) => onTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const added = parseTagInput(tagDraft);
                  if (added.length === 0) return;
                  void saveTags([...detail.tags, ...added]);
                }
              }}
              placeholder="Add tag (Enter or comma)"
              maxLength={SHI_PROSPECT_TAG_LEN * 3}
              disabled={
                busy === "tags" || detail.tags.length >= SHI_PROSPECT_TAG_MAX
              }
              className="field-input h-8 flex-1 text-xs"
            />
            <button
              type="button"
              disabled={
                busy === "tags" ||
                !tagDraft.trim() ||
                detail.tags.length >= SHI_PROSPECT_TAG_MAX
              }
              onClick={() => {
                const added = parseTagInput(tagDraft);
                if (added.length === 0) return;
                void saveTags([...detail.tags, ...added]);
              }}
              className="inline-flex h-8 items-center rounded-lg bg-navy px-3 text-[11px] font-bold text-gold disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2 story-well p-3">
        <p className="font-mono text-[10px] font-bold tracking-wider text-gold uppercase">
          Related intelligence
        </p>
        <p className="text-[10px] leading-relaxed text-[var(--muted)]">
          Stay in Archie&apos;s Intelligence loop — Research this parcel, run
          Discover, or open Market Study. No invented market odds here.
        </p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResearch}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-navy text-sm font-bold text-gold"
          >
            <MapPin className="h-4 w-4" />
            Research property
          </button>
          <button
            type="button"
            onClick={onDiscover}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--background)] text-sm font-semibold text-ink"
          >
            Open Discover
          </button>
          {onOpenMarketStudy ? (
            <button
              type="button"
              onClick={onOpenMarketStudy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--background)] text-sm font-semibold text-ink"
            >
              Open Market Study
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {detail.sellerClientId ? (
          <Link
            href="/portal?tab=sellers"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-hairline text-sm font-semibold text-ink"
          >
            <UserRound className="h-4 w-4" />
            Open seller lead
          </Link>
        ) : (
          <button
            type="button"
            disabled={busy === "convert"}
            onClick={() => {
              onBusy("convert");
              onError("");
              void shiConvertProspectToSellerLead(detail.id)
                .then(async () => {
                  await onReloadDetail();
                  onRefreshList();
                })
                .catch((err) =>
                  onError(
                    err instanceof Error
                      ? err.message
                      : "Could not create seller lead",
                  ),
                )
                .finally(() => onBusy(""));
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-hairline text-sm font-semibold text-ink disabled:opacity-60"
          >
            {busy === "convert" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserRound className="h-4 w-4" />
            )}
            Create seller lead
          </button>
        )}
        <p className="text-[10px] leading-relaxed text-[var(--muted)]">
          Seller lead opens in Story Pro My Sellers. Archie does not copy phone
          or email from county records — add contacts yourself.
        </p>
      </div>

      <div>
        <h4 className="flex items-center gap-2 text-xs font-bold text-ink">
          <NotebookPen className="h-3.5 w-3.5 text-gold" />
          Activity
        </h4>
        <p className="mt-0.5 text-[10px] text-[var(--muted)]">
          Your notes and status changes — agent activity only, not CAD history.
        </p>
        <textarea
          value={noteDraft}
          onChange={(e) => onNoteDraft(e.target.value)}
          rows={3}
          placeholder="What did you learn? What is the next step?"
          className="field-input mt-2 h-auto py-2"
        />
        <button
          type="button"
          disabled={!noteDraft.trim() || busy === "note"}
          onClick={() => {
            onBusy("note");
            onError("");
            void shiAddProspectNote(detail.id, noteDraft)
              .then(async () => {
                onNoteDraft("");
                await onReloadDetail();
                onRefreshList();
              })
              .catch((err) =>
                onError(
                  err instanceof Error ? err.message : "Could not save note",
                ),
              )
              .finally(() => onBusy(""));
          }}
          className="mt-2 inline-flex h-9 items-center rounded-xl bg-gold px-3 text-xs font-bold text-navy disabled:opacity-50"
        >
          Save note
        </button>
        <ActivityFeed notes={detail.notes} />
      </div>
    </div>
  );
}

function ActivityFeed({ notes }: { notes: ShiProspectNote[] }) {
  if (notes.length === 0) {
    return (
      <p className="mt-3 text-xs text-[var(--muted)]">No activity yet.</p>
    );
  }
  return (
    <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto border-l border-hairline pl-3">
      {notes.map((n) => {
        const system = isSystemNote(n.body);
        return (
          <li key={n.id}>
            <p
              className={cn(
                "text-xs whitespace-pre-wrap",
                system ? "font-semibold text-[var(--muted)]" : "text-ink",
              )}
            >
              {n.body}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--muted)]">
              {system ? "System · " : "Note · "}
              {when(n.createdAt)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function SummaryChip({
  label,
  value,
  active,
  onClick,
}: {
  label: string;
  value: number;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-3 py-2.5 text-left transition-colors",
        active
          ? "rounded-xl border border-gold bg-[color-mix(in_srgb,var(--gold)_14%,transparent)]"
          : "story-well hover:border-gold/40",
      )}
    >
      <p className="font-mono text-[10px] font-bold tracking-wider text-[var(--muted)] uppercase">
        {label}
      </p>
      <p className="mt-1 type-section text-ink">{value}</p>
    </button>
  );
}

function Fact({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="font-mono text-[9px] font-bold tracking-wider text-[var(--muted)] uppercase">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-0.5 truncate text-ink",
          mono && "font-mono text-[11px]",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

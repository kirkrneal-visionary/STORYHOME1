"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useApp } from "@/components/AppContext";
import { useAuth } from "@/components/AuthContext";
import { useAccountReveal } from "@/components/nav/AccountRevealProvider";
import { NavPressButton } from "@/components/nav/NavPressButton";
import { PrimaryNavLink } from "@/components/nav/PrimaryNavLink";
import { useArchieEntryHref } from "@/hooks/useArchieEntryHref";
import { accountLabel } from "@/lib/auth";
import { writeLastArchieModule, type ArchieModule } from "@/lib/navigation/archieMemory";
import { buildAccountRevealDestinations } from "@/lib/navigation/account-reveal-destinations";
import { ACCOUNT_REVEAL_OPEN_FRACTION } from "@/lib/navigation/account-reveal";
import { ARCHIE_MARK_SRC } from "@/lib/navigation/networks";
import { cn } from "@/lib/utils";

/**
 * Left account/navigation panel revealed under the sliding main surface.
 * Profile + identity top; labeled icon rows; Settings/support near bottom.
 */
export function AccountRevealMenu() {
  const { user, isLoggedIn } = useAuth();
  const { role } = useApp();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const archieEntryHref = useArchieEntryHref();
  const { open, progress, closeReveal } = useAccountReveal();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const section = searchParams.get("section");
  const mode = searchParams.get("mode");

  const links = useMemo(
    () =>
      buildAccountRevealDestinations({
        pathname,
        section,
        mode,
        user,
        isLoggedIn,
        proClothesOn: role === "professional",
        archieEntryHref,
      }),
    [pathname, section, mode, user, isLoggedIn, role, archieEntryHref],
  );

  const primary = links.filter((l) => l.cluster === "primary");
  const archie = links.filter((l) => l.cluster === "archie");
  const support = links.filter((l) => l.cluster === "support");

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
  }, [open]);

  // Keep mounted while animating so close doesn't flash-empty
  if (progress <= 0.001) return null;

  return (
    <aside
      id="account-reveal-menu"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-account-reveal-menu
      className="story-account-reveal-menu fixed inset-y-0 left-0 z-[45] flex flex-col xl:hidden"
      style={{
        width: `${ACCOUNT_REVEAL_OPEN_FRACTION * 100}%`,
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6 pt-3">
        <div className="mb-5 flex items-start gap-3">
          {isLoggedIn && user ? (
            <PrimaryNavLink
              href="/profile"
              active={false}
              onNavigate={closeReveal}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-1 text-left"
              aria-label={`Profile — ${user.name}`}
            >
              <span
                aria-hidden
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-navy text-base font-bold text-paper ring-1 ring-gold/40"
              >
                {user.initials}
              </span>
              <span className="min-w-0">
                <span id={titleId} className="block truncate font-sans text-lg font-bold text-ink">
                  {user.name}
                </span>
                <span className="mt-0.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {accountLabel(user)}
                </span>
              </span>
            </PrimaryNavLink>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-3 py-1">
              <span
                aria-hidden
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-navy text-paper ring-1 ring-gold/40"
              >
                SH
              </span>
              <span className="min-w-0">
                <span id={titleId} className="block font-sans text-lg font-bold text-ink">
                  Story Home
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                  Every home has a story
                </span>
              </span>
            </div>
          )}
          <NavPressButton
            ref={closeRef}
            onClick={closeReveal}
            aria-label="Close account menu"
            traceName="close-account-reveal"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:text-gold"
          >
            <span aria-hidden className="text-xl leading-none">
              ×
            </span>
          </NavPressButton>
        </div>

        <nav aria-label="Account" className="flex flex-col gap-0.5">
          {primary.map((link) => (
            <RevealRow key={link.id} link={link} onNavigate={closeReveal} />
          ))}
        </nav>

        {archie.length > 0 ? (
          <>
            <div aria-hidden className="my-4 h-px bg-[color-mix(in_srgb,var(--gold)_22%,transparent)]" />
            <p className="mb-2 px-1 font-mono text-[10px] font-bold tracking-[0.14em] text-gold uppercase">
              Archie’s Intelligence
            </p>
            <nav aria-label="Archie" className="flex flex-col gap-0.5">
              {archie.map((link) => {
                const isHub = link.id === "archie";
                return (
                  <PrimaryNavLink
                    key={link.id}
                    href={link.href}
                    active={link.active}
                    onNavigate={() => {
                      if (link.id.startsWith("archie-")) {
                        const id = link.id.replace("archie-", "") as ArchieModule;
                        writeLastArchieModule(id);
                      }
                      closeReveal();
                    }}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-semibold transition-colors",
                      link.active
                        ? "bg-[color-mix(in_srgb,var(--gold)_14%,transparent)] text-gold"
                        : "text-[var(--brand-word)] hover:bg-white/5 hover:text-ink",
                      !isHub && "pl-4",
                    )}
                  >
                    {isHub ? (
                      <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-[14px] bg-white ring-1 ring-black/10">
                        <Image
                          src={ARCHIE_MARK_SRC}
                          alt=""
                          width={72}
                          height={72}
                          className="h-full w-full object-cover"
                        />
                      </span>
                    ) : (
                      <link.icon className="h-5 w-5 shrink-0 opacity-80" aria-hidden />
                    )}
                    <span>{link.label}</span>
                  </PrimaryNavLink>
                );
              })}
            </nav>
          </>
        ) : null}

        <div className="mt-auto pt-8">
          <nav aria-label="Settings and support" className="flex flex-col gap-0.5">
            {support.map((link) => (
              <RevealRow key={link.id} link={link} onNavigate={closeReveal} />
            ))}
          </nav>
        </div>
      </div>
    </aside>
  );
}

function RevealRow({
  link,
  onNavigate,
}: {
  link: ReturnType<typeof buildAccountRevealDestinations>[number];
  onNavigate: () => void;
}) {
  const Icon = link.icon;
  return (
    <PrimaryNavLink
      href={link.href}
      active={link.active}
      onNavigate={onNavigate}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-semibold transition-colors",
        link.active
          ? "bg-[color-mix(in_srgb,var(--gold)_14%,transparent)] text-gold"
          : "text-[var(--brand-word)] hover:bg-white/5 hover:text-ink",
      )}
    >
      <Icon className="h-5 w-5 shrink-0 opacity-80" aria-hidden />
      <span>{link.label}</span>
    </PrimaryNavLink>
  );
}

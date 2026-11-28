/**
 * Unified account-reveal destinations — one menu for all roles.
 * Preserves FederatedNavDrawer destinations + role gates. No invented features.
 */

import type { LucideIcon } from "lucide-react";
import {
  Bookmark,
  Briefcase,
  Building2,
  CircleHelp,
  Home,
  KeyRound,
  LogIn,
  Mail,
  Search,
  Settings,
  ShoppingBag,
  User,
  Users,
} from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { mayManageBrokerage, mayUseStoryPro } from "@/lib/account/purpose";
import { settingsEntryHref } from "@/lib/account/settings-nav";
import {
  isMarketplacePath,
  isNetworkPath,
  isOfficePath,
  isProfilePath,
  isProWorkspacePath,
  isSettingsPath,
  isSuitesPath,
} from "@/lib/navigation/nav-active";
import {
  isArchieModuleActive,
  isArchiePath,
  NAVIGATION_NETWORKS,
} from "@/lib/navigation/networks";
import {
  type ArchieModule,
  archieHrefForModule,
} from "@/lib/navigation/archieMemory";

export type AccountRevealLink = {
  id: string;
  href: string;
  label: string;
  active: boolean;
  icon: LucideIcon;
  /** Marks Settings / support cluster near the bottom. */
  cluster?: "primary" | "archie" | "support";
};

export type AccountRevealDestinationsInput = {
  pathname: string;
  section: string | null;
  mode: string | null;
  user: AuthUser | null;
  isLoggedIn: boolean;
  /** Clothes-only consumer preview — same as GlobalNav `role === "professional"`. */
  proClothesOn: boolean;
  archieEntryHref: string;
};

export function buildAccountRevealDestinations(
  input: AccountRevealDestinationsInput,
): AccountRevealLink[] {
  const {
    pathname,
    section,
    mode,
    user,
    isLoggedIn,
    proClothesOn,
    archieEntryHref,
  } = input;
  const isHome = pathname === "/" || pathname === "";
  const isProAccount = mayUseStoryPro(user?.purpose, user?.kind);
  const isOfficeAccount = mayManageBrokerage(user?.purpose);
  const isPro = isProAccount && proClothesOn && isLoggedIn;
  const settingsHref = settingsEntryHref(pathname || "/");
  const links: AccountRevealLink[] = [];

  if (isLoggedIn) {
    links.push({
      id: "profile",
      href: "/profile",
      label: "Profile",
      active: isProfilePath(pathname),
      icon: User,
      cluster: "primary",
    });
  } else {
    links.push({
      id: "login",
      href: "/login",
      label: "Log in",
      active: pathname.startsWith("/login"),
      icon: LogIn,
      cluster: "primary",
    });
  }

  links.push({
    id: "home",
    href: "/",
    label: "Home",
    active: isHome,
    icon: Home,
    cluster: "primary",
  });

  if (isHome) {
    links.push(
      {
        id: "buy",
        href: "/marketplace?q=Lufkin%2C%20TX&intent=sale",
        label: "Buy",
        active: false,
        icon: ShoppingBag,
        cluster: "primary",
      },
      {
        id: "rent",
        href: "/rent",
        label: "Rent",
        active: false,
        icon: KeyRound,
        cluster: "primary",
      },
      {
        id: "sell",
        href: "/seller",
        label: "Sell",
        active: false,
        icon: Home,
        cluster: "primary",
      },
      {
        id: "agents",
        href: "/network",
        label: "Agents",
        active: isNetworkPath(pathname),
        icon: Users,
        cluster: "primary",
      },
    );
  } else {
    links.push({
      id: "marketplace",
      href: "/marketplace",
      label: "Marketplace",
      active: isMarketplacePath(pathname),
      icon: Search,
      cluster: "primary",
    });
    if (isOfficeAccount && isLoggedIn) {
      links.push({
        id: "office",
        href: "/office",
        label: "Office",
        active: isOfficePath(pathname),
        icon: Building2,
        cluster: "primary",
      });
    }
    if (isPro) {
      links.push(
        {
          id: "story-pro",
          href: "/portal",
          label: "Story Pro",
          active: isProWorkspacePath(pathname),
          icon: Briefcase,
          cluster: "primary",
        },
        {
          id: "network",
          href: "/network",
          label: "Network",
          active: isNetworkPath(pathname),
          icon: Users,
          cluster: "primary",
        },
      );
    } else {
      links.push(
        {
          id: "my-home",
          href: "/home",
          label: "My Home",
          active:
            pathname === "/home" || Boolean(pathname?.startsWith("/home/")),
          icon: Home,
          cluster: "primary",
        },
        {
          id: "suites",
          href: "/saved",
          label: "Suites",
          active: isSuitesPath(pathname),
          icon: Bookmark,
          cluster: "primary",
        },
      );
    }
  }

  if (isPro) {
    const archie = NAVIGATION_NETWORKS.archie;
    const archieActive = isArchiePath(pathname);
    links.push({
      id: "archie",
      href: archieEntryHref,
      label: archie.shortLabel,
      active: archieActive,
      icon: Briefcase,
      cluster: "archie",
    });
    for (const mod of archie.modules) {
      const id = (mod.id ?? "research") as ArchieModule;
      links.push({
        id: `archie-${id}`,
        href: mod.href || archieHrefForModule(id),
        label: mod.label,
        active: archieActive && isArchieModuleActive(id, section, mode),
        icon: Briefcase,
        cluster: "archie",
      });
    }
  }

  if (isLoggedIn) {
    links.push({
      id: "settings",
      href: settingsHref,
      label: "Settings",
      active: isSettingsPath(pathname),
      icon: Settings,
      cluster: "support",
    });
  }

  links.push(
    {
      id: "contact",
      href: "/contact",
      label: "Contact",
      active: pathname.startsWith("/contact"),
      icon: Mail,
      cluster: "support",
    },
    {
      id: "accessibility",
      href: "/accessibility",
      label: "Accessibility",
      active: pathname.startsWith("/accessibility"),
      icon: CircleHelp,
      cluster: "support",
    },
  );

  return links;
}

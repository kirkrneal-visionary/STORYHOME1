/**
 * @deprecated Replaced by AccountRevealShell / AccountRevealMenu (X-style left reveal).
 * Kept as a thin type/export shim so older armor scripts that only assert
 * “no Motion switch in the menu” still resolve a drawer module path.
 * Do not mount this component — GlobalNav opens AccountReveal instead.
 */

export type FederatedDrawerLink = {
  href: string;
  label: string;
  active: boolean;
  unread?: boolean;
};

type FederatedNavDrawerProps = {
  open: boolean;
  onClose: () => void;
  hostLinks: FederatedDrawerLink[];
  showArchie: boolean;
  archieEntryHref: string;
};

/** No-op stub — unified account reveal owns the phone menu (xl:hidden). */
export function FederatedNavDrawer(_props: FederatedNavDrawerProps) {
  return null;
}

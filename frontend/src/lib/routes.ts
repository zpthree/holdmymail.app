const PUBLIC_APP_ROUTES = new Set([
  "/",
  "/inbox/decluttering-your-inbox",
  "/inbox/hold-my-link",
  "/inbox/screenshots-from-the-app",
]);

export function isPublicAppRoute(pathname: string): boolean {
  return (
    PUBLIC_APP_ROUTES.has(pathname) ||
    pathname.startsWith("/feed/") ||
    pathname.startsWith("/shared/")
  );
}

export interface NavLink {
  href: string;
  label: string;
}

export function getNavLinks(options: {
  hasAccess: boolean;
  isAdmin: boolean;
  includeSecondary?: boolean;
}): NavLink[] {
  if (!options.hasAccess) {
    return [{ href: "/billing", label: "Subscription" }];
  }

  const links: NavLink[] = [
    { href: "/digests", label: "Digests" },
    { href: "/sources", label: "Sources" },
    { href: "/links", label: "Links" },
  ];

  if (options.includeSecondary) {
    links.push(
      { href: "/inbox", label: "Inbox" },
      { href: "/search", label: "Search" },
    );
  }

  if (options.isAdmin) {
    links.push({ href: "/admin", label: "Admin" });
  }

  return links;
}

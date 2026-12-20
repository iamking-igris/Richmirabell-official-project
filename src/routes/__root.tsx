import { createRootRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { applyPageSeo, pageSeo } from "@/lib/seo.mjs";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";

function RouteSeo() {
  const pathname = useRouterState({ select: state => state.location.pathname });
  useEffect(() => {
    applyPageSeo(document, pageSeo(pathname, import.meta.env.VITE_SITE_URL));
  }, [pathname]);
  return null;
}

export const Route = createRootRoute({
  component: () => (
    <>
      <RouteSeo />
      <PreviewHostBridge />
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </>
  ),
});

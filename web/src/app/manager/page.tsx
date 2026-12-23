// src/app/manager/page.tsx
"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

function ManagerPageSkeleton() {
  return (
    <div className="flex h-[calc(100vh-65px)] w-screen animate-pulse">
      {/* Sidebar */}
      <div
        style={{ width: 320, minWidth: 320 }}
        className="flex-shrink-0 p-4 border-r border-gray-200 dark:border-gray-700"
      >
        <div className="h-4 w-36 bg-gray-200 dark:bg-gray-700 rounded mb-6 mt-2 mx-1" />
        {/* Search bar */}
        <div className="h-9 bg-gray-200 dark:bg-gray-700 rounded-full mb-4 mx-1" />
        {/* Org list items */}
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-11 bg-gray-100 dark:bg-gray-800 rounded-xl mb-3 mx-1" />
        ))}
      </div>

      {/* Divider */}
      <div className="w-px bg-gray-200 dark:bg-gray-700 flex-shrink-0" />

      {/* Content area */}
      <div className="flex-1 p-6">
        {/* Title */}
        <div className="h-6 w-48 bg-gray-200 dark:bg-gray-700 rounded mb-6" />
        {/* Org name block */}
        <div className="mb-8">
          <div className="h-3 w-28 bg-gray-200 dark:bg-gray-700 rounded mb-2" />
          <div className="h-5 w-40 bg-gray-200 dark:bg-gray-700 rounded" />
        </div>
        {/* Three table sections */}
        {[4, 3, 5].map((rows, i) => (
          <div key={i} className="mb-10">
            <div className="flex items-center justify-between mb-3">
              <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="h-8 w-28 bg-gray-200 dark:bg-gray-700 rounded-full" />
            </div>
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="h-10 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700" />
              {Array.from({ length: rows }).map((_, j) => (
                <div
                  key={j}
                  className="h-12 border-t border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 flex items-center px-4 gap-4"
                >
                  <div className="h-3 flex-1 bg-gray-100 dark:bg-gray-800 rounded" />
                  <div className="h-3 w-24 bg-gray-100 dark:bg-gray-800 rounded" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
import MobileSidebarDrawer from "../components/MobileSidebarDrawer";
import { useIsMobile } from "../hooks/useIsMobile";
import TwoColumnLayout from "../components/TwoColumnLayout";
import { useAuth } from "~/context/AuthContext";
import { getUserRole } from "../utils/api/users";
import ManagerSidebar from "../components/ManagerSidebar";
import ManagerContent from "../components/ManagerDashboard";
import type { Org } from "../utils/types";

export default function ManagerPage() {
  const router = useRouter();
  const [managedOrgIds, setManagedOrgIds] = useState<Set<number> | null>(null);
  const [roleFailed, setRoleFailed] = useState(false);
  const { isSignedIn } = useAuth();
  const isMobile = useIsMobile();

  const [selectedOrg, setSelectedOrg] = useState<Org | null>(null);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);

  const loadRole = useCallback(async () => {
    setRoleFailed(false);
    try {
      const { is_manager, is_admin, roles } = await getUserRole();
      if (is_manager || is_admin) {
        setManagedOrgIds(new Set(roles.map((r) => r.org_id)));
      } else {
        router.replace("/");
      }
    } catch (error) {
      console.error("Failed to load role:", error);
      setRoleFailed(true);
    }
  }, [router]);

  useEffect(() => {
    if (isSignedIn) void loadRole();
  }, [isSignedIn, loadRole]);

  if (roleFailed) {
    return (
      <div className="p-6">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Your organizations could not be loaded.
        </p>
        <button
          onClick={() => void loadRole()}
          className="mt-3 rounded-lg bg-gray-100 px-4 py-2 text-sm hover:bg-gray-200 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!managedOrgIds) return <ManagerPageSkeleton />;

  const sidebar = (
    <ManagerSidebar
      handleOrgSelect={(org) => {
        setSelectedOrg(org);
        if (isMobile && selectedOrg) window.dispatchEvent(new CustomEvent("toggleMobileSidebar"));
      }}
      selectedOrgId={selectedOrg?.id ?? null}
      allowedOrgIds={managedOrgIds}
      refreshKey={sidebarRefreshKey}
      onOrgListChange={(orgs) => {
        if (selectedOrg && !orgs.find((o) => o.id === selectedOrg.id)) {
          setSelectedOrg(null);
        }
      }}
    />
  );
  const content = (
    <ManagerContent
      selectedOrg={selectedOrg}
      onOrgDeleted={() => {
        setSelectedOrg(null);
        setSidebarRefreshKey((k) => k + 1);
      }}
    />
  );

  if (isMobile) {
    if (!selectedOrg) return sidebar;
    return (
      <>
        <MobileSidebarDrawer title="Manager Dashboard">{sidebar}</MobileSidebarDrawer>
        {content}
      </>
    );
  }

  return (
    <div className="h-full">
      <TwoColumnLayout leftContent={sidebar} rightContent={content} />
    </div>
  );
}

// components/TopNav.tsx
"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Menu, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/lib/supabaseClient";
import LocaleToggle from "@/components/LocaleToggle";

type NavLink = {
  href: string;
  label: string;
};

interface UserProfile {
  name: string;
  role: "admin" | "staff" | "scheduler";
}

function stripLocale(path: string) {
  const parts = path.split("/");
  if (parts.length > 1 && (parts[1] === "en" || parts[1] === "cn")) {
    return "/" + parts.slice(2).join("/");
  }
  return path;
}

function TopNavSkeleton() {
  return (
    <nav className="bg-white border-b px-4 sm:px-6 py-3 animate-pulse">
      <div className="flex items-center justify-between">
        {/* Left: Links Skeleton */}
        <div className="flex items-center">
          <div className="hidden md:flex gap-6">
            <div className="h-4 w-20 bg-gray-200 rounded"></div>
            <div className="h-4 w-24 bg-gray-200 rounded"></div>
            <div className="h-4 w-16 bg-gray-200 rounded"></div>
          </div>
          {/* Mobile Menu Toggle Skeleton */}
          <div className="md:hidden h-5 w-5 bg-gray-200 rounded"></div>
        </div>

        {/* Right: Role + Avatar Skeleton */}
        <div className="flex items-center gap-3">
          <div className="h-4 w-16 bg-gray-200 rounded"></div>
          <div className="h-8 w-8 bg-gray-200 rounded-full"></div>
        </div>
      </div>
    </nav>
  );
}

export function TopNav() {
  const t = useTranslations("TopNav");

  const [menuOpen, setMenuOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Role-based navigation
  const roleLinks: Record<UserProfile["role"], NavLink[]> = {
    admin: [{ href: "/staff-management", label: t("staff") }],

    scheduler: [
      { href: "/staff-management", label: t("staff") },
      { href: "/scheduler/leave-approvals", label: t("leaveApprovals") },
      { href: "/scheduler/manage-shifts", label: t("manageShifts") },
      { href: "/scheduler/schedules", label: t("schedules") },
    ],

    staff: [
      { href: "/staff/schedules", label: t("mySchedules") },
      { href: "/staff/leave-request", label: t("leaveRequest") },
    ],
  };

  // Fetch profile from API
  useEffect(() => {
    const fetchProfile = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }

      const res = await fetch(`/api/profile/${user.id}`);
      if (res.ok) {
        const data = await res.json();
        setProfile(data);
      } else {
        console.error("Failed to load profile");
      }
    };

    fetchProfile();
  }, [router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  if (!profile) {
    return <TopNavSkeleton />;
  }

  const links = roleLinks[profile.role] || [];
  const initials = profile.name
    ? profile.name
        .split(" ")
        .map((n) => n[0].toUpperCase())
        .join("")
    : "";

  return (
    <nav className="bg-white border-b px-4 sm:px-6 py-3">
      <div className="flex items-center justify-between">
        {/* Left: Links / Hamburger */}
        <div className="flex items-center">
          {/* Desktop Links */}
          <div className="hidden md:flex gap-6">
            {links.map((link) => {
              const isActive = stripLocale(pathname).startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-sm font-medium ${
                    isActive
                      ? "text-gray-900 font-semibold"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            className="md:hidden p-2 rounded hover:bg-gray-100"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Right: Role + Avatar */}
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500 capitalize">
            {t(`role.${profile.role}`)}
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Avatar className="cursor-pointer">
                <AvatarImage src={"https://robohash.org/shadcn"} />
                <AvatarFallback>{initials || "U"}</AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuLabel>
                {profile.name || t("myAccount")}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {profile.role === "admin" && (
                <DropdownMenuItem asChild>
                  <Link href="/admin/manage-hospital">
                    {t("manageHospital")}
                  </Link>
                </DropdownMenuItem>
              )}
              {profile.role === "scheduler" && (
                <DropdownMenuItem asChild>
                  <Link href="/scheduler/manage-department">
                    {t("manageDepartment")}
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href={`/settings`}>{t("settings")}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout}>
                {t("logOut")}
              </DropdownMenuItem>
              <LocaleToggle />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Mobile Menu Links */}
      {menuOpen && (
        <div className="mt-3 flex flex-col gap-2 md:hidden">
          {links.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`block px-2 py-1 text-sm font-medium ${
                  isActive
                    ? "text-gray-900 font-semibold"
                    : "text-gray-600 hover:text-gray-900"
                }`}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );
}

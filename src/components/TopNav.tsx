// components/TopNav.tsx
"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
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

export interface TopNavProfile {
  role: "staff" | "scheduler";
}

interface TopNavProps {
  profile: TopNavProfile | null;
}

function stripLocale(path: string) {
  const parts = path.split("/");
  if (parts.length > 1 && (parts[1] === "en" || parts[1] === "cn")) {
    return "/" + parts.slice(2).join("/");
  }
  return path;
}

export function TopNav({ profile }: TopNavProps) {
  const t = useTranslations("TopNav");
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const locale = useLocale();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = `/${locale}/login`;
  };

  if (!profile) {
    return null;
  }

  const roleLinks = {
    scheduler: [
      { href: "/scheduler/staff-management", label: t("staff") },
      { href: "/scheduler/leave-approvals", label: t("leaveApprovals") },
      { href: "/scheduler/manage-shifts", label: t("manageShifts") },
      { href: "/scheduler/schedules", label: t("schedules") },
    ],

    staff: [
      { href: "/staff/schedules", label: t("mySchedules") },
      { href: "/staff/leave-request", label: t("leaveRequest") },
    ],
  };

  const links = roleLinks[profile.role as keyof typeof roleLinks] || [];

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
              </Avatar>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuLabel>{t("myAccount")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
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

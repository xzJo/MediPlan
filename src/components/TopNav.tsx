// components/TopNav.tsx
"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/lib/supabaseClient";

type NavLink = {
  href: string;
  label: string;
};

interface UserProfile {
  name: string;
  role: "admin" | "staff" | "scheduler";
}

export function TopNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Role-based navigation
  const roleLinks: Record<UserProfile["role"], NavLink[]> = {
    admin: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/admin/staff", label: "Staff" },
      { href: "/departments", label: "Departments" },
    ],
    scheduler: [
      { href: "/schedule", label: "Schedule" },
      { href: "/appointments", label: "Appointments" },
    ],
    staff: [
      { href: "/my-schedule", label: "My Schedule" },
      { href: "/tasks", label: "Tasks" },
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

      // Call your API route to fetch the profile from Prisma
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
    return null;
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
              const isActive = pathname === link.href;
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
            {profile.role}
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Avatar className="cursor-pointer">
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>
                {profile.name || "My Account"}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/settings">Settings</Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout}>
                Log out
              </DropdownMenuItem>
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

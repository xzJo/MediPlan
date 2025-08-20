// app/admin/staff/page.tsx
"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";

export default function StaffPage() {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h1 className="text-2xl font-semibold">Staff</h1>

        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="inline-flex items-center justify-center px-4 py-2 rounded-md shadow-sm bg-primary text-primary-foreground hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            Add Staff
            <svg
              className="ml-2 h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M5.23 7.21a.75.75 0 011.06.02L10 11.19l3.71-3.96a.75.75 0 111.08 1.04l-4.25 4.53a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
                clipRule="evenodd"
              />
            </svg>
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-popover text-popover-foreground ring-1 ring-border">
              <div className="py-1">
                <Link
                  href="/admin/staff/add-manually"
                  className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                >
                  Add Manually
                </Link>
                <Link
                  href="/admin/staff/import"
                  className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                >
                  Import File
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-card text-card-foreground shadow-sm rounded-lg p-4 sm:p-6">
        <p className="text-muted-foreground text-sm">
          Staff list will appear here...
        </p>
      </div>
    </>
  );
}

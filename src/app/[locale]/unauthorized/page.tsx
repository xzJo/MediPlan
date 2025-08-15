// app/unauthorized/page.tsx

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function UnauthorizedPage() {
  return (
    <main className="min-h-screen bg-background">
      {/* Responsive layout:
          - Mobile: hero image on top
          - md+: split screen with divider */}
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        <div className="relative h-56 sm:h-72 md:h-auto md:min-h-screen">
          <Image
            src="/images/auth-side.png"
            alt="Stethoscope with a red heart on white background"
            fill
            priority
            className="object-cover"
            sizes="(min-width: 768px) 50vw, 100vw"
          />
        </div>

        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                Access denied
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                You are not authorised to access this page.
              </p>
            </header>

            <div className="flex items-center gap-3 rounded-md border border-border bg-background p-4">
              <AlertTriangle
                className="h-5 w-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                Please sign in with an account that has the required
                permissions.
              </p>
            </div>

            <div className="mt-6">
              <Button
                asChild
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Link href="/login">Go to Login</Link>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

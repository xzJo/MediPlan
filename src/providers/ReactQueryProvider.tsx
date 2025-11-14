// src/providers/ReactQueryProvider.tsx
"use client";

import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export default function ReactQueryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // create QueryClient once per app lifetime on the client
  const [qc] = useState(() => {
    return new QueryClient({
      defaultOptions: {
        queries: {
          refetchOnWindowFocus: false,
          retry: 1,
        },
      },
    });
  });

  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

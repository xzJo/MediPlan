// services/langchain/vitest.setup.ts
import dotenv from "dotenv";
import { join } from "path";

// Explicitly load the .env file from the langchain root
dotenv.config({ path: join(__dirname, ".env") });

console.log("[vitest.setup] Loaded .env file from", join(__dirname, ".env"));

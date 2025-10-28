// eslint.config.mjs
import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  // 1) Ignore generated runtime/client files entirely
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "dist/**",
      "out/**",
      "build/**",
      // IMPORTANT: ignore generated Prisma client/runtime
      "src/generated/**",
      // if you have other generated locations, add them:
      // "prisma/generated/**",
    ],
  },

  // 2) Keep your Next/TS recommended rules
  ...compat.extends("next/core-web-vitals", "next/typescript"),

  // 3) Also add an override to explicitly disable a few semantically incompatible
  //    rules for the generated folder (optional, but safe).
  {
    files: ["src/generated/**"],
    rules: {
      "@typescript-eslint/no-this-alias": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
];

export default eslintConfig;

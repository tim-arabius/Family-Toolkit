import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/lib/**", "**/dev-dist/**", "**/node_modules/**", ".emulator-data/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    languageOptions: { globals: globals.browser },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    files: ["functions/**/*.{ts,mjs}", "scripts/**/*.{js,mjs,ts}", "*.js"],
    languageOptions: { globals: globals.node },
  },
);

// Generates lib/database.types.ts for the linked dev project.
// Reads SUPABASE_PROJECT_REF from .env.local, because $VAR doesn't expand in
// npm scripts on Windows cmd.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

process.loadEnvFile(".env.local");
const ref = process.env.SUPABASE_PROJECT_REF;
if (!ref) {
  console.error("SUPABASE_PROJECT_REF is missing from .env.local");
  process.exit(1);
}

// Run the CLI's JS entry with node directly: no shell, so it works the same on Windows.
const types = execFileSync(
  process.execPath,
  ["node_modules/supabase/dist/supabase.js", "gen", "types", "typescript", "--project-id", ref],
  { encoding: "utf8" },
);
writeFileSync("lib/database.types.ts", types);
console.log("Wrote lib/database.types.ts");

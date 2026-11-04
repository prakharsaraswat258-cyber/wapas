// Loads env files for scripts and tests. The first file that sets a name wins,
// and variables already in process.env are never overwritten.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function loadEnvFiles(files: string[]) {
  for (const file of files) {
    if (!existsSync(file)) continue;
    const values = parseEnv(readFileSync(file, "utf8"));
    for (const [name, value] of Object.entries(values)) {
      if (process.env[name] === undefined && value !== undefined) process.env[name] = value;
    }
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing (set it in .env.local or .env.test)`);
  return value;
}

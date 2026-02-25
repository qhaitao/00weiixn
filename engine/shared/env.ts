import { config } from "dotenv";
import { resolve } from "path";

const envPath = resolve(import.meta.dir, "../.env");
config({ path: envPath });

export function env(key: string, fallback?: string): string {
  const val = process.env[key];
  if (!val && fallback === undefined) {
    throw new Error(`环境变量 ${key} 未配置，请检查 engine/.env`);
  }
  return val ?? fallback!;
}

export function envOptional(key: string): string | undefined {
  return process.env[key];
}

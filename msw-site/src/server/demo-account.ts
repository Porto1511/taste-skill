import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { config } from "./config";

/** The three people the demo account shows round as. */
export const DEMO_VIEWS = [
  { id: "site", label: "Site lad", key: "ian" },
  { id: "manager", label: "Manager", key: "dave" },
  { id: "office", label: "Office", key: "claire" },
] as const;

const COOKIE = "msw_demo_ok";
const token = () => createHash("sha256").update(`msw-demo:${config.demoPasscode ?? ""}`).digest("hex");

/** True when no code is set, or this browser has already given it. */
export async function demoUnlocked() {
  if (!config.demoPasscode) return true;
  return (await cookies()).get(COOKIE)?.value === token();
}

export async function unlockDemo(code: string) {
  if (!config.demoPasscode || code.trim() !== config.demoPasscode) return false;
  (await cookies()).set(COOKIE, token(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 90, path: "/" });
  return true;
}

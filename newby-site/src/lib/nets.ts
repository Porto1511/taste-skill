/** Shared net helpers (safe for the browser). */

export type NetStatus = "yard" | "on_job" | "quarantine" | "retired";

export const NET_STATUS: Record<NetStatus, { label: string; tone: "ok" | "info" | "danger" | "neutral" }> = {
  yard: { label: "In the yard", tone: "ok" },
  on_job: { label: "On a job", tone: "info" },
  quarantine: { label: "Out of use", tone: "danger" },
  retired: { label: "Retired", tone: "neutral" },
};

/** "926519 3x15" -> "3x15"; "10 x 12" -> "10x12". */
export function sizeFromModel(model: string | null | undefined): string | null {
  if (!model) return null;
  const m = model.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
  return m ? `${m[1]}x${m[2]}` : null;
}

/**
 * What a scanned tag or typed number means.  ON!Track tags carry a number
 * (e.g. "411 591 485"); a code may also come as a link with the number in it.
 */
export function cleanScanCode(raw: string): string {
  const text = raw.trim();
  const spaced = text.replace(/[\s-]+/g, "");
  if (/^\d{5,20}$/.test(spaced)) return spaced;
  const digits = text.match(/\d{7,12}/g);
  if (digits && /[/:?=]/.test(text)) return digits[digits.length - 1];
  return text;
}

export function netLabel(n: { scan_code: string; size: string | null }) {
  return `${n.scan_code}${n.size ? ` · ${n.size}` : ""}`;
}

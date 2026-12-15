import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { DayworkDetail, DeliveryDetail, HandoverDetail } from "../queries/handovers";
import type { SiteVisitDetail } from "../queries/site-visits";
import type { VariationDetail } from "../queries/variations";
import type { ReportDetail } from "../queries/site";
import type { DiaryEntry } from "../queries/diary";
import { ANSWERS, AREA_STATUS, BLOCKER_OWNERS, BLOCKER_SEVERITY, CHECKLIST, READY_OUTCOMES, VISIT_TYPES, labelOf } from "@/lib/site-visit";
import { COMPANY, MSW_LOGO_PATHS, MSW_LOGO_VIEWBOX } from "@/lib/company";
import { DAYS, HANDOVER_TRADES, NOTES_FIELD, townFrom } from "@/lib/handover";

/*
  MSW completion certificates and daywork sheets, laid out like the paper
  forms (A4 landscape).  One electronic original serves as both the MSW
  (white) and client (yellow) copy.
*/

const W = 841.89, H = 595.28, M = 40;
const black = rgb(0, 0, 0);
const grey = rgb(0.4, 0.4, 0.4);
const red = rgb(0xd3 / 255, 0x11 / 255, 0x12 / 255);

const clean = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/×/g, "x").replace(/…/g, "...")
    .replace(/[^\x20-\x7E -ÿ–—•]/g, "?");

function wrap(text: string, font: PDFFont, size: number, max: number) {
  const out: string[] = [];
  for (const para of clean(text).split("\n")) {
    let cur = "";
    for (const w of para.split(/\s+/)) {
      const next = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > max && cur) { out.push(cur); cur = w; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

type Fonts = { reg: PDFFont; bold: PDFFont };

/** Cut text to fit a width, with an ellipsis. */
function fit(s: string, font: PDFFont, size: number, max: number) {
  let t = clean(s);
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  while (t && font.widthOfTextAtSize(`${t}...`, size) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

/** A4 portrait, for reports and the diary (read on screen and printed upright). */
const PW = 595.28, PH = 841.89;

function box(p: PDFPage, x: number, y: number, w: number, h: number) {
  p.drawRectangle({ x, y, width: w, height: h, borderColor: black, borderWidth: 0.9 });
}
function txt(p: PDFPage, s: string, x: number, y: number, size: number, font: PDFFont, color = black) {
  p.drawText(clean(s), { x, y, size, font, color });
}
function centred(p: PDFPage, s: string, cx: number, y: number, size: number, font: PDFFont) {
  const t = clean(s);
  p.drawText(t, { x: cx - font.widthOfTextAtSize(t, size) / 2, y, size, font, color: black });
}
function para(p: PDFPage, s: string, x: number, y: number, w: number, size: number, font: PDFFont, centre = false, lineGap = 3) {
  let yy = y;
  for (const line of wrap(s, font, size, w)) {
    if (centre) centred(p, line, x + w / 2, yy, size, font); else txt(p, line, x, yy, size, font);
    yy -= size + lineGap;
  }
  return yy;
}
function tick(p: PDFPage, cx: number, cy: number) {
  p.drawLine({ start: { x: cx - 6, y: cy }, end: { x: cx - 1.5, y: cy - 5 }, thickness: 2, color: black });
  p.drawLine({ start: { x: cx - 1.5, y: cy - 5 }, end: { x: cx + 7, y: cy + 6 }, thickness: 2, color: black });
}

/** Logo + company details, top right (as on the paper forms). */
function letterhead(p: PDFPage, f: Fonts, cx = 640) {
  const H = p.getHeight();
  const v = MSW_LOGO_VIEWBOX;
  const logoW = 180;
  const scale = logoW / v.w;
  const x = cx - logoW / 2 - v.x * scale;
  const y = H - 36 + v.y * scale;
  for (const d of MSW_LOGO_PATHS) p.drawSvgPath(d, { x, y, scale, color: red });
  let ly = H - 36 - v.h * scale - 18;
  const big = cx < 600 ? 8.5 : 9.5, small = cx < 600 ? 8 : 8.5; // smaller on an upright page
  for (const [line, size] of [[COMPANY.address, big], [`Tel: ${COMPANY.phone}`, big], [`Email: ${COMPANY.email}`, small], [`Web: ${COMPANY.web}`, small]] as const) {
    centred(p, line, cx, ly, size, f.reg);
    ly -= size + 7;
  }
}

/** Our Ref No / Customer / Contract Title / Contract Town table. */
function refTable(p: PDFPage, f: Fonts, title: string, rows: [string, string][], lw = 100, vw = 280) {
  const H = p.getHeight();
  const rh = 19;
  centred(p, title, M + (lw + vw) / 2, H - 52, 15, f.bold);
  let y = H - 78;
  for (const [label, value] of rows) {
    box(p, M, y - rh, lw, rh);
    box(p, M + lw, y - rh, vw, rh);
    centred(p, label, M + lw / 2, y - 13.5, 9.5, f.reg);
    txt(p, fit(value, f.bold, 9.5, vw - 10), M + lw + 6, y - 13.5, 9.5, f.bold);
    y -= rh;
  }
  return y;
}

function daysRow(p: PDFPage, f: Fonts, y: number, ticked: string[]) {
  const widths = [100, 104, 115, 106, 90, 104, 143];
  let x = M;
  DAYS.forEach((d, i) => {
    box(p, x, y - 18, widths[i], 18);
    box(p, x, y - 40, widths[i], 22);
    centred(p, d.label, x + widths[i] / 2, y - 13, 10, f.bold);
    if (ticked.includes(d.id)) tick(p, x + widths[i] / 2, y - 29);
    x += widths[i];
  });
  return y - 40;
}

async function signatureBlock(pdf: PDFDocument, p: PDFPage, f: Fonts, y: number, o: {
  dateLabel: string; date: string; msw: Buffer | null; mswName: string; client: Buffer; clientName: string; clientRole: string; mswLabel?: string;
}) {
  const dots = (x: number, yy: number, w: number) => p.drawLine({ start: { x, y: yy }, end: { x: x + w, y: yy }, thickness: 0.6, color: grey, dashArray: [1, 2] });
  const place = async (bytes: Buffer, x: number, yy: number) => {
    const img: PDFImage = await pdf.embedPng(bytes);
    const s = Math.min(170 / img.width, 34 / img.height, 1);
    p.drawImage(img, { x, y: yy - 2, width: img.width * s, height: img.height * s });
  };
  txt(p, o.dateLabel, M, y, 10.5, f.reg);
  dots(M + 90, y - 2, 190);
  txt(p, o.date, M + 96, y + 1, 10.5, f.bold);
  txt(p, "Signed Client", 460, y, 10.5, f.reg);
  dots(560, y - 2, 200);
  await place(o.client, 566, y - 4);
  y -= 40;
  txt(p, o.mswLabel ?? "Signed MSW", M, y, 10.5, f.reg);
  dots(M + 90, y - 2, 190);
  if (o.msw) await place(o.msw, M + 96, y - 4);
  txt(p, "Print Name", 460, y, 10.5, f.reg);
  dots(560, y - 2, 200);
  txt(p, o.clientName.toUpperCase(), 566, y + 1, 10.5, f.bold);
  if (o.clientRole) txt(p, o.clientRole, 566, y - 12, 7.5, f.reg, grey);
  y -= 28;
  txt(p, "Print Name", M, y, 10.5, f.reg);
  dots(M + 90, y - 2, 190);
  txt(p, o.mswName.toUpperCase(), M + 96, y + 1, 10.5, f.bold);
  return y - 20;
}

function footer(p: PDFPage, f: Fonts, text: string) {
  txt(p, clean(text).slice(0, 190), M, 20, 7, f.reg, grey);
}

const ukDate = (iso: string) => {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/London" }).format(d);
};
const ukDateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(new Date(iso));

export async function buildHandoverCertificate(
  h: HandoverDetail, signatures: { client: Buffer; msw: Buffer | null }, photos: Buffer[],
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${h.job_number} completion certificate — ${h.title}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const refs: [string, string][] = [
    ["Our Ref No:", h.job_number], ["Customer", h.main_contractor?.replace(/ \(fictional\)$/, "") ?? h.signer_company],
    ["Contract Title", h.job_name], ["Contract Town:", townFrom(h.site_address)],
  ];
  const trades = HANDOVER_TRADES.filter((t) => h.scopes.includes(t.id));
  const legacy = trades.length && !Object.keys(h.details ?? {}).length; // signed before certificates existed

  for (const t of trades) {
    const p = pdf.addPage([W, H]);
    letterhead(p, f);
    let y = refTable(p, f, t.title, refs) - 26;
    const d = (h.details?.[t.id] ?? {}) as Record<string, string>;
    const area = h.area_name ? `${h.area_name}` : "";

    if (t.id === "netting") {
      box(p, M, y - 20, W - 2 * M, 20);
      txt(p, t.statement, M + 4, y - 14, 10, f.reg);
      const top = y - 20, hgt = 150, half = (W - 2 * M) / 2;
      box(p, M, top - hgt, half, hgt);
      box(p, M + half, top - hgt, half, hgt);
      txt(p, "Gridlines / Level:-", M + 8, top - 14, 10, f.reg);
      txt(p, "Serial numbers of nets used:-", M + half + 8, top - 14, 10, f.reg);
      para(p, d.gridlines ?? (legacy ? area : ""), M + 8, top - 32, half - 16, 10.5, f.bold);
      para(p, d.serials ?? "", M + half + 8, top - 32, half - 16, 10.5, f.bold);
      y = top - hgt - 12;
    } else if (t.id === "studs") {
      const rows: [string, string][] = [["Floor Level:", d.floorLevel ?? area], ["Total Studs Welded:", d.totalStuds ?? ""], ["Stud Size:", d.studSize ?? ""]];
      let ry = y;
      for (const [label, value] of rows) {
        box(p, M + 0, ry - 30, 100, 30);
        box(p, M + 100, ry - 30, 280, 30);
        para(p, label, M + 4, ry - 13, 92, 10, f.reg, true, 1);
        txt(p, value.slice(0, 55), M + 106, ry - 19, 11, f.bold);
        ry -= 30;
      }
      para(p, t.statement, 470, y - 4, 330, 11, f.reg, true, 4);
      y = ry - 12;
    } else {
      txt(p, "Area Fixed (Deck & Edge Trim):", M, y - 6, 11, f.bold);
      para(p, d.area ?? (legacy ? `${area} ${h.title}` : ""), M, y - 24, 380, 10.5, f.reg);
      para(p, t.statement, 470, y - 20, 330, 11, f.reg, true, 4);
      y = y - 110;
    }

    // Notes / not finished
    const notes = d.notes?.trim();
    box(p, M, y - 44, W - 2 * M, 44);
    txt(p, `${NOTES_FIELD.label.replace(" / anything", " / items")}:`, M + 6, y - 13, 9.5, f.bold);
    para(p, notes || "None", M + 6, y - 27, W - 2 * M - 12, 9.5, f.reg, false, 2);
    y -= 56;

    y = daysRow(p, f, y, h.days_worked ?? []);
    y -= 30;
    await signatureBlock(pdf, p, f, y, {
      dateLabel: "W/C Date", date: h.week_commencing ? ukDate(h.week_commencing) : ukDate(h.signed_at),
      msw: signatures.msw, mswName: h.msw_signer_name ?? h.captured_by_name,
      client: signatures.client, clientName: h.signer_name, clientRole: [h.signer_position, h.signer_company].filter(Boolean).join(", "),
    });
    footer(p, f, `Signed electronically on site via MSW Site, ${ukDateTime(h.signed_at)} (UK). ${area ? `Area: ${area}. ` : ""}Ref ${h.id.slice(0, 8)}. MSW copy and client copy are identical.`);
  }

  if (photos.length) {
    const p = pdf.addPage([W, H]);
    txt(p, `Photos — ${h.job_number} ${h.title}`, M, H - 40, 13, f.bold);
    const cols = 3, gw = (W - 2 * M - 2 * 12) / cols, gh = 220;
    for (const [i, bytes] of photos.slice(0, 6).entries()) {
      const img = await pdf.embedJpg(bytes);
      const s = Math.min(gw / img.width, gh / img.height);
      const x = M + (i % cols) * (gw + 12);
      const y = H - 70 - Math.floor(i / cols) * (gh + 16) - img.height * s;
      p.drawImage(img, { x, y, width: img.width * s, height: img.height * s });
    }
    footer(p, f, `Ref ${h.id.slice(0, 8)}`);
  }
  return Buffer.from(await pdf.save());
}

export async function buildDayworkSheet(d: DayworkDetail, signatures: { client: Buffer; msw: Buffer }): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.job_number} daywork sheet — w/c ${d.week_commencing}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const p = pdf.addPage([W, H]);
  letterhead(p, f);
  let y = refTable(p, f, "DAYWORK SHEET", [
    ["Our Ref No:", d.job_number], ["Customer", d.main_contractor?.replace(/ \(fictional\)$/, "") ?? d.client_company],
    ["Contract Title", d.job_name], ["Contract Town:", townFrom(d.site_address)],
  ]) - 22;

  // Name | Trade | Mon..Sun | Total Hours
  const cols = [150, 160, 50, 50, 50, 50, 50, 50, 50, 101];
  const heads = ["Name", "Trade", ...DAYS.map((x) => x.short), "Total Hours"];
  const fmt = (n: number) => (n ? (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "")) : "");
  const rows = Math.max(4, d.workers.length);
  let x = M;
  heads.forEach((hd, i) => { box(p, x, y - 18, cols[i], 18); centred(p, hd, x + cols[i] / 2, y - 13, 9.5, i < 2 ? f.bold : f.reg); x += cols[i]; });
  y -= 18;
  for (let r = 0; r < rows; r++) {
    const w = d.workers[r];
    x = M;
    const vals = w ? [w.name, w.trade, ...DAYS.map((day) => fmt(Number(w.hours[day.id] ?? 0))), fmt(DAYS.reduce((s, day) => s + Number(w.hours[day.id] ?? 0), 0))] : Array(10).fill("");
    vals.forEach((v, i) => {
      box(p, x, y - 18, cols[i], 18);
      if (i < 2) txt(p, String(v).slice(0, 28), x + 4, y - 13, 9, f.reg); else centred(p, String(v), x + cols[i] / 2, y - 13, 9.5, i === 9 ? f.bold : f.reg);
      x += cols[i];
    });
    y -= 18;
  }
  y -= 12;
  const fullW = W - 2 * M;
  box(p, M, y - 62, fullW, 62);
  txt(p, "Description of work:", M + 6, y - 13, 9.5, f.reg);
  para(p, d.description, M + 6, y - 28, fullW - 12, 9.5, f.bold, false, 2);
  y -= 74;
  box(p, M, y - 20, 120, 20); box(p, M + 120, y - 20, 140, 20);
  centred(p, "Week Commencing:", M + 60, y - 14, 10, f.reg);
  centred(p, ukDate(d.week_commencing), M + 190, y - 14, 10, f.bold);
  const cx = W - M - 380;
  box(p, cx, y - 20, 200, 20); box(p, cx + 200, y - 20, 90, 20); box(p, cx + 290, y - 20, 90, 20);
  centred(p, "Is work Complete:", cx + 100, y - 14, 10, f.reg);
  centred(p, "Yes", cx + 245, y - 14, 10, d.work_complete ? f.bold : f.reg);
  centred(p, "No", cx + 335, y - 14, 10, d.work_complete ? f.reg : f.bold);
  p.drawEllipse({ x: d.work_complete ? cx + 245 : cx + 335, y: y - 10, xScale: 22, yScale: 8, borderColor: black, borderWidth: 1.2 });
  y -= 32;
  box(p, M, y - 40, fullW, 40);
  txt(p, "Materials used:", M + 6, y - 13, 9.5, f.reg);
  para(p, d.materials ?? "None", M + 6, y - 27, fullW - 12, 9.5, f.bold, false, 2);
  y -= 64;
  await signatureBlock(pdf, p, f, y, {
    dateLabel: "Date", date: ukDate(d.signed_at), msw: signatures.msw, mswName: d.msw_signer_name ?? d.captured_by_name,
    client: signatures.client, clientName: d.client_name, clientRole: [d.client_position, d.client_company].filter(Boolean).join(", "),
  });
  footer(p, f, `Signed electronically on site via MSW Site, ${ukDateTime(d.signed_at)} (UK). Ref ${d.id.slice(0, 8)}. MSW copy and client copy are identical.`);
  return Buffer.from(await pdf.save());
}

export async function buildDeliveryNote(d: DeliveryDetail, signatures: { receiver: Buffer; driver: Buffer }, photos: Buffer[] = []): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.job_number} delivery note — ${ukDate(d.signed_at)}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const p = pdf.addPage([W, H]);
  letterhead(p, f);
  let y = refTable(p, f, "DELIVERY NOTE", [
    ["Our Ref No:", d.job_number], ["Contract Title", d.job_name ?? ""],
    ["Delivery Address", `${d.site_address}${d.postcode ? `, ${d.postcode}` : ""}`], ["Customer", d.main_contractor?.replace(/ \(fictional\)$/, "") ?? d.receiver_company],
  ]) - 22;
  const fullW = W - 2 * M;
  // Items
  const qtyW = 140;
  box(p, M, y - 18, fullW - qtyW, 18); box(p, M + fullW - qtyW, y - 18, qtyW, 18);
  txt(p, "Description of goods delivered", M + 6, y - 13, 10, f.bold);
  centred(p, "Quantity", M + fullW - qtyW / 2, y - 13, 10, f.bold);
  y -= 18;
  const rows = Math.max(5, Math.min(d.items.length, 12));
  for (let i = 0; i < rows; i++) {
    const it = d.items[i];
    box(p, M, y - 18, fullW - qtyW, 18); box(p, M + fullW - qtyW, y - 18, qtyW, 18);
    if (it) { txt(p, it.description.slice(0, 110), M + 6, y - 13, 9.5, f.reg); centred(p, it.quantity, M + fullW - qtyW / 2, y - 13, 9.5, f.reg); }
    y -= 18;
  }
  if (d.items.length > 12) { txt(p, `+ ${d.items.length - 12} more item(s) — see MSW Site record`, M, y - 12, 8.5, f.reg, grey); y -= 14; }
  y -= 10;
  const half = fullW / 2;
  box(p, M, y - 20, half, 20); box(p, M + half, y - 20, half, 20);
  txt(p, `Delivered by: ${d.delivered_by}`, M + 6, y - 14, 10, f.bold);
  txt(p, `Vehicle reg: ${d.vehicle_reg ?? "—"}`, M + half + 6, y - 14, 10, f.bold);
  y -= 30;
  box(p, M, y - 40, fullW, 40);
  txt(p, "Notes (shortages / damage):", M + 6, y - 13, 9.5, f.bold);
  para(p, d.notes || "None", M + 6, y - 27, fullW - 12, 9.5, f.reg, false, 2);
  y -= 64;
  // Signatures: driver (left), receiver (right)
  const dots = (x: number, yy: number, w: number) => p.drawLine({ start: { x, y: yy }, end: { x: x + w, y: yy }, thickness: 0.6, color: grey, dashArray: [1, 2] });
  const place = async (bytes: Buffer, x: number, yy: number) => {
    const img = await pdf.embedPng(bytes);
    const s = Math.min(170 / img.width, 34 / img.height, 1);
    p.drawImage(img, { x, y: yy - 2, width: img.width * s, height: img.height * s });
  };
  txt(p, "Date / time", M, y, 10.5, f.reg); dots(M + 90, y - 2, 190); txt(p, ukDateTime(d.signed_at), M + 96, y + 1, 10.5, f.bold);
  txt(p, "Received by", 460, y, 10.5, f.reg); dots(560, y - 2, 200); await place(signatures.receiver, 566, y - 4);
  y -= 40;
  txt(p, "Driver", M, y, 10.5, f.reg); dots(M + 90, y - 2, 190); await place(signatures.driver, M + 96, y - 4);
  txt(p, "Print Name", 460, y, 10.5, f.reg); dots(560, y - 2, 200); txt(p, d.receiver_name.toUpperCase(), 566, y + 1, 10.5, f.bold);
  txt(p, [d.receiver_position, d.receiver_company].filter(Boolean).join(", "), 566, y - 12, 7.5, f.reg, grey);
  y -= 28;
  txt(p, "Print Name", M, y, 10.5, f.reg); dots(M + 90, y - 2, 190); txt(p, d.delivered_by.toUpperCase(), M + 96, y + 1, 10.5, f.bold);
  if (photos.length) txt(p, `${photos.length} photo${photos.length === 1 ? "" : "s"} of the delivery attached on the following page${photos.length > 4 ? "s" : ""}.`, M, y - 22, 9, f.reg, grey);
  footer(p, f, `Signed electronically on site via MSW Site, ${ukDateTime(d.signed_at)} (UK). Ref ${d.id.slice(0, 8)}. MSW copy and receiver copy are identical.`);
  // Photos of what arrived, four to a page.
  for (let i = 0; i < photos.length; i += 4) {
    const pp = pdf.addPage([W, H]);
    txt(pp, `${d.job_number} delivery — photos`, M, H - M, 12, f.bold);
    const cellW = (W - 2 * M - 20) / 2, cellH = (H - 2 * M - 50) / 2;
    for (let k = 0; k < 4 && i + k < photos.length; k++) {
      const img = await pdf.embedJpg(photos[i + k]);
      const s2 = Math.min(cellW / img.width, (cellH - 16) / img.height);
      const cx = M + (k % 2) * (cellW + 20), cy = H - M - 30 - (Math.floor(k / 2) + 1) * cellH;
      pp.drawImage(img, { x: cx, y: cy + 16, width: img.width * s2, height: img.height * s2 });
      const cap = d.photos?.[i + k]?.caption;
      txt(pp, clean(`Photo ${i + k + 1}${cap ? ` — ${cap}` : ""}`).slice(0, 90), cx, cy + 4, 8.5, f.reg, grey);
    }
  }
  return Buffer.from(await pdf.save());
}

/** Site visit report (office use): flows over as many pages as it needs, photos at the end. */
export async function buildSiteVisitReport(v: SiteVisitDetail, photos: Buffer[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${v.job_number} site visit — ${ukDate(v.visit_date)}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const fullW = PW - 2 * M;
  const green = rgb(0.08, 0.45, 0.2), amber = rgb(0.6, 0.36, 0);
  let p = pdf.addPage([PW, PH]);
  let pageNo = 1;
  letterhead(p, f, PW - M - 85);
  let y = refTable(p, f, "SITE VISIT REPORT", [
    ["Our Ref No:", v.job_number], ["Contract Title", v.job_name ?? ""], ["Site Address", v.site_address],
    ["Visit", `${ukDate(v.visit_date)} · ${labelOf(VISIT_TYPES, v.visit_type)} · ${v.visited_by_name}`],
  ], 85, 210) - 14;
  if (v.met_name || v.met_phone) { txt(p, `Met on site: ${[v.met_name, v.met_phone].filter(Boolean).join(", ")}`, M, y, 9.5, f.reg); y -= 16; }
  y -= 4;
  const foot = () => {
    footer(p, f, `MSW site visit report, ${ukDate(v.visit_date)}. Ref ${v.id.slice(0, 8)}.`);
    const t = `Page ${pageNo}`;
    p.drawText(t, { x: PW - M - f.reg.widthOfTextAtSize(t, 7), y: 20, size: 7, font: f.reg, color: grey });
  };
  const ensure = (space: number) => {
    if (y - space >= 44) return;
    foot();
    p = pdf.addPage([PW, PH]);
    pageNo++;
    txt(p, `${v.job_number} site visit - ${ukDate(v.visit_date)} (continued)`, M, PH - M, 9, f.reg, grey);
    y = PH - M - 22;
  };
  const heading = (t: string) => { ensure(44); y -= 10; txt(p, t.toUpperCase(), M, y, 10.5, f.bold, red); y -= 6; p.drawLine({ start: { x: M, y }, end: { x: M + fullW, y }, thickness: 0.6, color: red }); y -= 14; };
  const paraLines = (text: string, x: number, w: number, size = 10, font = f.reg, color = black) => {
    for (const ln of wrap(text, font, size, w)) { ensure(size + 4); txt(p, ln, x, y, size, font, color); y -= size + 3.5; }
  };

  // --- Summary: the answer first. -------------------------------------------------
  const counts = { ready: 0, part: 0, not_ready: 0 } as Record<string, number>;
  for (const a of v.areas) counts[a.status] = (counts[a.status] ?? 0) + 1;
  const open = v.blockers.filter((b) => !b.cleared_at);
  const stops = open.filter((b) => b.severity === "stops").length;
  const summary: [string, string][] = [
    ["Proposed start", v.proposed_start ? ukDate(v.proposed_start) : "Not set"],
    ["Men needed", v.men_needed || "-"],
    ["Plant needed", v.plant_needed || "-"],
  ];
  if (v.areas.length) summary.push(["Areas", [counts.ready && `${counts.ready} ready`, counts.part && `${counts.part} part ready`, counts.not_ready && `${counts.not_ready} not ready`].filter(Boolean).join(", ")]);
  summary.push(["Could stop or slow us", open.length ? `${open.length} open (${stops} would stop the start)` : "Nothing open"]);
  if (v.actions.length) summary.push(["Actions", `${v.actions.length} agreed (listed below)`]);
  const condLines = v.ready === "conditional" && v.conditions ? wrap(`If: ${v.conditions}`, f.reg, 10, fullW - 24) : [];
  const boxH = 30 + condLines.length * 13.5 + summary.length * 15 + 10;
  ensure(boxH + 10);
  p.drawRectangle({ x: M, y: y - boxH, width: fullW, height: boxH, color: rgb(0.965, 0.965, 0.96), borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.6 });
  const outcomeColour = v.ready === "yes" ? green : v.ready === "conditional" ? amber : red;
  let by = y - 22;
  p.drawText(clean(`Outcome: ${labelOf(READY_OUTCOMES, v.ready)}`), { x: M + 12, y: by, size: 14, font: f.bold, color: outcomeColour });
  by -= 18;
  for (const ln of condLines) { txt(p, ln, M + 12, by, 10, f.reg); by -= 13.5; }
  for (const [label, value] of summary) {
    txt(p, label, M + 12, by, 9.5, f.reg, grey);
    txt(p, fit(value, f.bold, 10, fullW - 160), M + 150, by, 10, f.bold);
    by -= 15;
  }
  y -= boxH + 6;

  // --- Notes, in full (what was said or dictated on site). ------------------------
  if (v.notes) {
    heading("Notes");
    for (const para of v.notes.split(/\n\s*\n/)) { paraLines(para.replace(/\n/g, " "), M, fullW); y -= 5; }
  }

  // --- What could stop us, and the actions. --------------------------------------
  if (v.blockers.length) {
    heading("What could stop or slow us");
    for (const b of v.blockers) {
      ensure(30);
      const tag = `${labelOf(BLOCKER_SEVERITY, b.severity)} · ${labelOf(BLOCKER_OWNERS, b.owner)} to sort${b.cleared_at ? ` · cleared ${ukDate(b.cleared_at)}` : ""}`;
      txt(p, "•", M + 2, y, 10, f.bold, b.cleared_at ? grey : b.severity === "stops" ? red : amber);
      paraLines(b.text, M + 14, fullW - 14, 10, f.bold, b.cleared_at ? grey : black);
      txt(p, tag, M + 14, y, 8.5, f.reg, grey);
      y -= 15;
    }
  }
  if (v.actions.length) {
    heading("Actions");
    const cw = [fullW - 200, 120, 80];
    ensure(40);
    box(p, M, y - 16, fullW, 16);
    ["What", "Who", "By"].forEach((h, i) => txt(p, h, M + 5 + cw.slice(0, i).reduce((s2, n) => s2 + n, 0), y - 11.5, 9, f.bold));
    y -= 16;
    for (const a of v.actions) {
      const lines = wrap(a.what, f.reg, 9.5, cw[0] - 10);
      const h = Math.max(18, lines.length * 12 + 6);
      ensure(h + 4);
      box(p, M, y - h, fullW, h);
      lines.forEach((ln, i) => txt(p, ln, M + 5, y - 12.5 - i * 12, 9.5, f.reg));
      txt(p, fit(a.who || "-", f.reg, 9.5, cw[1] - 10), M + 5 + cw[0], y - 12.5, 9.5, f.reg);
      txt(p, fit(a.by || "-", f.reg, 9.5, cw[2] - 10), M + 5 + cw[0] + cw[1], y - 12.5, 9.5, f.reg);
      y -= h;
    }
    y -= 6;
  }

  // --- Areas. --------------------------------------------------------------------
  if (v.areas.length) {
    heading("What's ready, by floor / area");
    for (const a of v.areas) {
      ensure(30);
      const col = a.status === "ready" ? green : a.status === "part" ? amber : red;
      txt(p, fit(a.name, f.bold, 10, 200), M, y, 10, f.bold);
      p.drawText(clean(labelOf(AREA_STATUS, a.status)), { x: M + 210, y, size: 10, font: f.bold, color: col });
      if (a.expected) txt(p, fit(`Expected: ${a.expected}`, f.reg, 9.5, fullW - 310), M + 310, y, 9.5, f.reg, grey);
      y -= 14;
      if (a.note) { paraLines(a.note, M + 10, fullW - 10, 9.5, f.reg, grey); }
      y -= 3;
    }
  }

  // --- Checklist: points worth reading in full; the rest grouped. ---------------
  const notable: { label: string; answer: string; note: string; bad: boolean }[] = [];
  const fine: string[] = [];
  const notChecked: string[] = [];
  for (const g of CHECKLIST) for (const i of g.items) {
    const c = v.checklist[i.key];
    if (!c?.answer && !c?.note) { notChecked.push(i.label); continue; }
    const answer = c.answer ? labelOf(ANSWERS, c.answer) : "-";
    if (c.note || c.answer === "no" || c.answer === "partial") notable.push({ label: i.label, answer, note: c.note, bad: c.answer === "no" || c.answer === "partial" });
    else fine.push(`${i.label}: ${answer}`);
  }
  if (notable.length) {
    heading("Points to note");
    for (const n of notable) {
      ensure(30);
      txt(p, fit(n.label, f.bold, 10, fullW - 90), M, y, 10, f.bold);
      p.drawText(clean(n.answer), { x: M + fullW - f.bold.widthOfTextAtSize(clean(n.answer), 10), y, size: 10, font: f.bold, color: n.bad ? red : black });
      y -= 13.5;
      if (n.note) paraLines(n.note, M + 10, fullW - 10, 9.5);
      y -= 5;
    }
  }
  if (fine.length) {
    heading("Checked, nothing to add");
    const colW = (fullW - 16) / 2;
    for (let i = 0; i < fine.length; i += 2) {
      ensure(14);
      txt(p, fit(fine[i], f.reg, 9.5, colW), M, y, 9.5, f.reg);
      if (fine[i + 1]) txt(p, fit(fine[i + 1], f.reg, 9.5, colW), M + colW + 16, y, 9.5, f.reg);
      y -= 13;
    }
  }
  if (notChecked.length) {
    y -= 6;
    ensure(26);
    paraLines(`Not checked on this visit: ${notChecked.join(", ")}.`, M, fullW, 8.5, f.reg, grey);
  }

  // --- Photos, two per row. ------------------------------------------------------
  if (photos.length) {
    heading(`Photos (${photos.length})`);
    const cellW = (fullW - 16) / 2, cellH = 180;
    for (let i = 0; i < photos.length; i++) {
      const col = i % 2;
      if (col === 0) ensure(cellH + 24);
      const img = await pdf.embedJpg(photos[i]);
      const sc = Math.min(cellW / img.width, cellH / img.height);
      const x = M + col * (cellW + 16);
      p.drawImage(img, { x, y: y - img.height * sc, width: img.width * sc, height: img.height * sc });
      const cap = v.photos[i]?.caption;
      txt(p, fit(`Photo ${i + 1}${cap ? ` - ${cap}` : ""}`, f.reg, 8.5, cellW), x, y - cellH - 12, 8.5, f.reg, grey);
      if (col === 1 || i === photos.length - 1) y -= cellH + 26;
    }
  }
  foot();
  return Buffer.from(await pdf.save());
}

/** A variation: what the client asked for, who's doing it, signed by the operative then the client. No prices. */
export async function buildVariationSheet(v: VariationDetail, signatures: { client: Buffer; operative: Buffer }, photos: Buffer[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${v.job_number} variation — ${ukDate(v.signed_at)}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const p = pdf.addPage([W, H]);
  letterhead(p, f);
  let y = refTable(p, f, "VARIATION", [
    ["Our Ref No:", v.job_number], ["Customer", v.main_contractor?.replace(/ \(fictional\)$/, "") ?? v.client_company],
    ["Contract Title", v.job_name], ["Where:", v.area_name ?? townFrom(v.site_address)],
  ]) - 22;
  const fullW = W - 2 * M;
  box(p, M, y - 22, fullW, 22);
  txt(p, "Asked for by:", M + 6, y - 15, 10, f.reg);
  txt(p, clean(v.requested_by), M + 90, y - 15, 10, f.bold);
  txt(p, `Carried out by: ${clean(v.captured_by_company)}`, M + 420, y - 15, 10, f.reg);
  y -= 34;
  box(p, M, y - 120, fullW, 120);
  txt(p, "What the client has asked for:", M + 6, y - 13, 9.5, f.reg);
  para(p, v.description, M + 6, y - 28, fullW - 12, 10, f.bold, false, 3);
  y -= 132;
  box(p, M, y - 22, fullW, 22);
  txt(p, "Operatives:", M + 6, y - 15, 10, f.reg);
  txt(p, clean(v.operatives.join(", ")).slice(0, 120), M + 80, y - 15, 10, f.bold);
  y -= 34;
  if (photos.length) { txt(p, `${photos.length} photo${photos.length === 1 ? "" : "s"} attached on the following page${photos.length > 4 ? "s" : ""}.`, M, y, 9, f.reg, grey); }
  y -= 26;
  await signatureBlock(pdf, p, f, y, {
    dateLabel: "Date", date: ukDate(v.signed_at), msw: signatures.operative, mswName: v.operative_signer_name, mswLabel: "Signed Operative",
    client: signatures.client, clientName: v.client_name, clientRole: [v.client_position, v.client_company].filter(Boolean).join(", "),
  });
  footer(p, f, `Signed electronically on site via MSW Site, ${ukDateTime(v.signed_at)} (UK). Ref ${v.id.slice(0, 8)}. A record of the instruction only.`);

  // Photos, four to a page.
  for (let i = 0; i < photos.length; i += 4) {
    const pp = pdf.addPage([W, H]);
    txt(pp, `${v.job_number} variation — photos`, M, H - M, 12, f.bold);
    const cellW = (W - 2 * M - 20) / 2, cellH = (H - 2 * M - 50) / 2;
    for (let k = 0; k < 4 && i + k < photos.length; k++) {
      const img = await pdf.embedJpg(photos[i + k]);
      const s2 = Math.min(cellW / img.width, (cellH - 16) / img.height);
      const cx = M + (k % 2) * (cellW + 20), cy = H - M - 30 - (Math.floor(k / 2) + 1) * cellH;
      pp.drawImage(img, { x: cx, y: cy + 16, width: img.width * s2, height: img.height * s2 });
      const cap = v.photos[i + k]?.caption;
      txt(pp, clean(`Photo ${i + k + 1}${cap ? ` — ${cap}` : ""}`).slice(0, 90), cx, cy + 4, 8.5, f.reg, grey);
    }
  }
  return Buffer.from(await pdf.save());
}


const REPORT_KIND: Record<string, string> = { issue: "SITE ISSUE REPORT", progress: "PROGRESS REPORT", photo: "SITE PHOTO REPORT" };
const CATEGORY: Record<string, string> = {
  delay: "Delay", access: "Access problem", edge_protection: "Missing edge protection", materials: "Materials problem",
  drawing_query: "Drawing query", safety: "Safety concern", other: "Other",
};
const STATUS: Record<string, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };

/**
 * A site report to send to the client: what was reported, where, when and by whom,
 * with its photos.  The office's own replies are left out (they're internal).
 */
export async function buildSiteReportPdf(
  d: ReportDetail, job: { site_address: string | null; main_contractor: string | null }, photos: Buffer[],
): Promise<Buffer> {
  const r = d.report;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.job.job_number} — ${r.title}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const fullW = PW - 2 * M;
  let p = pdf.addPage([PW, PH]);
  letterhead(p, f, PW - M - 85);
  let y = refTable(p, f, REPORT_KIND[r.kind] ?? "SITE REPORT", [
    ["Our Ref No:", d.job.job_number], ["Contract Title", d.job.name], ["Site Address", job.site_address ?? ""],
    ["Customer", job.main_contractor?.replace(/ \(fictional\)$/, "") ?? ""],
  ], 85, 210) - 16;
  const footerText = `MSW site report, ${ukDateTime(r.created_at)} (UK). Ref ${r.id.slice(0, 8)}.`;
  const ensure = (space: number) => {
    if (y - space > 40) return;
    footer(p, f, footerText);
    p = pdf.addPage([PW, PH]);
    y = PH - M;
  };
  const facts: [string, string][] = [
    ["Reported", `${ukDateTime(r.created_at)} by ${r.author_name}${r.author_company_name ? `, ${r.author_company_name}` : ""}`],
    ["Where", r.area_name ?? "Whole job"],
    ...(r.kind === "issue" ? [["Type of issue", CATEGORY[r.category ?? ""] ?? "—"], ["Priority", (r.priority ?? "normal").replace(/^./, (c) => c.toUpperCase())]] as [string, string][] : []),
    ["Status", r.status ? STATUS[r.status] ?? r.status : "—"],
  ];
  for (const [label, value] of facts) {
    box(p, M, y - 18, 110, 18); box(p, M + 110, y - 18, fullW - 110, 18);
    txt(p, label, M + 6, y - 13, 9.5, f.reg);
    txt(p, fit(value, f.bold, 9.5, fullW - 122), M + 116, y - 13, 9.5, f.bold);
    y -= 18;
  }
  y -= 22;
  for (const ln of wrap(r.title, f.bold, 13, fullW)) { txt(p, ln, M, y, 13, f.bold); y -= 17; }
  y -= 3;
  if (r.description) {
    for (const ln of wrap(r.description, f.reg, 10, fullW)) { ensure(16); txt(p, ln, M, y, 10, f.reg); y -= 14; }
    y -= 6;
  }
  if (photos.length) {
    ensure(40);
    y -= 6;
    txt(p, `PHOTOS (${photos.length})`, M, y, 10.5, f.bold, red);
    y -= 14;
    const cellW = (fullW - 16) / 2, cellH = 180;
    for (let i = 0; i < photos.length; i++) {
      const col = i % 2;
      if (col === 0) ensure(cellH + 24);
      const img = await pdf.embedJpg(photos[i]);
      const s = Math.min(cellW / img.width, cellH / img.height);
      const x = M + col * (cellW + 16);
      p.drawImage(img, { x, y: y - img.height * s, width: img.width * s, height: img.height * s });
      const cap = d.photos[i]?.caption;
      txt(p, clean(`Photo ${i + 1}${cap ? ` — ${cap}` : ""}`).slice(0, 60), x, y - cellH - 12, 8.5, f.reg, grey);
      if (col === 1 || i === photos.length - 1) y -= cellH + 26;
    }
  }
  footer(p, f, footerText);
  return Buffer.from(await pdf.save());
}

const longDay = (d: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** The site diary for a job (or part of it): one block per gang per day, newest first, MSW-branded, A4 portrait. */
export async function buildDiaryPdf(
  job: { job_number: string; name: string; site_address: string | null; main_contractor: string | null },
  entries: DiaryEntry[], period: string,
  opts: { heading?: string; reports?: { title: string; when: string; by: string }[]; talks?: { title: string; when: string; by: string; signed: number }[] } = {},
): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${job.job_number} ${opts.heading ? "weekly report" : "site diary"} — ${period}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const fullW = PW - 2 * M;
  let p = pdf.addPage([PW, PH]);
  let pageNo = 1;
  letterhead(p, f, PW - M - 85);
  let y = refTable(p, f, opts.heading ?? "SITE DIARY", [
    ["Our Ref No:", job.job_number], ["Contract Title", job.name], ["Site Address", job.site_address ?? ""],
    ["Period", period],
  ], 85, 210) - 22;
  const foot = () => {
    footer(p, f, `MSW ${opts.heading ? "weekly report" : "site diary"}, ${job.job_number}. Printed ${ukDateTime(new Date().toISOString())} (UK).`);
    const t = `Page ${pageNo}`;
    p.drawText(t, { x: PW - M - f.reg.widthOfTextAtSize(t, 7), y: 20, size: 7, font: f.reg, color: grey });
  };
  const newPage = () => {
    foot();
    p = pdf.addPage([PW, PH]);
    pageNo++;
    txt(p, `${job.job_number} ${job.name} - site diary (continued)`, M, PH - M, 9, f.reg, grey);
    y = PH - M - 22;
  };
  const ensure = (space: number) => { if (y - space < 44) newPage(); };

  if (opts.reports) {
    txt(p, `SITE REPORTS THIS WEEK (${opts.reports.length})`, M, y, 10.5, f.bold, red);
    y -= 16;
    if (!opts.reports.length) { txt(p, "None.", M + 8, y, 10, f.reg, grey); y -= 14; }
    for (const r of opts.reports) {
      ensure(14);
      txt(p, fit(r.title, f.bold, 10, fullW - 230), M + 8, y, 10, f.bold);
      txt(p, fit(`${r.when}, ${r.by}`, f.reg, 9, 210), M + fullW - 210, y, 9, f.reg, grey);
      y -= 14;
    }
    if (opts.reports.length) { txt(p, "Each report follows the diary, with its photos.", M + 8, y, 8.5, f.reg, grey); y -= 12; }
    y -= 12;
    if (opts.talks) {
      ensure(40);
      txt(p, `TOOLBOX TALKS THIS WEEK (${opts.talks.length})`, M, y, 10.5, f.bold, red);
      y -= 16;
      if (!opts.talks.length) { txt(p, "None.", M + 8, y, 10, f.reg, grey); y -= 14; }
      for (const t of opts.talks) {
        ensure(14);
        txt(p, fit(t.title, f.bold, 10, fullW - 230), M + 8, y, 10, f.bold);
        txt(p, fit(`${t.when}, ${t.by}, ${t.signed} signed`, f.reg, 9, 210), M + fullW - 210, y, 9, f.reg, grey);
        y -= 14;
      }
      y -= 12;
    }
    ensure(40);
    txt(p, "SITE DIARY", M, y, 10.5, f.bold, red);
    y -= 18;
  }
  if (!entries.length) { txt(p, "No diary entries for this period.", M, y, 10.5, f.reg, grey); y -= 20; }
  let lastDay = "";
  for (const d of entries) {
    const work = wrap(d.work_done, f.reg, 10, fullW - 16);
    const extras: [string, string][] = [];
    if (d.on_site) extras.push(["On site", d.on_site]);
    if (d.held_up) extras.push(["Held up by", d.held_up]);
    const extraLines = extras.map(([l, v]) => [l, wrap(v, f.reg, 9.5, fullW - 90)] as const);
    const height = 24 + Math.min(work.length, 6) * 13 + extraLines.reduce((n, [, ls]) => n + Math.min(ls.length, 2) * 12 + 2, 0) + 22;
    if (d.diary_date !== lastDay) {
      ensure(26 + Math.min(height, 120));
      // Day heading: a red bar with the date.
      p.drawRectangle({ x: M, y: y - 20, width: fullW, height: 20, color: red });
      p.drawText(clean(longDay(d.diary_date)), { x: M + 8, y: y - 14, size: 10.5, font: f.bold, color: rgb(1, 1, 1) });
      y -= 30;
      lastDay = d.diary_date;
    } else ensure(Math.min(height, 120));

    // The gang's entry.
    txt(p, d.company_name, M + 8, y, 10, f.bold);
    y -= 15;
    for (const ln of work) { ensure(14); txt(p, ln, M + 8, y, 10, f.reg); y -= 13; }
    for (const [label, ls] of extraLines) {
      ensure(14);
      txt(p, `${label}:`, M + 8, y, 9.5, f.bold);
      ls.forEach((ln, i) => { if (i) { ensure(13); } txt(p, ln, M + 82, y, 9.5, f.reg); y -= 12; });
      y -= 1;
    }
    y -= 2;
    const by = `Written by ${d.created_by_name ?? "-"}${d.updated_by_name && d.updated_at !== d.created_at ? `, last changed by ${d.updated_by_name} ${ukDateTime(d.updated_at)}` : `, ${ukDateTime(d.created_at)}`}`;
    ensure(12);
    txt(p, fit(by, f.reg, 8, fullW - 16), M + 8, y, 8, f.reg, grey);
    y -= 10;
    p.drawLine({ start: { x: M, y }, end: { x: M + fullW, y }, thickness: 0.4, color: rgb(0.8, 0.8, 0.8) });
    y -= 14;
  }
  foot();
  return pdf;
}

/**
 * A toolbox talk register: the talk exactly as it was signed, then everyone who
 * signed it with their signature, and (for talks sent out) who hasn't yet.
 * A4 upright, MSW-branded.
 */
export async function buildToolboxRegisterPdf(
  d: {
    session: { id: string; mode: "in_person" | "sent"; title: string; body: string; site_note: string | null; given_by_name: string | null; given_on: string; company_name: string | null; custom: boolean };
    job: { job_number: string; name: string; site_address: string | null };
    signatures: { id: string; name: string; company_name: string | null; signed_at: string }[];
    people: { full_name: string; company_name: string; signed: boolean }[];
  },
  images: Map<string, Buffer>,
): Promise<Buffer> {
  const s = d.session;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.job.job_number} toolbox talk — ${s.title}`);
  pdf.setAuthor(COMPANY.name);
  const f: Fonts = { reg: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const fullW = PW - 2 * M;
  let p = pdf.addPage([PW, PH]);
  let pageNo = 1;
  letterhead(p, f, PW - M - 85);
  let y = refTable(p, f, "TOOLBOX TALK", [
    ["Our Ref No:", d.job.job_number], ["Contract Title", d.job.name], ["Site Address", d.job.site_address ?? ""],
    ["Given", `${ukDate(s.given_on)} by ${s.given_by_name ?? "-"}`],
  ], 85, 210) - 22;
  const foot = () => {
    footer(p, f, `MSW toolbox talk register, ${d.job.job_number}. ${s.mode === "sent" ? "Sent out; signed on each person's phone" : "Given in person; signed on site"}. Ref ${s.id.slice(0, 8)}.`);
    const t = `Page ${pageNo}`;
    p.drawText(t, { x: PW - M - f.reg.widthOfTextAtSize(t, 7), y: 20, size: 7, font: f.reg, color: grey });
  };
  const ensure = (space: number) => {
    if (y - space >= 44) return;
    foot();
    p = pdf.addPage([PW, PH]);
    pageNo++;
    txt(p, `${d.job.job_number} toolbox talk - ${s.title}`, M, PH - M, 9, f.reg, grey);
    y = PH - M - 22;
  };

  for (const ln of wrap(s.title, f.bold, 14, fullW)) { txt(p, ln, M, y, 14, f.bold); y -= 18; }
  txt(p, [s.custom ? "Written on site" : "From the MSW toolbox talk list", s.company_name ? `For ${s.company_name}` : "For everyone on the job"].join(" · "), M, y, 8.5, f.reg, grey);
  y -= 18;
  if (s.site_note) {
    const lines = wrap(s.site_note, f.reg, 9.5, fullW - 16);
    const h = 20 + lines.length * 12;
    ensure(h + 8);
    p.drawRectangle({ x: M, y: y - h + 10, width: fullW, height: h, color: rgb(1, 0.96, 0.85), borderColor: rgb(0.85, 0.65, 0.2), borderWidth: 0.6 });
    txt(p, "SITE NOTE", M + 8, y - 4, 8.5, f.bold, rgb(0.5, 0.3, 0));
    y -= 18;
    for (const ln of lines) { txt(p, ln, M + 8, y, 9.5, f.reg); y -= 12; }
    y -= 12;
  }
  // The talk, as signed: "## " headings, "- " bullets, paragraphs.
  for (const raw of s.body.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { y -= 4; continue; }
    if (line.startsWith("## ")) { ensure(30); y -= 4; txt(p, line.slice(3).toUpperCase(), M, y, 9.5, f.bold, red); y -= 14; continue; }
    const bullet = /^\s*[-*•]\s+/.test(line);
    const text = bullet ? line.replace(/^\s*[-*•]\s+/, "") : line;
    const lines = wrap(text, f.reg, 10, fullW - (bullet ? 14 : 0));
    lines.forEach((ln, i) => {
      ensure(14);
      if (bullet && i === 0) txt(p, "•", M + 2, y, 10, f.bold);
      txt(p, ln, M + (bullet ? 14 : 0), y, 10, f.reg);
      y -= 13;
    });
    y -= 2;
  }

  // Signed by.
  y -= 10;
  ensure(60);
  txt(p, `SIGNED BY (${d.signatures.length})`, M, y, 10.5, f.bold, red);
  y -= 8;
  txt(p, "Each person below signed to say they have had this talk and understood it.", M, y - 8, 8.5, f.reg, grey);
  y -= 22;
  const cols = [M, M + 160, M + 290, M + 380];
  const head = () => {
    box(p, M, y - 18, fullW, 18);
    for (const [i, h] of ["Name", "Company", "Signed", "Signature"].entries()) txt(p, h, cols[i] + 5, y - 13, 9, f.bold);
    y -= 18;
  };
  head();
  for (const sg of d.signatures) {
    const rowH = 36;
    if (y - rowH < 44) { ensure(rowH + 40); head(); }
    box(p, M, y - rowH, fullW, rowH);
    txt(p, fit(sg.name, f.bold, 9.5, 150), cols[0] + 5, y - 21, 9.5, f.bold);
    txt(p, fit(sg.company_name ?? "-", f.reg, 9, 120), cols[1] + 5, y - 21, 9, f.reg);
    txt(p, fit(ukDateTime(sg.signed_at), f.reg, 8.5, 86), cols[2] + 5, y - 21, 8.5, f.reg);
    const img = images.get(sg.id);
    if (img) {
      const e = await pdf.embedPng(img);
      const sc = Math.min((fullW - 390) / e.width, (rowH - 6) / e.height);
      p.drawImage(e, { x: cols[3] + 5, y: y - rowH + 3, width: e.width * sc, height: e.height * sc });
    }
    y -= rowH;
  }
  if (!d.signatures.length) { txt(p, "Nobody has signed yet.", M + 5, y - 14, 9.5, f.reg, grey); y -= 20; }

  const waiting = d.people.filter((x) => !x.signed);
  if (s.mode === "sent" && waiting.length) {
    y -= 16;
    ensure(40);
    txt(p, `NOT SIGNED YET (${waiting.length})`, M, y, 10.5, f.bold, red);
    y -= 16;
    for (const w of waiting) { ensure(14); txt(p, `${w.full_name} - ${w.company_name}`, M + 8, y, 9.5, f.reg); y -= 13; }
  }
  foot();
  return Buffer.from(await pdf.save());
}

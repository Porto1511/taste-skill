/** Common PPE, offered as quick picks when issuing. Anything else can be typed in. */
export const PPE_ITEMS = [
  "Gloves", "Cut-resistant gloves", "Hard hat", "Hi-vis vest", "Hi-vis jacket", "Hi-vis trousers", "Safety boots",
  "Safety glasses", "Goggles", "Ear defenders", "Ear plugs", "Dust masks (FFP3)", "Harness", "Lanyard",
  "Knee pads", "Waterproof jacket", "Waterproof trousers", "Welding gauntlets", "Welding mask",
] as const;

export type PpeLine = { item: string; size: string | null; quantity: number };

export const ppeLineText = (l: PpeLine) => `${l.quantity} x ${l.item}${l.size ? ` (${l.size})` : ""}`;

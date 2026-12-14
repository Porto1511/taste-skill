"use client";

import { createContext, useContext } from "react";

/**
 * On the demo account, forms let you press Next without filling in or
 * signing, so a walkthrough isn't held up.  Always off on the real app.
 */
const Ctx = createContext(false);
export function WalkthroughProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={on}>{children}</Ctx.Provider>;
}
export const useWalkthrough = () => useContext(Ctx);

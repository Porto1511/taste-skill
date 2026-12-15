import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { findNet } from "@/server/queries/nets";
import { cleanScanCode } from "@/lib/nets";
import { NetFinder } from "@/components/nets/net-finder";
import { Alert } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/button";

export default async function FindNetPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isMswEmployee) notFound();
  const code = cleanScanCode((await searchParams).code ?? "").slice(0, 60);
  const net = code ? await findNet(viewer, code) : null;
  if (net) redirect(`/nets/${net.id}`);
  return (
    <div className="grid gap-4">
      <h1 className="text-[26px] font-bold tracking-tight">Net not found</h1>
      <Alert tone="warn">{code ? <>No net with number <b>{code}</b> on the register. Check the number on the tag, or tell the office so they can add it.</> : "Type the number on the tag."}</Alert>
      {code && viewer.runsYard && (
        <ButtonLink href={`/office/nets/find?code=${encodeURIComponent(code)}`} variant="dark" className="w-full">New net? Add it to the register</ButtonLink>
      )}
      <NetFinder base="/nets" />
    </div>
  );
}

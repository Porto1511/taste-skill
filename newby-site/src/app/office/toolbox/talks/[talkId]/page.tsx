import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/viewer";
import { getTalk, listTalks } from "@/server/queries/toolbox";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EditLock } from "@/components/ui/edit-lock";
import { TalkBody } from "@/components/toolbox/talk-body";
import { TalkEditor } from "@/components/toolbox/talk-editor";

export const metadata: Metadata = { title: "Toolbox talk" };

export default async function TalkPage({ params }: { params: Promise<{ talkId: string }> }) {
  const viewer = await requireStaff();
  const { talkId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(talkId)) notFound();
  const [talk, all] = await Promise.all([getTalk(viewer, talkId), listTalks(viewer)]);
  if (!talk) notFound();
  return (
    <div className="grid max-w-3xl gap-4">
      <PageHeader back={{ href: "/office/toolbox", label: "Toolbox talks" }} title={talk.title} eyebrow={talk.category} />
      <Card className="p-5"><TalkBody body={talk.body} /></Card>
      <Card className="p-5">
        <EditLock label="Edit this talk"><TalkEditor talk={talk} categories={[...new Set(all.map((t) => t.category))]} /></EditLock>
      </Card>
    </div>
  );
}

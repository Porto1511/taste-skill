import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/viewer";
import { listTalks } from "@/server/queries/toolbox";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { TalkEditor } from "@/components/toolbox/talk-editor";

export const metadata: Metadata = { title: "Add a toolbox talk" };

export default async function NewTalkPage() {
  const viewer = await requireStaff();
  const cats = [...new Set((await listTalks(viewer)).map((t) => t.category))];
  return (
    <div className="grid max-w-3xl gap-4">
      <PageHeader back={{ href: "/office/toolbox", label: "Toolbox talks" }} title="Add a talk to the list" />
      <Card className="p-5"><TalkEditor categories={cats} /></Card>
    </div>
  );
}

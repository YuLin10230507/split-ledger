import { notFound } from "next/navigation";
import { SplitLedgerApp } from "@/components/SplitLedgerApp";
import { buildGroupPayload } from "@/lib/api-helpers";
import { listGroups } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function SharedGroupPage({
  params,
}: {
  params: Promise<{ shareCode: string }>;
}) {
  const { shareCode } = await params;
  const payload = buildGroupPayload(shareCode);
  if (!payload) {
    notFound();
  }
  const groups = listGroups();

  return <SplitLedgerApp initialGroups={groups} initialPayload={payload} />;
}

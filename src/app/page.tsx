import { SplitLedgerApp } from "@/components/SplitLedgerApp";
import { buildGroupPayload } from "@/lib/api-helpers";
import { listGroups } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const groups = listGroups();
  const initialPayload = groups.length > 0 ? buildGroupPayload(groups[0].id) : null;

  return <SplitLedgerApp initialGroups={groups} initialPayload={initialPayload} />;
}

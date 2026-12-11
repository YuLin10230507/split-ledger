import { AuthGate } from "@/components/AuthGate";
import { SplitLedgerApp } from "@/components/SplitLedgerApp";
import { buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { listGroupsForUser } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    return <AuthGate />;
  }

  const groups = listGroupsForUser(user);
  const initialPayload = groups.length > 0 ? buildGroupPayload(groups[0].id) : null;

  return (
    <SplitLedgerApp
      initialUser={user}
      initialGroups={groups}
      initialPayload={initialPayload}
    />
  );
}

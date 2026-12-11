import { notFound } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";
import { SplitLedgerApp } from "@/components/SplitLedgerApp";
import { buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import {
  getGroupDetailByIdOrCode,
  joinGroupByInvite,
  listGroupsForUser,
} from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function SharedGroupPage({
  params,
}: {
  params: Promise<{ shareCode: string }>;
}) {
  const { shareCode } = await params;
  const group = getGroupDetailByIdOrCode(shareCode);
  if (!group) {
    notFound();
  }

  const user = await getCurrentUser();
  if (!user) {
    return (
      <AuthGate
        inviteGroup={{
          id: group.id,
          name: group.name,
          shareCode: group.shareCode,
        }}
      />
    );
  }

  const alreadyMember = group.members.some(
    (m) =>
      m.userId === user.id ||
      (!m.userId && m.name.trim().toLowerCase() === user.displayName.trim().toLowerCase())
  );
  const hasLegacyUnclaimedMe = group.members.some(
    (m) => !m.userId && m.name.trim() === "我"
  );

  // Automatically join or link the logged-in user when opening a shared group link
  if (!alreadyMember && !hasLegacyUnclaimedMe) {
    joinGroupByInvite(group.id, {
      name: user.displayName,
      handle: user.handle,
      userId: user.id,
      avatarUrl: user.avatarUrl,
      avatarColor: user.avatarColor,
    });
  } else if (alreadyMember) {
    const unlinkedSameName = group.members.find(
      (m) => !m.userId && m.name.trim().toLowerCase() === user.displayName.trim().toLowerCase()
    );
    if (unlinkedSameName) {
      joinGroupByInvite(group.id, {
        name: user.displayName,
        handle: user.handle,
        userId: user.id,
        avatarUrl: user.avatarUrl,
        avatarColor: user.avatarColor,
      });
    }
  }

  const payload = buildGroupPayload(group.id);
  const groups = listGroupsForUser(user);

  return (
    <SplitLedgerApp
      initialUser={user}
      initialGroups={groups}
      initialPayload={payload}
    />
  );
}

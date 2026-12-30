"use server";

import { redirect } from "next/navigation";
import { clearSession, getOpenedInvite, getSessionUserId } from "@/lib/hevy/session";
import { isValidTimeZone } from "@/lib/nemesis/calendar";
import { getCurrentMember } from "@/lib/nemesis/arena";
import { WEIGHT_CLASSES } from "@/lib/nemesis/matching";
import { parseRingName } from "@/lib/nemesis/ring-names";
import { getStore, type Member } from "@/lib/nemesis/store";

async function requireMember(): Promise<Member> {
  const member = await getCurrentMember();
  if (!member) {
    redirect("/connect");
  }
  return member;
}

export async function enterRing(form: FormData): Promise<void> {
  const member = await requireMember();
  const ringName = parseRingName(form.get("first"), form.get("last"));
  if (!ringName) {
    redirect("/join?error=name");
  }
  const timeZone = String(form.get("timeZone") ?? "");
  const opponent = form.get("opponent");
  const matching = opponent === "match";
  const sharing = matching || opponent === "invite";
  const store = getStore();
  store.saveEntry(member.userId, {
    ringName,
    timeZone: isValidTimeZone(timeZone) ? timeZone : member.timeZone,
    weightClass:
      WEIGHT_CLASSES.find((entry) => entry.id === form.get("weightClass"))?.id ?? null,
    sharing,
    matching,
  });
  if (matching) {
    store.revokeInvite(member.userId);
  }
  const invite = await getOpenedInvite();
  redirect(
    invite
      ? `/invite/${invite}`
      : opponent === "invite"
        ? "/join?done=saved#invite"
        : "/arena",
  );
}

export async function stopSharing(): Promise<void> {
  const member = await requireMember();
  getStore().stopSharing(member.userId);
  redirect("/join?done=stopped");
}

export async function findNewRival(): Promise<void> {
  const member = await requireMember();
  getStore().endRivalry(member.userId);
  redirect("/arena");
}

export async function createInvite(): Promise<void> {
  const member = await requireMember();
  const store = getStore();
  if (!member.sharesRatings || store.getRivalry(member.userId)) {
    redirect("/join");
  }
  store.createInvite(member.userId);
  redirect("/join?done=link#invite");
}

export async function revokeInvite(): Promise<void> {
  const member = await requireMember();
  getStore().revokeInvite(member.userId);
  redirect("/join?done=revoked");
}

export async function deleteEverything(): Promise<void> {
  const userId = await getSessionUserId();
  if (userId) {
    getStore().deleteMember(userId);
  }
  await clearSession();
  redirect("/connect?done=deleted");
}

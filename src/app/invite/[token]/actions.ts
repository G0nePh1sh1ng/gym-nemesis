"use server";

import { redirect } from "next/navigation";
import { clearOpenedInvite, isInviteToken } from "@/lib/hevy/session";
import { getCurrentMember } from "@/lib/nemesis/arena";
import { localDay, weekOf } from "@/lib/nemesis/calendar";
import { getStore } from "@/lib/nemesis/store";

export async function acceptInvite(form: FormData): Promise<void> {
  const token = form.get("token");
  if (!isInviteToken(token)) {
    redirect("/");
  }
  const member = await getCurrentMember();
  if (!member?.ringName) {
    redirect(`/invite/${token}`);
  }
  const week = weekOf(localDay(new Date(), member.timeZone));
  if (!getStore().acceptInvite(member.userId, token, week)) {
    redirect(`/invite/${token}`);
  }
  await clearOpenedInvite();
  redirect("/arena?vs=rival#season");
}

export async function declineInvite(): Promise<void> {
  await clearOpenedInvite();
  redirect("/");
}

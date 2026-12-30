"use server";

import { redirect } from "next/navigation";
import { getCurrentMember, getSeasonPartner } from "@/lib/nemesis/arena";
import { localDay } from "@/lib/nemesis/calendar";
import { currentRules, isSeasonOpen, parseRules } from "@/lib/nemesis/season";
import { getStore } from "@/lib/nemesis/store";

function back(message: string): never {
  redirect(`/arena?vs=rival&season=${message}#season`);
}

/** Both lifters must have agreed to the list on /join that names seasons. */
async function requirePartner() {
  const member = await getCurrentMember();
  if (!member) {
    redirect("/connect");
  }
  const store = getStore();
  const partner = getSeasonPartner(store, member);
  if (!partner) {
    back("unavailable");
  }
  return {
    store,
    userId: member.userId,
    canType: partner.canType,
    today: localDay(new Date(), member.timeZone),
  };
}

export async function offerRules(form: FormData): Promise<void> {
  const { store, userId, canType, today } = await requirePartner();
  const open = store.getSeasons(userId).findLast((entry) => isSeasonOpen(entry, today));
  const agreed = open ? currentRules(open) : null;
  const rules = parseRules(form, {
    today,
    canType,
    // The start is fixed once the season has begun.
    ...(agreed && agreed.startDay <= today ? { lockedStart: agreed.startDay } : {}),
  });
  if ("error" in rules) {
    back(rules.error);
  }
  back(store.offerRules(userId, rules, today) ? "offered" : "busy");
}

export async function acceptRules(form: FormData): Promise<void> {
  const { store, userId, today } = await requirePartner();
  back(store.acceptRules(userId, String(form.get("key")), today));
}

export async function dropRules(form: FormData): Promise<void> {
  const { store, userId } = await requirePartner();
  store.dropRules(userId, String(form.get("key")));
  back("dropped");
}

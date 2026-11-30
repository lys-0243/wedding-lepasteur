"use server";

import { redirect } from "next/navigation";
import slugify from "slugify";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  InvitationStorageError,
  saveInvitationFile,
} from "@/lib/invitations-storage";

function asOptionalText(value: FormDataEntryValue | null) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asOptionalDate(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function createUniqueSlug(baseTitle: string) {
  const baseSlug =
    slugify(baseTitle, { lower: true, strict: true, trim: true }) ||
    `event-${Date.now()}`;

  let nextSlug = baseSlug;
  let suffix = 1;

  while (true) {
    const existing = await prisma.event.findUnique({
      where: { slug: nextSlug },
      select: { id: true },
    });

    if (!existing) {
      return nextSlug;
    }

    suffix += 1;
    nextSlug = `${baseSlug}-${suffix}`;
  }
}

export async function createEventAction(formData: FormData) {
  const user = await requireUser();

  const titleValue = formData.get("title");
  const title = typeof titleValue === "string" ? titleValue.trim() : "";

  if (!title) {
    throw new Error("Le nom de l'evenement est requis.");
  }

  const invitationEntry = formData.get("invitationFile");
  if (!(invitationEntry instanceof File) || invitationEntry.size === 0) {
    throw new Error("Le PDF d'invitation est requis.");
  }

  const slug = await createUniqueSlug(title);

  const rawSelectedDrinkIds = formData.get("selectedDrinkIds");
  let selectedDrinkIds: string[] = [];
  if (typeof rawSelectedDrinkIds === "string" && rawSelectedDrinkIds.trim()) {
    try {
      const parsed = JSON.parse(rawSelectedDrinkIds) as unknown;
      if (Array.isArray(parsed)) {
        selectedDrinkIds = parsed
          .filter(
            (id): id is string =>
              typeof id === "string" && id.trim().length > 0,
          )
          .map((id) => id.trim());
      }
    } catch {
      selectedDrinkIds = [];
    }
  }

  const distinctSelectedDrinkIds = [...new Set(selectedDrinkIds)];

  const event = await prisma.event.create({
    data: {
      userId: user.id,
      title,
      slug,
      eventDate: asOptionalDate(formData.get("eventDate")),
      startTime: asOptionalText(formData.get("startTime")),
      venue: asOptionalText(formData.get("venue")),
      description: asOptionalText(formData.get("description")),
      profileImageUrl: asOptionalText(formData.get("profileImageUrl")),
      coverImageUrl: asOptionalText(formData.get("coverImageUrl")),
      eventDrinks:
        distinctSelectedDrinkIds.length > 0
          ? {
              createMany: {
                data: distinctSelectedDrinkIds.map((drinkId) => ({ drinkId })),
                skipDuplicates: true,
              },
            }
          : undefined,
      members: {
        create: {
          userId: user.id,
          role: "OWNER",
        },
      },
    },
    select: {
      id: true,
    },
  });

  try {
    const invitationFileUrl = await saveInvitationFile(
      event.id,
      invitationEntry,
    );
    await prisma.event.update({
      where: { id: event.id },
      data: { invitationFileUrl },
    });
  } catch (err) {
    await prisma.event.delete({ where: { id: event.id } }).catch(() => {});
    if (err instanceof InvitationStorageError) {
      throw new Error(err.message);
    }
    throw new Error("Erreur lors de l'enregistrement du PDF d'invitation.");
  }

  redirect(`/events/${event.id}`);
}

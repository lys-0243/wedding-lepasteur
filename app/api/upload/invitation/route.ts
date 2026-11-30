import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  InvitationStorageError,
  saveInvitationFile,
} from "@/lib/invitations-storage";

export async function POST(req: Request) {
  try {
    const user = await requireUser();

    const formData = await req.formData();
    const file = formData.get("file");
    const eventIdValue = formData.get("eventId");
    const eventId =
      typeof eventIdValue === "string" ? eventIdValue.trim() : null;

    if (!(file instanceof File) || file.size === 0 || !eventId) {
      return NextResponse.json(
        { error: "Fichier ou identifiant d'événement manquant." },
        { status: 400 },
      );
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, userId: true },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Événement introuvable." },
        { status: 404 },
      );
    }

    if (event.userId !== user.id) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
    }

    const url = await saveInvitationFile(eventId, file);

    await prisma.event.update({
      where: { id: eventId },
      data: { invitationFileUrl: url },
    });

    return NextResponse.json({ url });
  } catch (err) {
    if (err instanceof InvitationStorageError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    console.error("Upload invitation error:", err);
    return NextResponse.json(
      { error: "Erreur lors de l'upload du fichier." },
      { status: 500 },
    );
  }
}

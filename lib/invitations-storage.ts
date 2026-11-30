import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";

export const INVITATION_MAX_SIZE = 5 * 1024 * 1024;
export const INVITATION_FILENAME = "invitation.pdf";

export class InvitationStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvitationStorageError";
  }
}

export function invitationPublicUrl(eventId: string) {
  return `/invitations/${eventId}/${INVITATION_FILENAME}`;
}

export function resolveInvitationAbsolutePath(eventId: string) {
  return path.join(
    process.cwd(),
    "public",
    "invitations",
    eventId,
    INVITATION_FILENAME,
  );
}

/** Resolve a stored invitation URL (local `/invitations/...` or absolute) to a filesystem path when local. */
export function resolveInvitationPath(url: string): string | null {
  if (!url.startsWith("/invitations/")) {
    return null;
  }

  const relative = url.replace(/^\/+/, "");
  return path.join(process.cwd(), "public", relative);
}

export function assertValidInvitationPdf(file: File) {
  const name = file.name.toLowerCase();
  const isPdfMime =
    file.type === "application/pdf" || file.type === "application/x-pdf";
  const isPdfExt = name.endsWith(".pdf");

  if (!isPdfMime && !isPdfExt) {
    throw new InvitationStorageError(
      "Seuls les fichiers PDF sont acceptés pour l'invitation.",
    );
  }

  if (file.size > INVITATION_MAX_SIZE) {
    throw new InvitationStorageError(
      "Le fichier ne doit pas dépasser 5 Mo.",
    );
  }
}

export async function saveInvitationFile(eventId: string, file: File) {
  assertValidInvitationPdf(file);

  const dir = path.join(process.cwd(), "public", "invitations", eventId);
  await mkdir(dir, { recursive: true });

  const absolutePath = resolveInvitationAbsolutePath(eventId);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(absolutePath, buffer);

  return invitationPublicUrl(eventId);
}

export async function deleteInvitationFile(eventId: string) {
  const absolutePath = resolveInvitationAbsolutePath(eventId);
  try {
    await unlink(absolutePath);
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? (err as { code?: string }).code
        : undefined;
    if (code !== "ENOENT") {
      throw err;
    }
  }
}

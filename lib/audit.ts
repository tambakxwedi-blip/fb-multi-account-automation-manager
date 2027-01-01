import { prisma } from "./db";

/** Catat aktivitas. JANGAN pernah memasukkan token/password/cookie ke metadata. */
export async function audit(params: {
  userId: string;
  facebookAccountId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        facebookAccountId: params.facebookAccountId ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        metadata: params.metadata ? (params.metadata as object) : undefined,
      },
    });
  } catch {
    // Audit tidak boleh menggagalkan operasi utama.
  }
}

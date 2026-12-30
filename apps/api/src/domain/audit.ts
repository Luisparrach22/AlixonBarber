import type { Prisma } from '../generated/prisma/client';
import type { Db, DbTransaction } from '../infra/db';

interface AdminAction {
  // Falta si alguien intenta entrar con un correo que no existe
  adminId?: string;
  action: string;
  entityType?: string;
  entityId?: string;
  // Sin datos de clientes ni contraseñas
  metadata?: Prisma.InputJsonObject;
}

export async function auditAdmin(
  db: Db | DbTransaction,
  { adminId, ...action }: AdminAction,
): Promise<void> {
  await db.auditLog.create({ data: { actorType: 'ADMIN', actorId: adminId, ...action } });
}

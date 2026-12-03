import { PrismaClient } from '@prisma/client';

const shared = globalThis as typeof globalThis & { yunyuePrisma?: PrismaClient };
export const prisma = shared.yunyuePrisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') shared.yunyuePrisma = prisma;

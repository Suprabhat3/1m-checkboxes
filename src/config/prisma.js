import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { config } from './env.js';

const adapter = new PrismaPg({ connectionString: config.databaseUrl });

export const prisma = new PrismaClient({ adapter });

export async function upsertGoogleUser(profile) {
  return prisma.user.upsert({
    where: { googleSub: profile.sub },
    update: {
      email: profile.email,
      name: profile.name || null,
      picture: profile.picture || null,
    },
    create: {
      googleSub: profile.sub,
      email: profile.email,
      name: profile.name || null,
      picture: profile.picture || null,
    },
  });
}

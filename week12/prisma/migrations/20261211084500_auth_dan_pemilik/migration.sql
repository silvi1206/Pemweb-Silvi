-- AlterTable User (mendukung Better Auth 1.x + mempertahankan kompatibilitas passwordHash legacy)
ALTER TABLE "User"
  ALTER COLUMN "passwordHash" DROP NOT NULL,
  ALTER COLUMN "role" SET DEFAULT 'PENGGUNA',
  ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "image" TEXT;

-- AlterTable Session (mendukung Better Auth 1.x + mempertahankan tokenHash legacy)
ALTER TABLE "Session"
  ALTER COLUMN "tokenHash" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "ipAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "token" TEXT,
  ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "userAgent" TEXT;

UPDATE "Session"
SET "token" = COALESCE("token", "tokenHash", "id"::text)
WHERE "token" IS NULL;

ALTER TABLE "Session"
  ALTER COLUMN "token" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Session_token_key" ON "Session"("token");

-- AlterTable Analysis (menambahkan pemilikId relasional untuk Modul 10)
ALTER TABLE "Analysis"
  ADD COLUMN IF NOT EXISTS "pemilikId" UUID;

CREATE INDEX IF NOT EXISTS "Analysis_pemilikId_idx" ON "Analysis"("pemilikId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Analysis_pemilikId_fkey'
  ) THEN
    ALTER TABLE "Analysis"
      ADD CONSTRAINT "Analysis_pemilikId_fkey"
      FOREIGN KEY ("pemilikId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateTable account (Better Auth)
CREATE TABLE IF NOT EXISTS "account" (
    "id" UUID NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account"("userId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'account_userId_fkey'
  ) THEN
    ALTER TABLE "account"
      ADD CONSTRAINT "account_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateTable verification (Better Auth)
CREATE TABLE IF NOT EXISTS "verification" (
    "id" UUID NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification"("identifier");

/*
  Warnings:

  - You are about to drop the column `level` on the `Staff` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "public"."Staff" DROP COLUMN "level",
ADD COLUMN     "levelId" UUID;

-- CreateTable
CREATE TABLE "public"."levels" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "levels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "levels_hospitalId_name_key" ON "public"."levels"("hospitalId", "name");

-- CreateIndex
CREATE INDEX "Staff_levelId_idx" ON "public"."Staff"("levelId");

-- AddForeignKey
ALTER TABLE "public"."Staff" ADD CONSTRAINT "Staff_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "public"."levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."levels" ADD CONSTRAINT "levels_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

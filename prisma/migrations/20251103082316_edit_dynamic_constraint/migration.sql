/*
  Warnings:

  - Added the required column `constraintKey` to the `dynamic_constraints` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "departments" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

-- AlterTable
ALTER TABLE "dynamic_constraints" ADD COLUMN     "constraintKey" TEXT NOT NULL,
ALTER COLUMN "type" DROP NOT NULL,
ALTER COLUMN "jsonPayload" DROP NOT NULL;

-- AlterTable
ALTER TABLE "hospitals" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

-- AlterTable
ALTER TABLE "levels" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

-- AlterTable
ALTER TABLE "staff" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

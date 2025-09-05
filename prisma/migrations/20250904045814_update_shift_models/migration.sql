/*
  Warnings:

  - You are about to drop the `Hospital` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Staff` table. If the table is not empty, all the data it contains will be lost.
  - Changed the type of `role` on the `invites` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `role` on the `profiles` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
CREATE TYPE "public"."AppRole" AS ENUM ('admin', 'scheduler', 'staff');

-- CreateEnum
CREATE TYPE "public"."JobRole" AS ENUM ('STAFF', 'SCHEDULER');

-- CreateEnum
CREATE TYPE "public"."ScheduleStatus" AS ENUM ('queued', 'solving', 'solved', 'infeasible', 'error');

-- DropForeignKey
ALTER TABLE "public"."Staff" DROP CONSTRAINT "Staff_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Staff" DROP CONSTRAINT "Staff_hospitalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Staff" DROP CONSTRAINT "Staff_levelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."departments" DROP CONSTRAINT "departments_hospitalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."invites" DROP CONSTRAINT "invites_hospitalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."invites" DROP CONSTRAINT "invites_staffId_fkey";

-- DropForeignKey
ALTER TABLE "public"."levels" DROP CONSTRAINT "levels_hospitalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."profiles" DROP CONSTRAINT "profiles_hospitalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."profiles" DROP CONSTRAINT "profiles_staffId_fkey";

-- AlterTable
ALTER TABLE "public"."invites" DROP COLUMN "role",
ADD COLUMN     "role" "public"."JobRole" NOT NULL;

-- AlterTable
ALTER TABLE "public"."profiles" DROP COLUMN "role",
ADD COLUMN     "role" "public"."AppRole" NOT NULL;

-- DropTable
DROP TABLE "public"."Hospital";

-- DropTable
DROP TABLE "public"."Staff";

-- DropEnum
DROP TYPE "public"."Role";

-- DropEnum
DROP TYPE "public"."StaffRole";

-- CreateTable
CREATE TABLE "public"."hospitals" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."staff" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "departmentId" UUID,
    "role" "public"."JobRole" NOT NULL,
    "staffId" TEXT,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "experience" DOUBLE PRECISION,
    "levelId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."shift_templates" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "isNight" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."shift_demands" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "templateId" TEXT NOT NULL,
    "required" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_demands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."unavailabilities" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "templateId" TEXT,
    "type" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "unavailabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."schedule_runs" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "status" "public"."ScheduleStatus" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "params" JSONB NOT NULL,
    "objective" DOUBLE PRECISION,
    "summary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solvedAt" TIMESTAMP(3),

    CONSTRAINT "schedule_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."assignments" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "runId" TEXT NOT NULL,
    "staffId" UUID NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "templateId" TEXT NOT NULL,
    "departmentId" UUID NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_departmentId_idx" ON "public"."staff"("departmentId");

-- CreateIndex
CREATE INDEX "staff_email_idx" ON "public"."staff"("email");

-- CreateIndex
CREATE INDEX "staff_levelId_idx" ON "public"."staff"("levelId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_hospitalId_email_key" ON "public"."staff"("hospitalId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "staff_hospitalId_staffId_key" ON "public"."staff"("hospitalId", "staffId");

-- CreateIndex
CREATE INDEX "shift_templates_hospitalId_departmentId_idx" ON "public"."shift_templates"("hospitalId", "departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "shift_templates_hospitalId_departmentId_code_key" ON "public"."shift_templates"("hospitalId", "departmentId", "code");

-- CreateIndex
CREATE INDEX "shift_demands_hospitalId_departmentId_date_idx" ON "public"."shift_demands"("hospitalId", "departmentId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "shift_demands_hospitalId_departmentId_date_templateId_key" ON "public"."shift_demands"("hospitalId", "departmentId", "date", "templateId");

-- CreateIndex
CREATE INDEX "unavailabilities_hospitalId_staffId_date_idx" ON "public"."unavailabilities"("hospitalId", "staffId", "date");

-- CreateIndex
CREATE INDEX "unavailabilities_templateId_date_idx" ON "public"."unavailabilities"("templateId", "date");

-- CreateIndex
CREATE INDEX "schedule_runs_hospitalId_createdAt_idx" ON "public"."schedule_runs"("hospitalId", "createdAt");

-- CreateIndex
CREATE INDEX "schedule_runs_status_idx" ON "public"."schedule_runs"("status");

-- CreateIndex
CREATE INDEX "schedule_runs_departmentId_idx" ON "public"."schedule_runs"("departmentId");

-- CreateIndex
CREATE INDEX "assignments_hospitalId_idx" ON "public"."assignments"("hospitalId");

-- CreateIndex
CREATE INDEX "assignments_runId_idx" ON "public"."assignments"("runId");

-- CreateIndex
CREATE INDEX "assignments_staffId_date_idx" ON "public"."assignments"("staffId", "date");

-- CreateIndex
CREATE INDEX "assignments_departmentId_date_templateId_idx" ON "public"."assignments"("departmentId", "date", "templateId");

-- AddForeignKey
ALTER TABLE "public"."profiles" ADD CONSTRAINT "profiles_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."profiles" ADD CONSTRAINT "profiles_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "public"."staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."invites" ADD CONSTRAINT "invites_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."invites" ADD CONSTRAINT "invites_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "public"."staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."staff" ADD CONSTRAINT "staff_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."staff" ADD CONSTRAINT "staff_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "public"."departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."staff" ADD CONSTRAINT "staff_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "public"."levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."departments" ADD CONSTRAINT "departments_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."levels" ADD CONSTRAINT "levels_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."shift_templates" ADD CONSTRAINT "shift_templates_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."shift_templates" ADD CONSTRAINT "shift_templates_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "public"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."shift_demands" ADD CONSTRAINT "shift_demands_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."shift_demands" ADD CONSTRAINT "shift_demands_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "public"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."shift_demands" ADD CONSTRAINT "shift_demands_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "public"."shift_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."unavailabilities" ADD CONSTRAINT "unavailabilities_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."unavailabilities" ADD CONSTRAINT "unavailabilities_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "public"."staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."unavailabilities" ADD CONSTRAINT "unavailabilities_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "public"."shift_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_runs" ADD CONSTRAINT "schedule_runs_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_runs" ADD CONSTRAINT "schedule_runs_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "public"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_runId_fkey" FOREIGN KEY ("runId") REFERENCES "public"."schedule_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "public"."staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "public"."shift_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "public"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

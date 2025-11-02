/*
  Warnings:

  - You are about to drop the column `runId` on the `assignments` table. All the data in the column will be lost.
  - You are about to drop the `schedule_runs` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "StatusSchedule" AS ENUM ('DRAFT', 'QUEUED', 'SOLVING', 'SOLVED', 'INFEASIBLE', 'POSTED', 'ERROR');

-- CreateEnum
CREATE TYPE "ConstraintStatus" AS ENUM ('INTERPRETING', 'PENDING', 'VERIFIED', 'APPLIED', 'ERROR');

-- CreateEnum
CREATE TYPE "ConstraintPriority" AS ENUM ('HARD', 'SOFT');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED');

-- DropForeignKey
ALTER TABLE "public"."assignments" DROP CONSTRAINT "assignments_runId_fkey";

-- DropForeignKey
ALTER TABLE "public"."schedule_runs" DROP CONSTRAINT "schedule_runs_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."schedule_runs" DROP CONSTRAINT "schedule_runs_hospitalId_fkey";

-- DropIndex
DROP INDEX "public"."assignments_runId_idx";

-- AlterTable
ALTER TABLE "assignments" DROP COLUMN "runId",
ADD COLUMN     "note" TEXT,
ADD COLUMN     "scheduleVersionId" TEXT;

-- DropTable
DROP TABLE "public"."schedule_runs";

-- DropEnum
DROP TYPE "public"."ScheduleStatus";

-- CreateTable
CREATE TABLE "schedules" (
    "id" TEXT NOT NULL,
    "hospitalId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "name" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "StatusSchedule" NOT NULL DEFAULT 'DRAFT',
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_versions" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "name" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshotPath" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "objectiveValue" DOUBLE PRECISION,
    "solverLogs" TEXT,

    CONSTRAINT "schedule_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamic_constraints" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "jsonPayload" JSONB NOT NULL,
    "priority" "ConstraintPriority" NOT NULL DEFAULT 'SOFT',
    "status" "ConstraintStatus" NOT NULL DEFAULT 'INTERPRETING',
    "parsedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dynamic_constraints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "constraint_verifications" (
    "id" TEXT NOT NULL,
    "dynamicConstraintId" TEXT NOT NULL,
    "scheduleVersionId" TEXT,
    "feasible" BOOLEAN NOT NULL,
    "reason" TEXT,
    "details" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "constraint_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_snapshots" (
    "id" TEXT NOT NULL,
    "scheduleVersionId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT,
    "type" TEXT NOT NULL,
    "payload" JSONB,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "resultPath" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_config" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "schedules_hospitalId_departmentId_idx" ON "schedules"("hospitalId", "departmentId");

-- CreateIndex
CREATE INDEX "schedule_versions_scheduleId_createdAt_idx" ON "schedule_versions"("scheduleId", "createdAt");

-- CreateIndex
CREATE INDEX "dynamic_constraints_scheduleId_status_idx" ON "dynamic_constraints"("scheduleId", "status");

-- CreateIndex
CREATE INDEX "constraint_verifications_dynamicConstraintId_idx" ON "constraint_verifications"("dynamicConstraintId");

-- CreateIndex
CREATE INDEX "jobs_scheduleId_status_idx" ON "jobs"("scheduleId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "system_config_key_key" ON "system_config"("key");

-- CreateIndex
CREATE INDEX "assignments_scheduleVersionId_idx" ON "assignments"("scheduleVersionId");

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_versions" ADD CONSTRAINT "schedule_versions_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamic_constraints" ADD CONSTRAINT "dynamic_constraints_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "constraint_verifications" ADD CONSTRAINT "constraint_verifications_dynamicConstraintId_fkey" FOREIGN KEY ("dynamicConstraintId") REFERENCES "dynamic_constraints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "constraint_verifications" ADD CONSTRAINT "constraint_verifications_scheduleVersionId_fkey" FOREIGN KEY ("scheduleVersionId") REFERENCES "schedule_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_snapshots" ADD CONSTRAINT "audit_snapshots_scheduleVersionId_fkey" FOREIGN KEY ("scheduleVersionId") REFERENCES "schedule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_scheduleVersionId_fkey" FOREIGN KEY ("scheduleVersionId") REFERENCES "schedule_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

// app/api/schedules/[id]/export/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import ExcelJS from "exceljs";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

type ExportRow = {
  date: string;
  staffName: string;
  templateCode: string;
};

type RouteParams = {
  id: string;
};

function toCsv(rows: ExportRow[]): string {
  const headers: (keyof ExportRow)[] = ["date", "staffName", "templateCode"];

  if (rows.length === 0) {
    return `${headers.join(",")}\n`;
  }

  const csvRows: string[] = [headers.join(",")];

  for (const row of rows) {
    const values = headers.map((header) => {
      const val = row[header] ?? "";
      const strVal = String(val);
      if (
        strVal.includes(",") ||
        strVal.includes('"') ||
        strVal.includes("\n")
      ) {
        return `"${strVal.replace(/"/g, '""')}"`;
      }
      return strVal;
    });
    csvRows.push(values.join(","));
  }

  return csvRows.join("\n");
}

// context type must match Next's RouteContext: params is a Promise
interface ExportRouteContext {
  params: Promise<RouteParams>;
}

export async function GET(
  request: NextRequest,
  context: ExportRouteContext
): Promise<NextResponse> {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;

    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "csv").toLowerCase();

    if (format !== "csv" && format !== "xlsx") {
      return NextResponse.json(
        { error: 'Invalid format. Must be "csv" or "xlsx".' },
        { status: 400 }
      );
    }

    const schedule = await prisma.schedule.findUnique({
      where: { id },
      include: {
        versions: {
          include: {
            assignments: {
              include: {
                staff: true,
                template: true,
                department: true,
                hospital: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!schedule || schedule.versions.length === 0) {
      return NextResponse.json(
        { error: "Schedule not found or has no versions." },
        { status: 404 }
      );
    }

    const version =
      schedule.versions.find((v) => v.isPublished) ?? schedule.versions[0];

    const exportRows: ExportRow[] = version.assignments.map((assignment) => ({
      date: assignment.date.toISOString().split("T")[0],
      staffName: assignment.staff?.name ?? "",
      templateCode: assignment.template?.code ?? "",
    }));

    if (format === "csv") {
      const csvContent = toCsv(exportRows);
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="schedule_export.csv"',
        },
      });
    }

    // XLSX export (only date, staffName, templateCode)
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Schedule");

    worksheet.columns = [
      { header: "date", key: "date" },
      { header: "staffName", key: "staffName" },
      { header: "templateCode", key: "templateCode" },
    ];

    worksheet.addRows(exportRows);

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="schedule_export.xlsx"',
      },
    });
  } catch (error) {
    console.error("Error exporting schedule:", error);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

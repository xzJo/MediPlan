// "use client";

// import { useEffect, useState, useTransition } from "react";
// import { useTranslations } from "next-intl";
// import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
// import { Button } from "@/components/ui/button";
// import {
//   Select,
//   SelectContent,
//   SelectItem,
//   SelectTrigger,
//   SelectValue,
// } from "@/components/ui/select";
// import { toast } from "sonner";
// import { Loader } from "@/components/Loader";

// type ScheduleRun = {
//   id: string;
//   status: string;
//   createdAt: string;
//   objective: number | null;
//   unmet: number | null;
//   department: { name: string };
// };

// type Assignment = {
//   id: string;
//   staffId: string;
//   staffName: string;
//   staffEmail: string;
//   date: string;
//   templateId: string;
//   templateCode: string;
//   departmentId: string;
//   locked: boolean;
// };

// function ScheduleTableSkeleton() {
//   return (
//     <table className="w-full text-sm border-collapse">
//       <thead>
//         <tr className="border-b">
//           <th className="text-left py-2 px-3">
//             <div className="h-4 bg-gray-200 rounded animate-pulse w-20"></div>
//           </th>
//           {Array.from({ length: 7 }).map((_, i) => (
//             <th key={i} className="text-center py-2 px-3">
//               <div className="h-4 bg-gray-200 rounded animate-pulse w-12 mx-auto"></div>
//             </th>
//           ))}
//         </tr>
//       </thead>
//       <tbody>
//         {Array.from({ length: 5 }).map((_, i) => (
//           <tr key={i} className="border-b">
//             <td className="py-2 px-3">
//               <div className="h-4 bg-gray-200 rounded animate-pulse w-24"></div>
//             </td>
//             {Array.from({ length: 7 }).map((_, j) => (
//               <td key={j} className="text-center py-2 px-3">
//                 <div className="h-6 bg-gray-200 rounded animate-pulse w-8 mx-auto"></div>
//               </td>
//             ))}
//           </tr>
//         ))}
//       </tbody>
//     </table>
//   );
// }

// function ScheduleTable({ assignments }: { assignments: Assignment[] }) {
//   // Get unique staff and dates
//   const staffMap = new Map<string, Assignment[]>();
//   const dateSet = new Set<string>();

//   assignments.forEach((assignment) => {
//     if (!staffMap.has(assignment.staffId)) {
//       staffMap.set(assignment.staffId, []);
//     }
//     staffMap.get(assignment.staffId)!.push(assignment);
//     dateSet.add(assignment.date);
//   });

//   const staffList = Array.from(staffMap.keys());
//   const dateList = Array.from(dateSet).sort();

//   const getAssignmentForStaffAndDate = (staffId: string, date: string) => {
//     return assignments.find((a) => a.staffId === staffId && a.date === date);
//   };

//   return (
//     <table className="w-full text-sm border-collapse">
//       <thead>
//         <tr className="border-b">
//           <th className="text-left py-2 px-3 font-medium">Staff</th>
//           {dateList.map((date) => (
//             <th
//               key={date}
//               className="text-center py-2 px-3 font-medium min-w-[80px]"
//             >
//               {new Date(date).toLocaleDateString("en-US", {
//                 weekday: "short",
//                 month: "short",
//                 day: "numeric",
//               })}
//             </th>
//           ))}
//         </tr>
//       </thead>
//       <tbody>
//         {staffList.map((staffId) => {
//           const staffAssignments = staffMap.get(staffId)!;
//           const staffName = staffAssignments[0]?.staffName || "Unknown";

//           return (
//             <tr key={staffId} className="border-b hover:bg-gray-50">
//               <td className="py-2 px-3 font-medium">{staffName}</td>
//               {dateList.map((date) => {
//                 const assignment = getAssignmentForStaffAndDate(staffId, date);
//                 return (
//                   <td key={date} className="text-center py-2 px-3">
//                     {assignment ? (
//                       <div className="flex flex-col items-center gap-1">
//                         <span
//                           className={`inline-block px-2 py-1 text-xs font-medium rounded cursor-pointer transition-colors ${
//                             assignment.locked
//                               ? "bg-blue-100 text-blue-800 border-2 border-blue-300"
//                               : "bg-green-100 text-green-800 hover:bg-green-200"
//                           }`}
//                           onClick={() =>
//                             toast.info("Lock toggle not implemented yet")
//                           }
//                         >
//                           {assignment.templateCode}
//                         </span>
//                         {assignment.locked && (
//                           <span className="text-xs text-blue-600">🔒</span>
//                         )}
//                       </div>
//                     ) : (
//                       <span className="text-gray-400">-</span>
//                     )}
//                   </td>
//                 );
//               })}
//             </tr>
//           );
//         })}
//       </tbody>
//     </table>
//   );
// }

// export default function ScheduleClient({
//   departmentId,
// }: {
//   departmentId: string;
// }) {
//   const supabase = createClientComponentClient();

//   const t = useTranslations("Schedule");
//   const [runs, setRuns] = useState<ScheduleRun[]>([]);
//   const [selectedRun, setSelectedRun] = useState<ScheduleRun | null>(null);
//   const [assignments, setAssignments] = useState<Assignment[]>([]);
//   const [resultsLoading, setResultsLoading] = useState(false);
//   const [isPending, startTransition] = useTransition();

//   const [startDate, setStartDate] = useState<string>("");
//   const [endDate, setEndDate] = useState<string>("");
//   const [paramsPreset, setParamsPreset] = useState<string>("default");

//   useEffect(() => {
//     const today = new Date();
//     const six = new Date(today);
//     six.setDate(today.getDate() + 6);
//     setStartDate(today.toISOString().split("T")[0]);
//     setEndDate(six.toISOString().split("T")[0]);
//   }, []);

//   useEffect(() => {
//     let active = true;
//     (async () => {
//       try {
//         const res = await fetch(
//           `/api/schedule/runs?departmentId=${departmentId}&limit=5`
//         );
//         if (!res.ok) throw new Error("Failed to fetch runs");
//         const data = await res.json();
//         if (active) {
//           setRuns(data.runs);
//           const solved = data.runs.filter(
//             (r: ScheduleRun) => r.status === "solved"
//           );
//           setSelectedRun(solved[0] ?? null);
//           if (!solved[0]) setAssignments([]);
//         }
//       } catch (e) {
//         console.error(e);
//         toast.error("Failed to load runs");
//       }
//     })();
//     return () => {
//       active = false;
//     };
//   }, [departmentId]);

//   useEffect(() => {
//     if (!selectedRun) return;

//     // Realtime: subscribe to changes on this run row
//     const channel = supabase
//       .channel(`run-${selectedRun.id}`)
//       .on(
//         "postgres_changes",
//         {
//           event: "UPDATE",
//           schema: "public",
//           table: "schedule_runs",
//           filter: `id=eq.${selectedRun.id}`,
//         },
//         (payload) => {
//           const run = payload.new as ScheduleRun;

//           // Update the selected run immediately
//           setSelectedRun((prev) =>
//             prev && prev.id === run.id ? { ...prev, ...run } : prev
//           );

//           // Also update the runs list badge so the panel reflects the change
//           setRuns((prev) =>
//             prev.map((r) => (r.id === run.id ? { ...r, ...run } : r))
//           );

//           // If it reached a terminal state, fetch assignments once
//           if (["solved", "infeasible", "error"].includes(run.status)) {
//             (async () => {
//               try {
//                 const res = await fetch(`/api/schedule/runs/${run.id}`);
//                 if (res.ok) {
//                   const data = await res.json();
//                   setAssignments(data.assignments ?? []);
//                 }
//               } catch {
//                 /* ignore */
//               }
//             })();
//           }
//         }
//       )
//       .subscribe();

//     return () => {
//       supabase.removeChannel(channel);
//     };
//   }, [selectedRun, supabase]);

//   useEffect(() => {
//     if (!selectedRun) return;

//     // only poll while solving
//     if (selectedRun.status !== "solving") return;

//     let cancelled = false;
//     const interval = setInterval(async () => {
//       try {
//         const res = await fetch(`/api/schedule/runs/${selectedRun.id}`);
//         if (!res.ok) return;

//         const data = await res.json(); // expected: { run, assignments? }
//         if (cancelled) return;

//         // update the selected run immediately
//         setSelectedRun((prev) =>
//           prev && prev.id === data.run.id ? { ...prev, ...data.run } : prev
//         );

//         // also update the runs panel so the badge flips
//         setRuns((prev) =>
//           prev.map((r) => (r.id === data.run.id ? { ...r, ...data.run } : r))
//         );

//         // when it finishes, pull assignments once
//         if (["solved", "infeasible", "error"].includes(data.run.status)) {
//           setAssignments(data.assignments ?? []);
//           clearInterval(interval);
//         }
//       } catch {
//         /* ignore transient errors */
//       }
//     }, 1500);

//     return () => {
//       cancelled = true;
//       clearInterval(interval);
//     };
//   }, [selectedRun]);

//   useEffect(() => {
//     const hasSolving = runs.some((r) => r.status === "solving");
//     if (!hasSolving) return;

//     let cancelled = false;
//     const interval = setInterval(async () => {
//       try {
//         const res = await fetch(
//           `/api/schedule/runs?departmentId=${departmentId}&limit=5`
//         );
//         if (!res.ok) return;
//         const data = await res.json();
//         if (!cancelled) setRuns(data.runs);
//       } catch {
//         /* ignore */
//       }
//     }, 2000);

//     return () => {
//       cancelled = true;
//       clearInterval(interval);
//     };
//   }, [runs, departmentId]);

//   useEffect(() => {
//     if (!selectedRun) {
//       setAssignments([]);
//       return;
//     }
//     let active = true;
//     setResultsLoading(true);
//     (async () => {
//       try {
//         const res = await fetch(`/api/schedule/runs/${selectedRun.id}`);
//         if (!res.ok) throw new Error("Failed to fetch assignments");
//         const data = await res.json();
//         if (active) setAssignments(data.assignments);
//       } catch (e) {
//         console.error(e);
//         toast.error("Failed to load assignments");
//       } finally {
//         if (active) setResultsLoading(false);
//       }
//     })();
//     return () => {
//       active = false;
//     };
//   }, [selectedRun]);

//   const handleRunSchedule = () => {
//     if (!startDate || !endDate) {
//       toast.error("Please select dates");
//       return;
//     }
//     startTransition(async () => {
//       try {
//         const res = await fetch("/api/schedule/runs", {
//           method: "POST",
//           headers: { "Content-Type": "application/json" },
//           body: JSON.stringify({
//             startDate,
//             endDate,
//             params: { preset: paramsPreset },
//           }),
//         });
//         if (res.status === 400) {
//           const err = await res.json();
//           toast.error(err.error || "Bad request");
//           return;
//         }
//         if (!res.ok) throw new Error("Failed to run schedule");
//         const data = await res.json();
//         toast.success(`Schedule run started: ${data.runId}`);

//         const runsRes = await fetch(
//           `/api/schedule/runs?departmentId=${departmentId}&limit=5`
//         );
//         if (runsRes.ok) {
//           const runsData = await runsRes.json();
//           setRuns(runsData.runs);
//         }
//       } catch (e: unknown) {
//         console.error(e);
//         if (e instanceof Error) {
//           toast.error(e.message);
//         } else {
//           toast.error("Failed to run schedule");
//         }
//       }
//     });
//   };

//   const convertAssignmentsToCSV = (assignments: Assignment[]): string => {
//     const headers = ["Staff Name", "Date", "Shift Code", "Locked"];
//     const rows = assignments.map((a) => [
//       a.staffName,
//       a.date,
//       a.templateCode,
//       a.locked ? "Yes" : "No",
//     ]);
//     return [headers, ...rows]
//       .map((r) => r.map((f) => `"${f}"`).join(","))
//       .join("\n");
//   };

//   const handleExportCSV = () => {
//     if (!selectedRun || assignments.length === 0)
//       return toast.error("No assignments to export");
//     const blob = new Blob([convertAssignmentsToCSV(assignments)], {
//       type: "text/csv;charset=utf-8;",
//     });
//     const url = URL.createObjectURL(blob);
//     const a = Object.assign(document.createElement("a"), {
//       href: url,
//       download: `schedule_run_${selectedRun.id}.csv`,
//     });
//     document.body.appendChild(a);
//     a.click();
//     document.body.removeChild(a);
//     URL.revokeObjectURL(url);
//     toast.success("CSV exported successfully");
//   };

//   return (
//     <div className="w-full max-w-7xl mx-auto p-4 space-y-6">
//       {/* Header */}
//       <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
//         <h1 className="text-2xl font-semibold">
//           {t("title") || "Schedule Management"}
//         </h1>
//       </div>

//       {/* Controls */}
//       <Card>
//         <CardHeader>
//           <CardTitle>{t("controls") || "Schedule Controls"}</CardTitle>
//         </CardHeader>
//         <CardContent className="space-y-4">
//           <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
//             {/* Date Range */}
//             <div>
//               <label className="text-sm font-medium mb-2 block">
//                 {t("startDate") || "Start Date"}
//               </label>
//               <input
//                 type="date"
//                 value={startDate}
//                 onChange={(e) => setStartDate(e.target.value)}
//                 className="w-full px-3 py-2 border border-gray-300 rounded-md"
//               />
//             </div>

//             <div>
//               <label className="text-sm font-medium mb-2 block">
//                 {t("endDate") || "End Date"}
//               </label>
//               <input
//                 type="date"
//                 value={endDate}
//                 onChange={(e) => setEndDate(e.target.value)}
//                 className="w-full px-3 py-2 border border-gray-300 rounded-md"
//               />
//             </div>

//             {/* Params Preset */}
//             <div>
//               <label className="text-sm font-medium mb-2 block">
//                 {t("paramsPreset") || "Params Preset"}
//               </label>
//               <Select value={paramsPreset} onValueChange={setParamsPreset}>
//                 <SelectTrigger>
//                   <SelectValue />
//                 </SelectTrigger>
//                 <SelectContent>
//                   <SelectItem value="default">
//                     {t("default") || "Default"}
//                   </SelectItem>
//                   <SelectItem value="strict_rest">
//                     {t("strictRest") || "Strict Rest"}
//                   </SelectItem>
//                   <SelectItem value="night_light">
//                     {t("nightLight") || "Night Light"}
//                   </SelectItem>
//                 </SelectContent>
//               </Select>
//             </div>
//           </div>

//           {/* Run Button */}
//           <div className="flex justify-end">
//             <Button
//               onClick={handleRunSchedule}
//               disabled={isPending}
//               className="min-w-[120px]"
//             >
//               {isPending
//                 ? t("running") || "Running..."
//                 : t("runSchedule") || "Run Schedule"}
//             </Button>
//           </div>
//         </CardContent>
//       </Card>

//       {/* Runs Panel */}
//       <Card>
//         <CardHeader>
//           <CardTitle>{t("recentRuns") || "Recent Runs"}</CardTitle>
//         </CardHeader>
//         <CardContent>
//           {runs.length === 0 ? (
//             <p className="text-muted-foreground">
//               {t("noRuns") || "No runs found"}
//             </p>
//           ) : (
//             <div className="space-y-2">
//               {runs.map((run) => (
//                 <div
//                   key={run.id}
//                   className={`flex items-center justify-between p-3 border rounded-lg cursor-pointer transition-colors ${
//                     selectedRun?.id === run.id
//                       ? "border-blue-500 bg-blue-50"
//                       : "hover:bg-gray-50"
//                   }`}
//                   onClick={() => setSelectedRun(run)}
//                 >
//                   <div className="flex items-center gap-3">
//                     <span
//                       className={`px-2 py-1 text-xs rounded-full ${
//                         run.status === "solved"
//                           ? "bg-green-100 text-green-800"
//                           : run.status === "solving"
//                             ? "bg-blue-100 text-blue-800"
//                             : run.status === "error"
//                               ? "bg-red-100 text-red-800"
//                               : "bg-gray-100 text-gray-800"
//                       }`}
//                     >
//                       {run.status}
//                     </span>
//                     <span className="text-sm text-muted-foreground">
//                       {new Date(run.createdAt).toLocaleDateString()}
//                     </span>
//                   </div>
//                   <div className="text-sm">
//                     {run.objective !== null && (
//                       <span>Objective: {run.objective}</span>
//                     )}
//                     {run.unmet !== null && (
//                       <span className="ml-4">Unmet: {run.unmet}</span>
//                     )}
//                   </div>
//                 </div>
//               ))}
//             </div>
//           )}
//         </CardContent>
//       </Card>

//       {/* Results Viewer */}
//       <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
//         {/* Main Results Table */}
//         <div className="lg:col-span-3">
//           <Card>
//             <CardHeader>
//               <CardTitle>{t("results") || "Schedule Results"}</CardTitle>
//             </CardHeader>
//             <CardContent>
//               {!selectedRun ? (
//                 <p className="text-muted-foreground">
//                   {t("selectRun") || "Select a run to view results"}
//                 </p>
//               ) : resultsLoading ? (
//                 <ScheduleTableSkeleton />
//               ) : assignments.length === 0 ? (
//                 <p className="text-muted-foreground">
//                   {t("noAssignments") || "No assignments found"}
//                 </p>
//               ) : (
//                 <div className="overflow-x-auto">
//                   <ScheduleTable assignments={assignments} />
//                 </div>
//               )}
//             </CardContent>
//           </Card>
//         </div>

//         {/* Side Panel */}
//         <div className="lg:col-span-1">
//           <Card>
//             <CardHeader>
//               <CardTitle>{t("metrics") || "Run Metrics"}</CardTitle>
//             </CardHeader>
//             <CardContent className="space-y-4">
//               {selectedRun && (
//                 <>
//                   <div>
//                     <div className="text-sm font-medium text-muted-foreground">
//                       Status
//                     </div>
//                     <div className="text-lg font-semibold">
//                       {selectedRun.status}
//                     </div>
//                   </div>
//                   <div>
//                     <div className="text-sm font-medium text-muted-foreground">
//                       Objective
//                     </div>
//                     <div className="text-lg font-semibold">
//                       {selectedRun.objective ?? "N/A"}
//                     </div>
//                   </div>
//                   <div>
//                     <div className="text-sm font-medium text-muted-foreground">
//                       Unmet
//                     </div>
//                     <div className="text-lg font-semibold">
//                       {selectedRun.unmet ?? "N/A"}
//                     </div>
//                   </div>
//                   <div>
//                     <div className="text-sm font-medium text-muted-foreground">
//                       Fairness
//                     </div>
//                     <div className="text-lg font-semibold">N/A</div>
//                   </div>
//                   <div>
//                     <div className="text-sm font-medium text-muted-foreground">
//                       Assigned
//                     </div>
//                     <div className="text-lg font-semibold">
//                       {assignments.length}
//                     </div>
//                   </div>
//                 </>
//               )}
//             </CardContent>
//           </Card>

//           {/* Manual Edits */}
//           {selectedRun && (
//             <Card className="mt-4">
//               <CardHeader>
//                 <CardTitle>{t("manualEdits") || "Manual Edits"}</CardTitle>
//               </CardHeader>
//               <CardContent className="space-y-3">
//                 <Button
//                   variant="outline"
//                   className="w-full"
//                   onClick={() =>
//                     toast.info("Re-solve functionality not implemented yet")
//                   }
//                 >
//                   {t("reSolve") || "Re-solve"}
//                 </Button>
//                 <Button
//                   variant="outline"
//                   className="w-full"
//                   onClick={handleExportCSV}
//                   disabled={assignments.length === 0}
//                 >
//                   Export CSV
//                 </Button>
//                 <div className="text-xs text-muted-foreground">
//                   {t("editInstructions") || "Click on cells to toggle locks"}
//                 </div>
//               </CardContent>
//             </Card>
//           )}
//         </div>
//       </div>
//     </div>
//   );
// }

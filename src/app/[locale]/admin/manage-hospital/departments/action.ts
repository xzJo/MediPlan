// app/[locale]/admin/settings/departments/action.ts
"use client";

import { supabase } from "@/lib/supabaseClient";

export type DeptRow = { id: string; name: string };

export type ApiError = { message?: string } | null;

/**
 * Fetch departments for a hospitalId
 */
export async function fetchDepartments(
  hospitalId: string
): Promise<{ data: DeptRow[]; error: ApiError }> {
  const { data, error } = await supabase
    .from("departments")
    .select("id,name")
    .eq("hospitalId", hospitalId)
    .order("name", { ascending: true });

  return {
    data: (data as DeptRow[]) || [],
    error: error ? { message: error.message } : null,
  };
}

/**
 * Insert a department
 */
export async function createDepartment(
  hospitalId: string,
  name: string
): Promise<{ data?: DeptRow; error?: ApiError }> {
  const { data, error } = await supabase
    .from("departments")
    .insert({ name, hospitalId })
    .select("id,name")
    .single();

  return {
    data: data as DeptRow | undefined,
    error: error ? { message: error.message } : undefined,
  };
}

/**
 * Delete department by id
 */
export async function deleteDepartmentById(
  id: string
): Promise<{ error?: ApiError }> {
  const { error } = await supabase.from("departments").delete().eq("id", id);
  return { error: error ? { message: error.message } : undefined };
}

/**
 * Update department name
 */
export async function updateDepartmentName(
  id: string,
  name: string
): Promise<{ error?: ApiError }> {
  const { error } = await supabase
    .from("departments")
    .update({ name })
    .eq("id", id);
  return { error: error ? { message: error.message } : undefined };
}

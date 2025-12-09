// app/[locale]/scheduler/manage-department/levels/action.ts
"use client";

import { supabase } from "@/lib/supabaseClient";

export type LevelRow = { id: string; name: string };
export type ApiError = { message?: string } | null;

export async function fetchLevels(
  hospitalId: string
): Promise<{ data: LevelRow[]; error: ApiError }> {
  const { data, error } = await supabase
    .from("levels")
    .select("id,name")
    .eq("hospitalId", hospitalId)
    .order("name", { ascending: true });

  return {
    data: (data as LevelRow[]) || [],
    error: error ? { message: error.message } : null,
  };
}

export async function createLevel(
  hospitalId: string,
  name: string
): Promise<{ data?: LevelRow; error?: ApiError }> {
  const { data, error } = await supabase
    .from("levels")
    .insert({ name, hospitalId })
    .select("id,name")
    .single();

  return {
    data: data as LevelRow | undefined,
    error: error ? { message: error.message } : undefined,
  };
}

export async function deleteLevelById(
  id: string
): Promise<{ error?: ApiError }> {
  const { error } = await supabase.from("levels").delete().eq("id", id);
  return { error: error ? { message: error.message } : undefined };
}

export async function updateLevelName(
  id: string,
  name: string
): Promise<{ error?: ApiError }> {
  const { error } = await supabase.from("levels").update({ name }).eq("id", id);
  return { error: error ? { message: error.message } : undefined };
}

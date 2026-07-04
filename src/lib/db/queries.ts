import "server-only";
import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAnonClient } from "@/lib/supabase/anon";
import type { Category, MenuItem, TruckStatus } from "./types";

/**
 * Truck status is public singleton (id=1) data rendered in the layout on
 * every request — cached across requests. Uses the cookie-less anon client
 * because unstable_cache cannot read cookies(); admin truck actions bust the
 * "truck-status" tag so changes show immediately.
 */
export const fetchTruckStatus = unstable_cache(
  async (): Promise<TruckStatus | null> => {
    const supabase = createAnonClient();
    const { data } = await supabase
      .from("truck_status")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    return (data ?? null) as TruckStatus | null;
  },
  ["truck-status"],
  { revalidate: 30, tags: ["truck-status"] },
);

export async function fetchMenu() {
  const supabase = await createClient();
  const [cats, items, truck] = await Promise.all([
    supabase.from("categories").select("*").order("sort_order"),
    supabase.from("menu_items").select("*").order("sort_order"),
    supabase.from("truck_status").select("*").eq("id", 1).maybeSingle(),
  ]);
  return {
    categories: (cats.data ?? []) as Category[],
    items: (items.data ?? []) as MenuItem[],
    truck: (truck.data ?? null) as TruckStatus | null,
  };
}

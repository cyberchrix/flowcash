import { supabase, ensureSupabaseConfigured } from "../supabase";
import { Database } from "@/types/database";
import { isGuestUser } from "@/lib/guest/session";
import { guestSettings, guestUpdateSettings } from "@/lib/guest/data";
import { HOME_LAYOUT_VERSION, HomeLayout, HomeWidget, homeLayout, homeLayoutJson, savedLayoutVersion, visibleHomeWidgets } from "@/lib/finance/homeWidgets";

type UserSettings = Database["public"]["Tables"]["user_settings"]["Row"];
type UserSettingsInsert = Database["public"]["Tables"]["user_settings"]["Insert"];
type UserSettingsUpdate = Database["public"]["Tables"]["user_settings"]["Update"];

export async function getUserSettings(userId: string) {
  if (isGuestUser(userId)) return guestSettings();
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (error) {
    // If settings don't exist, create default ones
    if (error.code === "PGRST116") {
      const defaultSettings: UserSettingsInsert = {
        user_id: userId,
        salary_net: 0,
        currency: "EUR",
      };
      return createUserSettings(defaultSettings);
    }
    throw new Error(`Error fetching user settings: ${error.message}`);
  }

  return data;
}

export async function createUserSettings(settings: UserSettingsInsert) {
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("user_settings")
    .insert(settings)
    .select()
    .single();

  if (error) {
    throw new Error(`Error creating user settings: ${error.message}`);
  }

  return data;
}

export async function saveMonthStart(userId: string, monthStart: "salary" | "calendar") {
  ensureSupabaseConfigured();
  if (typeof window !== "undefined") window.localStorage.setItem("availo.month-start", monthStart);
  if (isGuestUser(userId)) {
    guestUpdateSettings({ month_start: monthStart });
    return;
  }
  const { error } = await supabase.from("user_settings").update({ month_start: monthStart }).eq("user_id", userId);
  if (error && !/month_start|schema cache|column/i.test(error.message)) {
    throw new Error(`Error saving month start: ${error.message}`);
  }
}

export type CategoryView = "bars" | "rings";

export function storedCategoryView(): CategoryView {
  if (typeof window === "undefined") return "bars";
  return window.localStorage.getItem("availo.category-view") === "rings" ? "rings" : "bars";
}

export async function saveCategoryView(userId: string, view: CategoryView) {
  if (isGuestUser(userId)) {
    guestUpdateSettings({ category_view: view });
  } else {
    ensureSupabaseConfigured();
    const { error } = await supabase.from("user_settings").update({ category_view: view }).eq("user_id", userId);
    if (error && !/category_view|schema cache|column/i.test(error.message)) {
      throw new Error(`Error saving the category view: ${error.message}`);
    }
  }
  if (typeof window !== "undefined") window.localStorage.setItem("availo.category-view", view);
}

export async function loadCategoryView(userId: string): Promise<CategoryView> {
  const settings = await getUserSettings(userId);
  const saved = (settings as { category_view?: string } | null)?.category_view;
  if (saved === "bars" || saved === "rings") {
    if (typeof window !== "undefined") window.localStorage.setItem("availo.category-view", saved);
    return saved;
  }
  return storedCategoryView();
}

const HOME_WIDGETS_KEY = "availo.home-widgets";

export function storedHomeLayout(): HomeLayout {
  if (typeof window === "undefined") return homeLayout(null);
  return homeLayout(window.localStorage.getItem(HOME_WIDGETS_KEY));
}

export function storedHomeWidgets(): HomeWidget[] {
  return visibleHomeWidgets(storedHomeLayout());
}

export async function saveHomeWidgets(userId: string, layout: HomeLayout) {
  const saved = homeLayoutJson(layout);
  if (typeof window !== "undefined") window.localStorage.setItem(HOME_WIDGETS_KEY, saved);
  if (isGuestUser(userId)) {
    guestUpdateSettings({ home_widgets: saved });
    return;
  }
  ensureSupabaseConfigured();
  const { error } = await supabase.from("user_settings").update({ home_widgets: saved }).eq("user_id", userId);
  if (error && !/home_widgets|schema cache|column/i.test(error.message)) {
    throw new Error(`Error saving home widgets: ${error.message}`);
  }
}

export async function loadHomeWidgets(userId: string): Promise<HomeLayout> {
  const settings = await getUserSettings(userId);
  const remote = (settings as { home_widgets?: string | null } | null)?.home_widgets;
  const saved = typeof remote === "string"
    ? remote
    : typeof window === "undefined" ? null : window.localStorage.getItem(HOME_WIDGETS_KEY);
  const layout = homeLayout(saved);
  const version = savedLayoutVersion(saved);
  if (saved && version != null && version < HOME_LAYOUT_VERSION) {
    await saveHomeWidgets(userId, layout);
  } else if (typeof saved === "string" && typeof window !== "undefined") {
    window.localStorage.setItem(HOME_WIDGETS_KEY, saved);
  }
  return layout;
}

export function storedMonthStart(): "salary" | "calendar" {
  if (typeof window === "undefined") return "salary";
  return window.localStorage.getItem("availo.month-start") === "calendar" ? "calendar" : "salary";
}

export async function loadMonthStart(userId: string): Promise<"salary" | "calendar"> {
  const settings = await getUserSettings(userId);
  const saved = (settings as { month_start?: string } | null)?.month_start;
  if (saved === "salary" || saved === "calendar") {
    if (typeof window !== "undefined") window.localStorage.setItem("availo.month-start", saved);
    return saved;
  }
  return storedMonthStart();
}

export async function updateUserSettings(
  userId: string,
  settings: UserSettingsUpdate
) {
  if (isGuestUser(userId)) return guestUpdateSettings(settings);
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("user_settings")
    .update(settings)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    throw new Error(`Error updating user settings: ${error.message}`);
  }

  return data;
}


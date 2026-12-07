import { supabase } from "./supabase";

export const testSupabaseConnection = async () => {
  try {
    const { error } = await supabase.auth.getSession();

    if (error) {
      console.error("Supabase connection failed:", error.message);
      return false;
    }

    console.log("Supabase connection successful!");
    return true;
  } catch (error) {
    console.error("Supabase connection failed:", error);
    return false;
  }
};


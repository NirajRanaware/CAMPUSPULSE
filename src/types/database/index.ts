/**
 * Placeholder Database schema type for Supabase client generics.
 * Tables, views, enums, and functions will be defined in Milestone 3.2
 * once PostgreSQL migrations are created.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

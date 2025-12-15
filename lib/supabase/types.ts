import type { ProjectState } from "@/lib/types";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      calculator_projects: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          state: ProjectState;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          state: ProjectState;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          state?: ProjectState;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calculator_projects_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

// Helper type for calculator project
export type CalculatorProject = Database["public"]["Tables"]["calculator_projects"]["Row"];
export type CalculatorProjectInsert = Database["public"]["Tables"]["calculator_projects"]["Insert"];
export type CalculatorProjectUpdate = Database["public"]["Tables"]["calculator_projects"]["Update"];

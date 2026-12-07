/**
 * TypeScript database schema definitions for CAMPUSPULSE (Milestone 3.2).
 *
 * NOTE: These types are manually maintained in strict alignment with
 * `supabase/migrations/20261207224500_initial_database_schema.sql` because
 * a local/live Supabase CLI instance is not yet connected.
 * Once migrations are applied to a Supabase project, regenerate with:
 *   npx supabase gen types typescript --project-id <project-id> > src/types/database/index.ts
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export const DATABASE_USER_ROLES = [
  "student",
  "department_staff",
  "admin",
] as const;

export const DATABASE_ISSUE_PRIORITIES = [
  "low",
  "medium",
  "high",
  "critical",
] as const;

export const DATABASE_ISSUE_STATUSES = [
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
] as const;

export const DATABASE_NOTIFICATION_TYPES = [
  "issue_submitted",
  "status_changed",
  "issue_assigned",
  "comment_added",
  "issue_resolved",
  "system_announcement",
] as const;

export type DatabaseUserRole = (typeof DATABASE_USER_ROLES)[number];
export type DatabaseIssuePriority = (typeof DATABASE_ISSUE_PRIORITIES)[number];
export type DatabaseIssueStatus = (typeof DATABASE_ISSUE_STATUSES)[number];
export type DatabaseNotificationType =
  (typeof DATABASE_NOTIFICATION_TYPES)[number];

export interface IssueAiAnalysisPayload {
  suggestedCategory?: string;
  suggestedDepartment?: string;
  suggestedPriority?: DatabaseIssuePriority;
  confidence?: number;
  summary?: string;
  [key: string]: Json | undefined;
}

export type Database = {
  public: {
    Tables: {
      departments: {
        Row: {
          id: string;
          name: string;
          code: string;
          description: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          code: string;
          description?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          code?: string;
          description?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          role: DatabaseUserRole;
          department_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          role?: DatabaseUserRole;
          department_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          role?: DatabaseUserRole;
          department_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
        ];
      };
      issues: {
        Row: {
          id: string;
          ticket_number: string;
          reporter_id: string;
          department_id: string | null;
          title: string;
          description: string;
          category: string;
          location: string;
          priority: DatabaseIssuePriority;
          status: DatabaseIssueStatus;
          affected_count: number;
          duplicate_of: string | null;
          ai_analysis: Json | null;
          created_at: string;
          updated_at: string;
          resolved_at: string | null;
        };
        Insert: {
          id?: string;
          ticket_number?: string;
          reporter_id: string;
          department_id?: string | null;
          title: string;
          description: string;
          category: string;
          location: string;
          priority?: DatabaseIssuePriority;
          status?: DatabaseIssueStatus;
          affected_count?: number;
          duplicate_of?: string | null;
          ai_analysis?: Json | null;
          created_at?: string;
          updated_at?: string;
          resolved_at?: string | null;
        };
        Update: {
          id?: string;
          ticket_number?: string;
          reporter_id?: string;
          department_id?: string | null;
          title?: string;
          description?: string;
          category?: string;
          location?: string;
          priority?: DatabaseIssuePriority;
          status?: DatabaseIssueStatus;
          affected_count?: number;
          duplicate_of?: string | null;
          ai_analysis?: Json | null;
          created_at?: string;
          updated_at?: string;
          resolved_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "issues_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issues_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issues_duplicate_of_fkey";
            columns: ["duplicate_of"];
            isOneToOne: false;
            referencedRelation: "issues";
            referencedColumns: ["id"];
          },
        ];
      };
      issue_updates: {
        Row: {
          id: string;
          issue_id: string;
          actor_id: string | null;
          previous_status: DatabaseIssueStatus | null;
          new_status: DatabaseIssueStatus | null;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          issue_id: string;
          actor_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          issue_id?: string;
          actor_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          description?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "issue_updates_issue_id_fkey";
            columns: ["issue_id"];
            isOneToOne: false;
            referencedRelation: "issues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issue_updates_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      issue_comments: {
        Row: {
          id: string;
          issue_id: string;
          author_id: string;
          body: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          issue_id: string;
          author_id: string;
          body: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          issue_id?: string;
          author_id?: string;
          body?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "issue_comments_issue_id_fkey";
            columns: ["issue_id"];
            isOneToOne: false;
            referencedRelation: "issues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issue_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          issue_id: string | null;
          title: string;
          message: string;
          type: DatabaseNotificationType;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          issue_id?: string | null;
          title: string;
          message: string;
          type?: DatabaseNotificationType;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          issue_id?: string | null;
          title?: string;
          message?: string;
          type?: DatabaseNotificationType;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_issue_id_fkey";
            columns: ["issue_id"];
            isOneToOne: false;
            referencedRelation: "issues";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      generate_issue_ticket_number: {
        Args: Record<string, never>;
        Returns: string;
      };
    };
    Enums: {
      user_role: DatabaseUserRole;
      issue_priority: DatabaseIssuePriority;
      issue_status: DatabaseIssueStatus;
      notification_type: DatabaseNotificationType;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type PublicSchema = Database["public"];
export type TableName = keyof PublicSchema["Tables"];

export type DepartmentRow = PublicSchema["Tables"]["departments"]["Row"];
export type DepartmentInsert = PublicSchema["Tables"]["departments"]["Insert"];
export type DepartmentUpdate = PublicSchema["Tables"]["departments"]["Update"];

export type ProfileRow = PublicSchema["Tables"]["profiles"]["Row"];
export type ProfileInsert = PublicSchema["Tables"]["profiles"]["Insert"];
export type ProfileUpdate = PublicSchema["Tables"]["profiles"]["Update"];

export type IssueRow = PublicSchema["Tables"]["issues"]["Row"];
export type IssueInsert = PublicSchema["Tables"]["issues"]["Insert"];
export type IssueUpdate = PublicSchema["Tables"]["issues"]["Update"];

export type IssueUpdateRow = PublicSchema["Tables"]["issue_updates"]["Row"];
export type IssueUpdateInsert = PublicSchema["Tables"]["issue_updates"]["Insert"];

export type IssueCommentRow = PublicSchema["Tables"]["issue_comments"]["Row"];
export type IssueCommentInsert =
  PublicSchema["Tables"]["issue_comments"]["Insert"];
export type IssueCommentUpdate =
  PublicSchema["Tables"]["issue_comments"]["Update"];

export type NotificationRow = PublicSchema["Tables"]["notifications"]["Row"];
export type NotificationInsert =
  PublicSchema["Tables"]["notifications"]["Insert"];
export type NotificationUpdate =
  PublicSchema["Tables"]["notifications"]["Update"];

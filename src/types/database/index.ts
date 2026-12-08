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
  type?: string;
  suggested_category?: string;
  confidence?: number;
  explanation?: string;
  model?: string;
  status?: "completed" | "needs_review";
  classified_at?: string;
  suggestedCategory?: string;
  suggestedDepartment?: string;
  suggestedPriority?: DatabaseIssuePriority;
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
          issue_event_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          issue_id: string;
          actor_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          description?: string | null;
          issue_event_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          issue_id?: string;
          actor_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          description?: string | null;
          issue_event_id?: string | null;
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
      issue_events: {
        Row: {
          id: string;
          issue_id: string;
          event_kind:
            | "submitted"
            | "assigned"
            | "reassigned"
            | "status_changed"
            | "resolved"
            | "rejected";
          actor_id: string | null;
          actor_role_at_event: DatabaseUserRole | null;
          ticket_number: string;
          target_reporter_id: string;
          previous_department_id: string | null;
          new_department_id: string | null;
          previous_status: DatabaseIssueStatus | null;
          new_status: DatabaseIssueStatus | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          issue_id: string;
          event_kind:
            | "submitted"
            | "assigned"
            | "reassigned"
            | "status_changed"
            | "resolved"
            | "rejected";
          actor_id?: string | null;
          actor_role_at_event?: DatabaseUserRole | null;
          ticket_number: string;
          target_reporter_id: string;
          previous_department_id?: string | null;
          new_department_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          issue_id?: string;
          event_kind?:
            | "submitted"
            | "assigned"
            | "reassigned"
            | "status_changed"
            | "resolved"
            | "rejected";
          actor_id?: string | null;
          actor_role_at_event?: DatabaseUserRole | null;
          ticket_number?: string;
          target_reporter_id?: string;
          previous_department_id?: string | null;
          new_department_id?: string | null;
          previous_status?: DatabaseIssueStatus | null;
          new_status?: DatabaseIssueStatus | null;
          created_at?: string;
        };
        Relationships: [];
      };
      notification_outbox: {
        Row: {
          id: string;
          event_id: string;
          recipient_id: string;
          notification_type: DatabaseNotificationType;
          title: string;
          message: string;
          event_key: string;
          status: "pending" | "delivered" | "failed";
          attempt_count: number;
          last_error_code: string | null;
          last_attempted_at: string | null;
          delivered_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          recipient_id: string;
          notification_type: DatabaseNotificationType;
          title: string;
          message: string;
          event_key: string;
          status?: "pending" | "delivered" | "failed";
          attempt_count?: number;
          last_error_code?: string | null;
          last_attempted_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          recipient_id?: string;
          notification_type?: DatabaseNotificationType;
          title?: string;
          message?: string;
          event_key?: string;
          status?: "pending" | "delivered" | "failed";
          attempt_count?: number;
          last_error_code?: string | null;
          last_attempted_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          issue_id: string | null;
          title: string;
          message: string;
          type: DatabaseNotificationType;
          event_key: string | null;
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
          event_key?: string | null;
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
          event_key?: string | null;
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
      assign_issue_department_atomic: {
        Args: {
          p_issue_id: string;
          p_department_id: string;
        };
        Returns: Array<{
          outcome: string;
          issue_id: string;
          ticket_number: string | null;
          department_id: string;
          department_name: string | null;
          department_code: string | null;
          status: DatabaseIssueStatus | null;
          priority: DatabaseIssuePriority | null;
          reassigned: boolean;
          event_id: string | null;
        }>;
      };
      current_user_department_id: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      current_user_role: {
        Args: Record<string, never>;
        Returns: DatabaseUserRole | null;
      };
      dispatch_complaint_notifications: {
        Args: {
          p_event_id: string;
        };
        Returns: number;
      };
      generate_issue_ticket_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      get_notification_outbox_summary: {
        Args: Record<string, never>;
        Returns: Array<{
          pending_count: number;
          failed_count: number;
        }>;
      };
      is_trusted_db_actor: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      record_initial_issue_ai_analysis: {
        Args: {
          p_issue_id: string;
          p_expected_reporter_id: string;
          p_ai_analysis: Json;
        };
        Returns: string;
      };
      retry_pending_complaint_notifications: {
        Args: {
          p_limit?: number;
        };
        Returns: Array<{
          processed_count: number;
          delivered_count: number;
          failed_count: number;
        }>;
      };
      sync_my_pending_notifications: {
        Args: {
          p_limit?: number;
        };
        Returns: number;
      };
      transition_issue_status_atomic: {
        Args: {
          p_issue_id: string;
          p_expected_status: DatabaseIssueStatus;
          p_target_status: DatabaseIssueStatus;
          p_description: string;
        };
        Returns: Array<{
          outcome: string;
          issue_id: string;
          ticket_number: string | null;
          department_id: string | null;
          previous_status: DatabaseIssueStatus | null;
          new_status: DatabaseIssueStatus | null;
          priority: DatabaseIssuePriority | null;
          resolved_at: string | null;
          updated_at: string | null;
          update_id: string | null;
          update_created_at: string | null;
          event_id: string | null;
        }>;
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

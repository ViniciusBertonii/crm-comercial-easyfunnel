export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activities: {
        Row: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          id: string
          lead_id: string | null
          observations: string | null
          occurred_at: string
          organization_id: string
          owner_id: string | null
          result: string | null
          source_task_id: string | null
          type: Database["public"]["Enums"]["activity_type"]
        }
        Insert: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          id?: string
          lead_id?: string | null
          observations?: string | null
          occurred_at?: string
          organization_id: string
          owner_id?: string | null
          result?: string | null
          source_task_id?: string | null
          type: Database["public"]["Enums"]["activity_type"]
        }
        Update: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          id?: string
          lead_id?: string | null
          observations?: string | null
          occurred_at?: string
          organization_id?: string
          owner_id?: string | null
          result?: string | null
          source_task_id?: string | null
          type?: Database["public"]["Enums"]["activity_type"]
        }
        Relationships: [
          {
            foreignKeyName: "activities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_log: {
        Row: {
          created_at: string
          event_type: Database["public"]["Enums"]["activity_event_type"]
          id: string
          organization_id: string
          payload: Json
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
        }
        Insert: {
          created_at?: string
          event_type: Database["public"]["Enums"]["activity_event_type"]
          id?: string
          organization_id: string
          payload?: Json
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
        }
        Update: {
          created_at?: string
          event_type?: Database["public"]["Enums"]["activity_event_type"]
          id?: string
          organization_id?: string
          payload?: Json
          record_id?: string
          record_type?: Database["public"]["Enums"]["custom_field_entity"]
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_enrollments: {
        Row: {
          automation_id: string
          claimed_at: string | null
          current_path: Json
          current_step_id: string | null
          depth: number
          exit_reason: string | null
          failed_step_id: string | null
          finished_at: string | null
          id: string
          last_error: string | null
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          resume_at: string | null
          root_event_id: string
          started_at: string
          status: Database["public"]["Enums"]["automation_enrollment_status"]
          trigger_payload: Json
          wait_kind: string | null
          wait_payload: Json
        }
        Insert: {
          automation_id: string
          claimed_at?: string | null
          current_path?: Json
          current_step_id?: string | null
          depth?: number
          exit_reason?: string | null
          failed_step_id?: string | null
          finished_at?: string | null
          id?: string
          last_error?: string | null
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          resume_at?: string | null
          root_event_id: string
          started_at?: string
          status?: Database["public"]["Enums"]["automation_enrollment_status"]
          trigger_payload?: Json
          wait_kind?: string | null
          wait_payload?: Json
        }
        Update: {
          automation_id?: string
          claimed_at?: string | null
          current_path?: Json
          current_step_id?: string | null
          depth?: number
          exit_reason?: string | null
          failed_step_id?: string | null
          finished_at?: string | null
          id?: string
          last_error?: string | null
          organization_id?: string
          record_id?: string
          record_type?: Database["public"]["Enums"]["custom_field_entity"]
          resume_at?: string | null
          root_event_id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["automation_enrollment_status"]
          trigger_payload?: Json
          wait_kind?: string | null
          wait_payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "automation_enrollments_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_enrollments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_jobs: {
        Row: {
          attempts: number
          automation_id: string
          created_at: string
          depth: number
          id: string
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id: string
          run_after: string
          status: Database["public"]["Enums"]["automation_job_status"]
          trigger_payload: Json
        }
        Insert: {
          attempts?: number
          automation_id: string
          created_at?: string
          depth?: number
          id?: string
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id: string
          run_after?: string
          status?: Database["public"]["Enums"]["automation_job_status"]
          trigger_payload?: Json
        }
        Update: {
          attempts?: number
          automation_id?: string
          created_at?: string
          depth?: number
          id?: string
          organization_id?: string
          record_id?: string
          record_type?: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id?: string
          run_after?: string
          status?: Database["public"]["Enums"]["automation_job_status"]
          trigger_payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "automation_jobs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_round_robin_state: {
        Row: {
          automation_id: string
          last_assigned_index: number
          node_id: string
        }
        Insert: {
          automation_id: string
          last_assigned_index?: number
          node_id: string
        }
        Update: {
          automation_id?: string
          last_assigned_index?: number
          node_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_round_robin_state_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_runs: {
        Row: {
          automation_id: string
          created_at: string
          error: string | null
          id: string
          job_id: string | null
          organization_id: string
          path: Json
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id: string
          status: Database["public"]["Enums"]["automation_run_status"]
        }
        Insert: {
          automation_id: string
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string | null
          organization_id: string
          path?: Json
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id: string
          status: Database["public"]["Enums"]["automation_run_status"]
        }
        Update: {
          automation_id?: string
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string | null
          organization_id?: string
          path?: Json
          record_id?: string
          record_type?: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id?: string
          status?: Database["public"]["Enums"]["automation_run_status"]
        }
        Relationships: [
          {
            foreignKeyName: "automation_runs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_runs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "automation_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_step_runs: {
        Row: {
          detail: string | null
          enrollment_id: string
          error: string | null
          finished_at: string | null
          id: string
          organization_id: string
          started_at: string
          status: string
          step_id: string
          step_type: string
        }
        Insert: {
          detail?: string | null
          enrollment_id: string
          error?: string | null
          finished_at?: string | null
          id?: string
          organization_id: string
          started_at?: string
          status: string
          step_id: string
          step_type: string
        }
        Update: {
          detail?: string | null
          enrollment_id?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          organization_id?: string
          started_at?: string
          status?: string
          step_id?: string
          step_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_step_runs_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "automation_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_step_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          enrollment_rules: Json
          graph: Json
          graph_legacy: Json | null
          id: string
          is_active: boolean
          last_error: string | null
          last_run_at: string | null
          name: string
          organization_id: string
          run_count: number
          steps: Json | null
          timezone: string
          trigger_config: Json
          trigger_type: Database["public"]["Enums"]["automation_trigger_type"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          enrollment_rules?: Json
          graph: Json
          graph_legacy?: Json | null
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_run_at?: string | null
          name: string
          organization_id: string
          run_count?: number
          steps?: Json | null
          timezone?: string
          trigger_config?: Json
          trigger_type: Database["public"]["Enums"]["automation_trigger_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          enrollment_rules?: Json
          graph?: Json
          graph_legacy?: Json | null
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_run_at?: string | null
          name?: string
          organization_id?: string
          run_count?: number
          steps?: Json | null
          timezone?: string
          trigger_config?: Json
          trigger_type?: Database["public"]["Enums"]["automation_trigger_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          owner_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["calendar_event_status"]
          task_id: string
          title: string
          type: Database["public"]["Enums"]["task_type"]
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          owner_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["calendar_event_status"]
          task_id: string
          title: string
          type: Database["public"]["Enums"]["task_type"]
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          owner_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["calendar_event_status"]
          task_id?: string
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          description: string | null
          domain: string | null
          id: string
          name: string
          organization_id: string
          owner_id: string | null
          phone: string | null
          segment: string | null
          size: string | null
          state: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          domain?: string | null
          id?: string
          name: string
          organization_id: string
          owner_id?: string | null
          phone?: string | null
          segment?: string | null
          size?: string | null
          state?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          domain?: string | null
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string | null
          phone?: string | null
          segment?: string | null
          size?: string | null
          state?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_tags: {
        Row: {
          company_id: string
          tag_id: string
        }
        Insert: {
          company_id: string
          tag_id: string
        }
        Update: {
          company_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_tags_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_tags: {
        Row: {
          contact_id: string
          tag_id: string
        }
        Insert: {
          contact_id: string
          tag_id: string
        }
        Update: {
          contact_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_tags_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          avatar_url: string | null
          birthday: string | null
          city: string | null
          company_id: string | null
          converted_from_lead_id: string | null
          country: string | null
          created_at: string
          description: string | null
          email: string | null
          id: string
          name: string
          organization_id: string
          owner_id: string | null
          phone: string | null
          position: string | null
          source: string | null
          state: string | null
          updated_at: string
          whatsapp: string | null
        }
        Insert: {
          avatar_url?: string | null
          birthday?: string | null
          city?: string | null
          company_id?: string | null
          converted_from_lead_id?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          id?: string
          name: string
          organization_id: string
          owner_id?: string | null
          phone?: string | null
          position?: string | null
          source?: string | null
          state?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          avatar_url?: string | null
          birthday?: string | null
          city?: string | null
          company_id?: string | null
          converted_from_lead_id?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string | null
          phone?: string | null
          position?: string | null
          source?: string | null
          state?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_converted_from_lead_id_fkey"
            columns: ["converted_from_lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          assignee_id: string | null
          channel: Database["public"]["Enums"]["conversation_channel"]
          contact_id: string | null
          created_at: string
          id: string
          last_message_at: string | null
          last_message_preview: string | null
          lead_id: string | null
          organization_id: string
          status: Database["public"]["Enums"]["conversation_status"]
          unread_count: number
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          channel: Database["public"]["Enums"]["conversation_channel"]
          contact_id?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          lead_id?: string | null
          organization_id: string
          status?: Database["public"]["Enums"]["conversation_status"]
          unread_count?: number
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          channel?: Database["public"]["Enums"]["conversation_channel"]
          contact_id?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          lead_id?: string | null
          organization_id?: string
          status?: Database["public"]["Enums"]["conversation_status"]
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_field_definitions: {
        Row: {
          created_at: string
          entity_type: Database["public"]["Enums"]["custom_field_entity"]
          field_type: Database["public"]["Enums"]["custom_field_type"]
          id: string
          name: string
          options: Json | null
          organization_id: string
          position: number
          required: boolean
        }
        Insert: {
          created_at?: string
          entity_type: Database["public"]["Enums"]["custom_field_entity"]
          field_type: Database["public"]["Enums"]["custom_field_type"]
          id?: string
          name: string
          options?: Json | null
          organization_id: string
          position?: number
          required?: boolean
        }
        Update: {
          created_at?: string
          entity_type?: Database["public"]["Enums"]["custom_field_entity"]
          field_type?: Database["public"]["Enums"]["custom_field_type"]
          id?: string
          name?: string
          options?: Json | null
          organization_id?: string
          position?: number
          required?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_definitions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_field_values: {
        Row: {
          created_at: string
          definition_id: string
          id: string
          organization_id: string
          record_id: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          definition_id: string
          id?: string
          organization_id: string
          record_id: string
          updated_at?: string
          value: Json
        }
        Update: {
          created_at?: string
          definition_id?: string
          id?: string
          organization_id?: string
          record_id?: string
          updated_at?: string
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_values_definition_id_fkey"
            columns: ["definition_id"]
            isOneToOne: false
            referencedRelation: "custom_field_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_field_values_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_stage_history: {
        Row: {
          created_at: string
          deal_id: string
          duration_seconds: number | null
          entered_at: string
          id: string
          left_at: string | null
          organization_id: string
          stage_id: string
          stage_type: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Insert: {
          created_at?: string
          deal_id: string
          duration_seconds?: number | null
          entered_at: string
          id?: string
          left_at?: string | null
          organization_id: string
          stage_id: string
          stage_type: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Update: {
          created_at?: string
          deal_id?: string
          duration_seconds?: number | null
          entered_at?: string
          id?: string
          left_at?: string | null
          organization_id?: string
          stage_id?: string
          stage_type?: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Relationships: [
          {
            foreignKeyName: "deal_stage_history_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_stage_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_stage_history_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_tags: {
        Row: {
          deal_id: string
          tag_id: string
        }
        Insert: {
          deal_id: string
          tag_id: string
        }
        Update: {
          deal_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_tags_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          closed_at: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          description: string | null
          expected_close_date: string | null
          id: string
          loss_reason_id: string | null
          organization_id: string
          owner_id: string | null
          pipeline_id: string
          probability: number | null
          source: string | null
          stage_entered_at: string
          stage_id: string
          title: string
          updated_at: string
          value: number | null
        }
        Insert: {
          closed_at?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          description?: string | null
          expected_close_date?: string | null
          id?: string
          loss_reason_id?: string | null
          organization_id: string
          owner_id?: string | null
          pipeline_id: string
          probability?: number | null
          source?: string | null
          stage_entered_at?: string
          stage_id: string
          title: string
          updated_at?: string
          value?: number | null
        }
        Update: {
          closed_at?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          description?: string | null
          expected_close_date?: string | null
          id?: string
          loss_reason_id?: string | null
          organization_id?: string
          owner_id?: string | null
          pipeline_id?: string
          probability?: number | null
          source?: string | null
          stage_entered_at?: string
          stage_id?: string
          title?: string
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_loss_reason_id_fkey"
            columns: ["loss_reason_id"]
            isOneToOne: false
            referencedRelation: "loss_reasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: Database["public"]["Enums"]["favorite_entity_type"]
          id: string
          organization_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: Database["public"]["Enums"]["favorite_entity_type"]
          id?: string
          organization_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: Database["public"]["Enums"]["favorite_entity_type"]
          id?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          metric: Database["public"]["Enums"]["goal_metric"]
          organization_id: string
          period_end: string
          period_start: string
          scope_type: string
          target_value: number
          team_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          metric: Database["public"]["Enums"]["goal_metric"]
          organization_id: string
          period_end: string
          period_start: string
          scope_type: string
          target_value: number
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          metric?: Database["public"]["Enums"]["goal_metric"]
          organization_id?: string
          period_end?: string
          period_start?: string
          scope_type?: string
          target_value?: number
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          status: string
          token: string
        }
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          status?: string
          token?: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["membership_role"]
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_tags: {
        Row: {
          lead_id: string
          tag_id: string
        }
        Insert: {
          lead_id: string
          tag_id: string
        }
        Update: {
          lead_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_tags_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          campaign: string | null
          city: string | null
          company_id: string | null
          converted_at: string | null
          converted_contact_id: string | null
          country: string | null
          created_at: string
          description: string | null
          email: string | null
          id: string
          name: string
          organization_id: string
          owner_id: string | null
          phone: string | null
          position: string | null
          source: string | null
          state: string | null
          status: Database["public"]["Enums"]["lead_status"]
          temperature: Database["public"]["Enums"]["lead_temperature"]
          updated_at: string
        }
        Insert: {
          campaign?: string | null
          city?: string | null
          company_id?: string | null
          converted_at?: string | null
          converted_contact_id?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          id?: string
          name: string
          organization_id: string
          owner_id?: string | null
          phone?: string | null
          position?: string | null
          source?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          temperature?: Database["public"]["Enums"]["lead_temperature"]
          updated_at?: string
        }
        Update: {
          campaign?: string | null
          city?: string | null
          company_id?: string | null
          converted_at?: string | null
          converted_contact_id?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string | null
          phone?: string | null
          position?: string | null
          source?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          temperature?: Database["public"]["Enums"]["lead_temperature"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_converted_contact_id_fkey"
            columns: ["converted_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      loss_reasons: {
        Row: {
          created_at: string
          id: string
          label: string
          organization_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          label: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loss_reasons_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["membership_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          author_id: string | null
          body: string
          conversation_id: string
          created_at: string
          direction: Database["public"]["Enums"]["message_direction"]
          id: string
          organization_id: string
          sent_at: string
        }
        Insert: {
          author_id?: string | null
          body: string
          conversation_id: string
          created_at?: string
          direction: Database["public"]["Enums"]["message_direction"]
          id?: string
          organization_id: string
          sent_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          direction?: Database["public"]["Enums"]["message_direction"]
          id?: string
          organization_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          organization_id: string
          pinned: boolean
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          updated_at: string
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          organization_id: string
          pinned?: boolean
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          updated_at?: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          organization_id?: string
          pinned?: boolean
          record_id?: string
          record_type?: Database["public"]["Enums"]["custom_field_entity"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          link_record_id: string | null
          link_record_type:
            | Database["public"]["Enums"]["custom_field_entity"]
            | null
          organization_id: string
          recipient_id: string
          title: string
          type: Database["public"]["Enums"]["notification_type"]
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link_record_id?: string | null
          link_record_type?:
            | Database["public"]["Enums"]["custom_field_entity"]
            | null
          organization_id: string
          recipient_id: string
          title: string
          type: Database["public"]["Enums"]["notification_type"]
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link_record_id?: string | null
          link_record_type?:
            | Database["public"]["Enums"]["custom_field_entity"]
            | null
          organization_id?: string
          recipient_id?: string
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      pipeline_stages: {
        Row: {
          created_at: string
          id: string
          name: string
          pipeline_id: string
          position: number
          probability: number | null
          stage_type: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          pipeline_id: string
          position: number
          probability?: number | null
          stage_type?: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          pipeline_id?: string
          position?: number
          probability?: number | null
          stage_type?: Database["public"]["Enums"]["pipeline_stage_type"]
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      pipelines: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipelines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          ui_theme: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          ui_theme?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          ui_theme?: string
        }
        Relationships: []
      }
      role_visibility_settings: {
        Row: {
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          scope: Database["public"]["Enums"]["record_visibility_scope"]
        }
        Insert: {
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          scope?: Database["public"]["Enums"]["record_visibility_scope"]
        }
        Update: {
          organization_id?: string
          role?: Database["public"]["Enums"]["membership_role"]
          scope?: Database["public"]["Enums"]["record_visibility_scope"]
        }
        Relationships: [
          {
            foreignKeyName: "role_visibility_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          columns: Json
          created_at: string
          entity_type: Database["public"]["Enums"]["custom_field_entity"]
          filters: Json
          id: string
          name: string
          organization_id: string
          owner_id: string
          sort: Json
        }
        Insert: {
          columns?: Json
          created_at?: string
          entity_type: Database["public"]["Enums"]["custom_field_entity"]
          filters?: Json
          id?: string
          name: string
          organization_id: string
          owner_id: string
          sort?: Json
        }
        Update: {
          columns?: Json
          created_at?: string
          entity_type?: Database["public"]["Enums"]["custom_field_entity"]
          filters?: Json
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string
          sort?: Json
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          company_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          lead_id: string | null
          organization_id: string
          owner_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        Insert: {
          company_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          lead_id?: string | null
          organization_id: string
          owner_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          lead_id?: string | null
          organization_id?: string
          owner_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          added_at: string
          team_id: string
          user_id: string
        }
        Insert: {
          added_at?: string
          team_id: string
          user_id: string
        }
        Update: {
          added_at?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assert_automation_record_ownership: {
        Args: {
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
        }
        Returns: undefined
      }
      automation_add_tag: {
        Args: {
          p_automation_id: string
          p_depth: number
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_root_event_id: string
          p_tag_id: string
        }
        Returns: undefined
      }
      automation_claim_enrollments: {
        Args: {
          p_lease_seconds?: number
          p_limit: number
          p_now?: string
          p_organization_id?: string
        }
        Returns: {
          automation_id: string
          claimed_at: string | null
          current_path: Json
          current_step_id: string | null
          depth: number
          exit_reason: string | null
          failed_step_id: string | null
          finished_at: string | null
          id: string
          last_error: string | null
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          resume_at: string | null
          root_event_id: string
          started_at: string
          status: Database["public"]["Enums"]["automation_enrollment_status"]
          trigger_payload: Json
          wait_kind: string | null
          wait_payload: Json
        }[]
        SetofOptions: {
          from: "*"
          to: "automation_enrollments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      automation_claim_jobs: {
        Args: { p_limit: number; p_organization_id?: string }
        Returns: {
          attempts: number
          automation_id: string
          created_at: string
          depth: number
          id: string
          organization_id: string
          record_id: string
          record_type: Database["public"]["Enums"]["custom_field_entity"]
          root_event_id: string
          run_after: string
          status: Database["public"]["Enums"]["automation_job_status"]
          trigger_payload: Json
        }[]
        SetofOptions: {
          from: "*"
          to: "automation_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      automation_create_alert: {
        Args: {
          p_automation_id: string
          p_body?: string
          p_organization_id: string
          p_recipient_id: string
          p_record_id?: string
          p_record_type?: Database["public"]["Enums"]["custom_field_entity"]
          p_title: string
          p_type?: Database["public"]["Enums"]["notification_type"]
        }
        Returns: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          link_record_id: string | null
          link_record_type:
            | Database["public"]["Enums"]["custom_field_entity"]
            | null
          organization_id: string
          recipient_id: string
          title: string
          type: Database["public"]["Enums"]["notification_type"]
        }
        SetofOptions: {
          from: "*"
          to: "notifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      automation_create_deal: {
        Args: {
          p_automation_id: string
          p_depth: number
          p_lead_id: string
          p_organization_id: string
          p_pipeline_id: string
          p_root_event_id: string
          p_stage_id: string
          p_title: string
        }
        Returns: {
          closed_at: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          description: string | null
          expected_close_date: string | null
          id: string
          loss_reason_id: string | null
          organization_id: string
          owner_id: string | null
          pipeline_id: string
          probability: number | null
          source: string | null
          stage_entered_at: string
          stage_id: string
          title: string
          updated_at: string
          value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "deals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      automation_create_task: {
        Args: {
          p_assignee_id?: string
          p_automation_id: string
          p_due_in_days: number
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_title: string
          p_type: Database["public"]["Enums"]["task_type"]
        }
        Returns: {
          company_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          lead_id: string | null
          organization_id: string
          owner_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      automation_log_activity: {
        Args: {
          p_activity_type: Database["public"]["Enums"]["activity_type"]
          p_automation_id: string
          p_observations?: string
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_result?: string
        }
        Returns: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          id: string
          lead_id: string | null
          observations: string | null
          occurred_at: string
          organization_id: string
          owner_id: string | null
          result: string | null
          source_task_id: string | null
          type: Database["public"]["Enums"]["activity_type"]
        }
        SetofOptions: {
          from: "*"
          to: "activities"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      automation_move_stage: {
        Args: {
          p_automation_id: string
          p_deal_id: string
          p_depth: number
          p_loss_reason_id?: string
          p_organization_id: string
          p_root_event_id: string
          p_stage_id: string
        }
        Returns: {
          closed_at: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          description: string | null
          expected_close_date: string | null
          id: string
          loss_reason_id: string | null
          organization_id: string
          owner_id: string | null
          pipeline_id: string
          probability: number | null
          source: string | null
          stage_entered_at: string
          stage_id: string
          title: string
          updated_at: string
          value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "deals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      automation_reassign: {
        Args: {
          p_automation_id: string
          p_member_ids?: string[]
          p_mode: string
          p_node_id: string
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_user_id?: string
        }
        Returns: undefined
      }
      automation_record_in_organization: {
        Args: {
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
        }
        Returns: boolean
      }
      automation_remove_tag: {
        Args: {
          p_automation_id: string
          p_depth: number
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_root_event_id: string
          p_tag_id: string
        }
        Returns: undefined
      }
      automation_update_field: {
        Args: {
          p_automation_id: string
          p_depth: number
          p_field_key: string
          p_organization_id: string
          p_record_id: string
          p_record_type: Database["public"]["Enums"]["custom_field_entity"]
          p_root_event_id: string
          p_value: Json
        }
        Returns: undefined
      }
      backfill_deal_stage_history: {
        Args: { p_deal_id?: string }
        Returns: undefined
      }
      complete_task: {
        Args: {
          p_activity_observations?: string
          p_activity_result?: string
          p_task_id: string
        }
        Returns: {
          company_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          lead_id: string | null
          organization_id: string
          owner_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      convert_lead_to_contact: {
        Args: { p_lead_id: string }
        Returns: {
          avatar_url: string | null
          birthday: string | null
          city: string | null
          company_id: string | null
          converted_from_lead_id: string | null
          country: string | null
          created_at: string
          description: string | null
          email: string | null
          id: string
          name: string
          organization_id: string
          owner_id: string | null
          phone: string | null
          position: string | null
          source: string | null
          state: string | null
          updated_at: string
          whatsapp: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_invitation: {
        Args: {
          p_email: string
          p_organization_id: string
          p_role: Database["public"]["Enums"]["membership_role"]
        }
        Returns: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organization_id: string
          role: Database["public"]["Enums"]["membership_role"]
          status: string
          token: string
        }
        SetofOptions: {
          from: "*"
          to: "invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_organization: {
        Args: { org_name: string; org_slug: string }
        Returns: {
          created_at: string
          id: string
          name: string
          slug: string
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      move_deal_to_stage: {
        Args: {
          p_deal_id: string
          p_loss_reason_id?: string
          p_stage_id: string
        }
        Returns: {
          closed_at: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          description: string | null
          expected_close_date: string | null
          id: string
          loss_reason_id: string | null
          organization_id: string
          owner_id: string | null
          pipeline_id: string
          probability: number | null
          source: string | null
          stage_entered_at: string
          stage_id: string
          title: string
          updated_at: string
          value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "deals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_visible_to_current_user: {
        Args: { p_organization_id: string; p_owner_id: string }
        Returns: boolean
      }
      reschedule_task: {
        Args: { p_due_date: string; p_due_time?: string; p_task_id: string }
        Returns: {
          company_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          lead_id: string | null
          organization_id: string
          owner_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_organization_ids: { Args: never; Returns: string[] }
    }
    Enums: {
      activity_event_type:
        | "created"
        | "owner_changed"
        | "tag_added"
        | "tag_removed"
        | "field_changed"
        | "status_changed"
        | "converted"
        | "stage_changed"
        | "task_created"
        | "task_completed"
        | "activity_logged"
      activity_type:
        | "call"
        | "meeting"
        | "message"
        | "email"
        | "note"
        | "follow_up"
        | "custom"
      automation_enrollment_status:
        | "active"
        | "waiting"
        | "completed"
        | "failed"
        | "cancelled"
      automation_job_status:
        | "pending"
        | "running"
        | "done"
        | "failed"
        | "blocked_depth"
        | "skipped_duplicate"
      automation_run_status:
        | "success"
        | "error"
        | "blocked_depth"
        | "skipped_duplicate"
      automation_trigger_type:
        | "lead_created"
        | "deal_created"
        | "deal_stage_changed"
        | "deal_won"
        | "deal_lost"
        | "tag_added"
        | "field_changed"
        | "task_completed"
        | "deal_idle"
      calendar_event_status:
        | "agendado"
        | "confirmado"
        | "realizado"
        | "cancelado"
        | "nao_compareceu"
      conversation_channel:
        | "whatsapp"
        | "email"
        | "sms"
        | "phone"
        | "instagram_dm"
        | "facebook_messenger"
        | "site_chat"
      conversation_status: "open" | "closed"
      custom_field_entity: "lead" | "contact" | "company" | "deal"
      custom_field_type:
        | "text"
        | "textarea"
        | "number"
        | "currency"
        | "date"
        | "datetime"
        | "checkbox"
        | "select"
        | "multiselect"
        | "phone"
        | "email"
        | "url"
      favorite_entity_type: "report" | "pipeline"
      goal_metric:
        | "revenue_won"
        | "deals_won"
        | "deals_created"
        | "meetings_held"
        | "activities_logged"
      lead_status:
        | "novo"
        | "contatado"
        | "qualificado"
        | "convertido"
        | "descartado"
      lead_temperature: "frio" | "morno" | "quente"
      membership_role: "admin" | "gestor" | "vendedor" | "sdr" | "visualizador"
      message_direction: "inbound" | "outbound"
      notification_type:
        | "automation_alert"
        | "automation_failed"
        | "task_due"
        | "assigned_to_record"
      pipeline_stage_type: "open" | "won" | "lost"
      record_visibility_scope: "all" | "team" | "own"
      task_priority: "low" | "medium" | "high"
      task_status: "pending" | "completed"
      task_type:
        | "call"
        | "whatsapp"
        | "email"
        | "meeting"
        | "follow_up"
        | "general"
        | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      activity_event_type: [
        "created",
        "owner_changed",
        "tag_added",
        "tag_removed",
        "field_changed",
        "status_changed",
        "converted",
        "stage_changed",
        "task_created",
        "task_completed",
        "activity_logged",
      ],
      activity_type: [
        "call",
        "meeting",
        "message",
        "email",
        "note",
        "follow_up",
        "custom",
      ],
      automation_enrollment_status: [
        "active",
        "waiting",
        "completed",
        "failed",
        "cancelled",
      ],
      automation_job_status: [
        "pending",
        "running",
        "done",
        "failed",
        "blocked_depth",
        "skipped_duplicate",
      ],
      automation_run_status: [
        "success",
        "error",
        "blocked_depth",
        "skipped_duplicate",
      ],
      automation_trigger_type: [
        "lead_created",
        "deal_created",
        "deal_stage_changed",
        "deal_won",
        "deal_lost",
        "tag_added",
        "field_changed",
        "task_completed",
        "deal_idle",
      ],
      calendar_event_status: [
        "agendado",
        "confirmado",
        "realizado",
        "cancelado",
        "nao_compareceu",
      ],
      conversation_channel: [
        "whatsapp",
        "email",
        "sms",
        "phone",
        "instagram_dm",
        "facebook_messenger",
        "site_chat",
      ],
      conversation_status: ["open", "closed"],
      custom_field_entity: ["lead", "contact", "company", "deal"],
      custom_field_type: [
        "text",
        "textarea",
        "number",
        "currency",
        "date",
        "datetime",
        "checkbox",
        "select",
        "multiselect",
        "phone",
        "email",
        "url",
      ],
      favorite_entity_type: ["report", "pipeline"],
      goal_metric: [
        "revenue_won",
        "deals_won",
        "deals_created",
        "meetings_held",
        "activities_logged",
      ],
      lead_status: [
        "novo",
        "contatado",
        "qualificado",
        "convertido",
        "descartado",
      ],
      lead_temperature: ["frio", "morno", "quente"],
      membership_role: ["admin", "gestor", "vendedor", "sdr", "visualizador"],
      message_direction: ["inbound", "outbound"],
      notification_type: [
        "automation_alert",
        "automation_failed",
        "task_due",
        "assigned_to_record",
      ],
      pipeline_stage_type: ["open", "won", "lost"],
      record_visibility_scope: ["all", "team", "own"],
      task_priority: ["low", "medium", "high"],
      task_status: ["pending", "completed"],
      task_type: [
        "call",
        "whatsapp",
        "email",
        "meeting",
        "follow_up",
        "general",
        "other",
      ],
    },
  },
} as const


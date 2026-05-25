export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          tool_calls: Json | null
          tool_name: string | null
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          tool_calls?: Json | null
          tool_name?: string | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          tool_calls?: Json | null
          tool_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_discipline_levels: {
        Row: {
          athlete_id: string
          discipline_id: number
          level_id: number
          updated_at: string
        }
        Insert: {
          athlete_id: string
          discipline_id: number
          level_id: number
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          discipline_id?: number
          level_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_discipline_levels_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_discipline_levels_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_discipline_levels_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "athlete_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_levels: {
        Row: { id: number; n: number }
        Insert: { id?: never; n: number }
        Update: { id?: never; n?: number }
        Relationships: []
      }
      athletes: {
        Row: {
          available_days: number[]
          birthdate: string | null
          coach_id: string
          constraints_notes: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          is_active: boolean
          last_name: string
          notes: string | null
          photo_path: string | null
          weekly_hours_target: number | null
        }
        Insert: {
          available_days?: number[]
          birthdate?: string | null
          coach_id: string
          constraints_notes?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          is_active?: boolean
          last_name: string
          notes?: string | null
          photo_path?: string | null
          weekly_hours_target?: number | null
        }
        Update: {
          available_days?: number[]
          birthdate?: string | null
          coach_id?: string
          constraints_notes?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          is_active?: boolean
          last_name?: string
          notes?: string | null
          photo_path?: string | null
          weekly_hours_target?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "athletes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplines: {
        Row: { code: string; id: number; name: string; order_index: number }
        Insert: { code: string; id?: never; name: string; order_index?: number }
        Update: { code?: string; id?: never; name?: string; order_index?: number }
        Relationships: []
      }
      level_thresholds: {
        Row: {
          discipline_id: number
          id: number
          level_id: number
          z4_cycling_decimal: number | null
          z4_pace_seconds: number | null
          z6_cycling_decimal: number | null
          z6_pace_seconds: number | null
        }
        Insert: {
          discipline_id: number
          id?: never
          level_id: number
          z4_cycling_decimal?: number | null
          z4_pace_seconds?: number | null
          z6_cycling_decimal?: number | null
          z6_pace_seconds?: number | null
        }
        Update: {
          discipline_id?: number
          id?: never
          level_id?: number
          z4_cycling_decimal?: number | null
          z4_pace_seconds?: number | null
          z6_cycling_decimal?: number | null
          z6_pace_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "level_thresholds_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "level_thresholds_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "athlete_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      mesocycles: {
        Row: {
          end_date: string
          id: string
          notes: string | null
          order_index: number
          periodization_id: string
          phase_id: number
          start_date: string
          weekly_hours_target: number | null
        }
        Insert: {
          end_date: string
          id?: string
          notes?: string | null
          order_index: number
          periodization_id: string
          phase_id: number
          start_date: string
          weekly_hours_target?: number | null
        }
        Update: {
          end_date?: string
          id?: string
          notes?: string | null
          order_index?: number
          periodization_id?: string
          phase_id?: number
          start_date?: string
          weekly_hours_target?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mesocycles_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesocycles_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "training_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycles: {
        Row: {
          id: string
          intensity_target: string | null
          mesocycle_id: string
          notes: string | null
          week_start: string
        }
        Insert: {
          id?: string
          intensity_target?: string | null
          mesocycle_id: string
          notes?: string | null
          week_start: string
        }
        Update: {
          id?: string
          intensity_target?: string | null
          mesocycle_id?: string
          notes?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "microcycles_mesocycle_id_fkey"
            columns: ["mesocycle_id"]
            isOneToOne: false
            referencedRelation: "mesocycles"
            referencedColumns: ["id"]
          },
        ]
      }
      objectives: {
        Row: {
          code: string
          id: number
          name: string
          order_index: number
          parent_code: string
        }
        Insert: {
          code: string
          id?: never
          name: string
          order_index?: number
          parent_code: string
        }
        Update: {
          code?: string
          id?: never
          name?: string
          order_index?: number
          parent_code?: string
        }
        Relationships: []
      }
      periodizations: {
        Row: {
          athlete_id: string
          created_at: string
          end_date: string
          event_date: string | null
          event_type: string | null
          id: string
          name: string
          notes: string | null
          start_date: string
          target_event: string | null
        }
        Insert: {
          athlete_id: string
          created_at?: string
          end_date: string
          event_date?: string | null
          event_type?: string | null
          id?: string
          name: string
          notes?: string | null
          start_date: string
          target_event?: string | null
        }
        Update: {
          athlete_id?: string
          created_at?: string
          end_date?: string
          event_date?: string | null
          event_type?: string | null
          id?: string
          name?: string
          notes?: string | null
          start_date?: string
          target_event?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "periodizations_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          role: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          role?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          role?: string
        }
        Relationships: []
      }
      training_phases: {
        Row: {
          code: string
          color_hex: string
          id: number
          name: string
          order_index: number
        }
        Insert: {
          code: string
          color_hex: string
          id?: never
          name: string
          order_index: number
        }
        Update: {
          code?: string
          color_hex?: string
          id?: never
          name?: string
          order_index?: number
        }
        Relationships: []
      }
      workout_assignments: {
        Row: {
          athlete_feedback: string | null
          created_at: string
          custom_description: string | null
          id: string
          microcycle_id: string
          scheduled_date: string
          scheduled_time: string | null
          status: string
          workout_id: number | null
        }
        Insert: {
          athlete_feedback?: string | null
          created_at?: string
          custom_description?: string | null
          id?: string
          microcycle_id: string
          scheduled_date: string
          scheduled_time?: string | null
          status?: string
          workout_id?: number | null
        }
        Update: {
          athlete_feedback?: string | null
          created_at?: string
          custom_description?: string | null
          id?: string
          microcycle_id?: string
          scheduled_date?: string
          scheduled_time?: string | null
          status?: string
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_assignments_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_blocks: {
        Row: {
          discipline_id: number
          id: number
          level_id: number
          notes: string | null
          objective_id: number
          target_duration_seconds: number | null
          target_volume_meters: number | null
          zone_id: number
        }
        Insert: {
          discipline_id: number
          id?: never
          level_id: number
          notes?: string | null
          objective_id: number
          target_duration_seconds?: number | null
          target_volume_meters?: number | null
          zone_id: number
        }
        Update: {
          discipline_id?: number
          id?: never
          level_id?: number
          notes?: string | null
          objective_id?: number
          target_duration_seconds?: number | null
          target_volume_meters?: number | null
          zone_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_blocks_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "athlete_levels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_objective_id_fkey"
            columns: ["objective_id"]
            isOneToOne: false
            referencedRelation: "objectives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      workouts: {
        Row: {
          block_id: number
          created_at: string
          description: string
          id: number
          variation_index: number
        }
        Insert: {
          block_id: number
          created_at?: string
          description: string
          id?: never
          variation_index: number
        }
        Update: {
          block_id?: number
          created_at?: string
          description?: string
          id?: never
          variation_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "workouts_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      zones: {
        Row: {
          code: string
          discipline_id: number
          id: number
          order_index: number
        }
        Insert: {
          code: string
          discipline_id: number
          id?: never
          order_index: number
        }
        Update: {
          code?: string
          discipline_id?: number
          id?: never
          order_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "zones_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      filter_workouts: {
        Args: {
          p_disc?: string[]
          p_limit?: number
          p_lvl?: number[]
          p_obj?: string[]
          p_offset?: number
          p_q?: string
          p_zone?: string[]
        }
        Returns: {
          block_id: number
          description: string
          disc_code: string
          disc_name: string
          disc_order: number
          id: number
          level_n: number
          notes: string
          obj_code: string
          obj_name: string
          obj_order: number
          target_duration_seconds: number
          target_volume_meters: number
          total_count: number
          variation_index: number
          zone_code: string
          zone_order: number
        }[]
      }
      workout_block_variation_count: {
        Args: { p_block_id: number }
        Returns: number
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

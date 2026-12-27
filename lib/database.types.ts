export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      actividad_clima: {
        Row: {
          actividad_id: string
          athlete_id: string
          clima: Json
          created_at: string
        }
        Insert: {
          actividad_id: string
          athlete_id: string
          clima: Json
          created_at?: string
        }
        Update: {
          actividad_id?: string
          athlete_id?: string
          clima?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "actividad_clima_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      actividad_trazas: {
        Row: {
          actividad_id: string
          athlete_id: string
          canales: Json
          created_at: string
          max_lat: number
          max_lon: number
          min_lat: number
          min_lon: number
          polilinea: string
          updated_at: string
          version: number
        }
        Insert: {
          actividad_id: string
          athlete_id: string
          canales: Json
          created_at?: string
          max_lat: number
          max_lon: number
          min_lat: number
          min_lon: number
          polilinea: string
          updated_at?: string
          version?: number
        }
        Update: {
          actividad_id?: string
          athlete_id?: string
          canales?: Json
          created_at?: string
          max_lat?: number
          max_lon?: number
          min_lat?: number
          min_lon?: number
          polilinea?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "actividad_trazas_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          surface: string
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          surface?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          surface?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          agent_id: string | null
          agent_name: string | null
          citations: Json | null
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          tool_calls: Json | null
        }
        Insert: {
          agent_id?: string | null
          agent_name?: string | null
          citations?: Json | null
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          tool_calls?: Json | null
        }
        Update: {
          agent_id?: string | null
          agent_name?: string | null
          citations?: Json | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          tool_calls?: Json | null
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
      ai_usage: {
        Row: {
          audio_duration_ms: number | null
          cached_input_tokens: number | null
          completion_tokens: number | null
          conversation_id: string | null
          cost_sonnet_usd: number | null
          cost_usd: number | null
          created_at: string
          id: string
          kind: string
          metadata: Json | null
          model: string
          prompt_tokens: number | null
          task: string | null
          tool: string | null
          total_tokens: number | null
          user_id: string
        }
        Insert: {
          audio_duration_ms?: number | null
          cached_input_tokens?: number | null
          completion_tokens?: number | null
          conversation_id?: string | null
          cost_sonnet_usd?: number | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          kind: string
          metadata?: Json | null
          model: string
          prompt_tokens?: number | null
          task?: string | null
          tool?: string | null
          total_tokens?: number | null
          user_id: string
        }
        Update: {
          audio_duration_ms?: number | null
          cached_input_tokens?: number | null
          completion_tokens?: number | null
          conversation_id?: string | null
          cost_sonnet_usd?: number | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          kind?: string
          metadata?: Json | null
          model?: string
          prompt_tokens?: number | null
          task?: string | null
          tool?: string | null
          total_tokens?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_voice_transcripts: {
        Row: {
          conversation_id: string | null
          created_at: string
          duration_ms: number | null
          id: string
          text: string
          user_id: string
        }
        Insert: {
          conversation_id?: string | null
          created_at?: string
          duration_ms?: number | null
          id?: string
          text: string
          user_id: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          duration_ms?: number | null
          id?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_voice_transcripts_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_workout_proposals: {
        Row: {
          assignment_id: string | null
          batch_id: string | null
          conversation_id: string | null
          created_at: string
          decided_at: string | null
          id: string
          microcycle_id: string
          proposed_workout_meta: Json | null
          proposed_workout_structure: Json | null
          rationale: string | null
          scheduled_date: string
          scheduled_time: string | null
          session_id: string | null
          status: string
          user_id: string
          workout_id: number | null
        }
        Insert: {
          assignment_id?: string | null
          batch_id?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          microcycle_id: string
          proposed_workout_meta?: Json | null
          proposed_workout_structure?: Json | null
          rationale?: string | null
          scheduled_date: string
          scheduled_time?: string | null
          session_id?: string | null
          status?: string
          user_id: string
          workout_id?: number | null
        }
        Update: {
          assignment_id?: string | null
          batch_id?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          microcycle_id?: string
          proposed_workout_meta?: Json | null
          proposed_workout_structure?: Json | null
          rationale?: string | null
          scheduled_date?: string
          scheduled_time?: string | null
          session_id?: string | null
          status?: string
          user_id?: string
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_workout_proposals_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_workout_proposals_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_workout_proposals_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_workout_proposals_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_workout_proposals_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      alta_invitaciones: {
        Row: {
          athlete_id: string | null
          caduca_en: string
          coach_id: string
          codigo: string
          creada_en: string
          grupo_id: string | null
          id: string
          padre_id: string | null
          para: string | null
          revocada_en: string | null
          tipo: string
          usada_en: string | null
          usos: number
          usos_maximos: number | null
        }
        Insert: {
          athlete_id?: string | null
          caduca_en?: string
          coach_id?: string
          codigo?: string
          creada_en?: string
          grupo_id?: string | null
          id?: string
          padre_id?: string | null
          para?: string | null
          revocada_en?: string | null
          tipo?: string
          usada_en?: string | null
          usos?: number
          usos_maximos?: number | null
        }
        Update: {
          athlete_id?: string | null
          caduca_en?: string
          coach_id?: string
          codigo?: string
          creada_en?: string
          grupo_id?: string | null
          id?: string
          padre_id?: string | null
          para?: string | null
          revocada_en?: string | null
          tipo?: string
          usada_en?: string | null
          usos?: number
          usos_maximos?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "alta_invitaciones_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alta_invitaciones_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alta_invitaciones_padre_id_fkey"
            columns: ["padre_id"]
            isOneToOne: false
            referencedRelation: "alta_invitaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      altas_pendientes: {
        Row: {
          actualizada_en: string
          athlete_id: string | null
          coach_id: string
          consentimiento_salud: boolean
          consentimiento_salud_en: string
          consentimiento_version: string | null
          creada_en: string
          datos: Json
          datos_borrados_en: string | null
          estado: string
          id: string
          invitacion_id: string
          reabierta: boolean
          reservada_en: string | null
          resuelta_en: string | null
          tutor_nombre: string | null
        }
        Insert: {
          actualizada_en?: string
          athlete_id?: string | null
          coach_id: string
          consentimiento_salud: boolean
          consentimiento_salud_en: string
          consentimiento_version?: string | null
          creada_en?: string
          datos: Json
          datos_borrados_en?: string | null
          estado?: string
          id?: string
          invitacion_id: string
          reabierta?: boolean
          reservada_en?: string | null
          resuelta_en?: string | null
          tutor_nombre?: string | null
        }
        Update: {
          actualizada_en?: string
          athlete_id?: string | null
          coach_id?: string
          consentimiento_salud?: boolean
          consentimiento_salud_en?: string
          consentimiento_version?: string | null
          creada_en?: string
          datos?: Json
          datos_borrados_en?: string | null
          estado?: string
          id?: string
          invitacion_id?: string
          reabierta?: boolean
          reservada_en?: string | null
          resuelta_en?: string | null
          tutor_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "altas_pendientes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "altas_pendientes_invitacion_id_fkey"
            columns: ["invitacion_id"]
            isOneToOne: true
            referencedRelation: "alta_invitaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_coach_notes: {
        Row: {
          athlete_id: string
          created_at: string
          notes: string
          updated_at: string
        }
        Insert: {
          athlete_id: string
          created_at?: string
          notes: string
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          notes?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_coach_notes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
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
          years_experience: number | null
        }
        Insert: {
          athlete_id: string
          discipline_id: number
          level_id: number
          updated_at?: string
          years_experience?: number | null
        }
        Update: {
          athlete_id?: string
          discipline_id?: number
          level_id?: number
          updated_at?: string
          years_experience?: number | null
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
      athlete_family_progress: {
        Row: {
          athlete_id: string
          created_at: string
          current_level: number
          family_id: string
          id: string
          inferred: boolean
          last_assigned_at: string | null
          last_microcycle_id: string | null
          updated_at: string
        }
        Insert: {
          athlete_id: string
          created_at?: string
          current_level: number
          family_id: string
          id?: string
          inferred?: boolean
          last_assigned_at?: string | null
          last_microcycle_id?: string | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          current_level?: number
          family_id?: string
          id?: string
          inferred?: boolean
          last_assigned_at?: string | null
          last_microcycle_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_family_progress_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_family_progress_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "workout_families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_family_progress_last_microcycle_id_fkey"
            columns: ["last_microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_field_history: {
        Row: {
          athlete_id: string
          field_name: string
          id: number
          new_value: Json
          old_value: Json | null
          updated_at: string
          updated_by: string
          updated_by_role: string
        }
        Insert: {
          athlete_id: string
          field_name: string
          id?: number
          new_value: Json
          old_value?: Json | null
          updated_at?: string
          updated_by: string
          updated_by_role: string
        }
        Update: {
          athlete_id?: string
          field_name?: string
          id?: number
          new_value?: Json
          old_value?: Json | null
          updated_at?: string
          updated_by?: string
          updated_by_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_field_history_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_goal_events: {
        Row: {
          athlete_id: string | null
          carrera_id: string
          created_at: string
          created_by: string | null
          dias_afinamiento: number | null
          dias_transicion: number | null
          distance: string | null
          event_date: string
          group_id: string | null
          id: string
          name: string
          notes: string | null
          participa: boolean
          periodization_id: string | null
          priority: string
          sport: string | null
          target_ctl: number | null
          tipo_transicion: string | null
          tsb_target_race_day: number
          updated_at: string
        }
        Insert: {
          athlete_id?: string | null
          carrera_id: string
          created_at?: string
          created_by?: string | null
          dias_afinamiento?: number | null
          dias_transicion?: number | null
          distance?: string | null
          event_date: string
          group_id?: string | null
          id?: string
          name: string
          notes?: string | null
          participa?: boolean
          periodization_id?: string | null
          priority: string
          sport?: string | null
          target_ctl?: number | null
          tipo_transicion?: string | null
          tsb_target_race_day?: number
          updated_at?: string
        }
        Update: {
          athlete_id?: string | null
          carrera_id?: string
          created_at?: string
          created_by?: string | null
          dias_afinamiento?: number | null
          dias_transicion?: number | null
          distance?: string | null
          event_date?: string
          group_id?: string | null
          id?: string
          name?: string
          notes?: string | null
          participa?: boolean
          periodization_id?: string | null
          priority?: string
          sport?: string | null
          target_ctl?: number | null
          tipo_transicion?: string | null
          tsb_target_race_day?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_goal_events_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_goal_events_carrera_id_fkey"
            columns: ["carrera_id"]
            isOneToOne: false
            referencedRelation: "carreras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_goal_events_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_goal_events_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_group_members: {
        Row: {
          added_at: string
          athlete_id: string
          ciclo_propio: boolean
          dias_horas_propios: boolean
          group_id: string
          objetivos_propios: boolean
        }
        Insert: {
          added_at?: string
          athlete_id: string
          ciclo_propio?: boolean
          dias_horas_propios?: boolean
          group_id: string
          objetivos_propios?: boolean
        }
        Update: {
          added_at?: string
          athlete_id?: string
          ciclo_propio?: boolean
          dias_horas_propios?: boolean
          group_id?: string
          objetivos_propios?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "athlete_group_members_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_groups: {
        Row: {
          available_days: number[] | null
          coach_id: string
          color: string
          created_at: string
          id: string
          max_weekly_hours: number | null
          meta_semanal_pct: number | null
          min_weekly_hours: number | null
          name: string
          pool_length_m: number | null
          recovery_cycle_weeks: number | null
          tecnica_natacion: Json | null
          updated_at: string
          weekly_hours_target: number | null
        }
        Insert: {
          available_days?: number[] | null
          coach_id?: string
          color?: string
          created_at?: string
          id?: string
          max_weekly_hours?: number | null
          meta_semanal_pct?: number | null
          min_weekly_hours?: number | null
          name: string
          pool_length_m?: number | null
          recovery_cycle_weeks?: number | null
          tecnica_natacion?: Json | null
          updated_at?: string
          weekly_hours_target?: number | null
        }
        Update: {
          available_days?: number[] | null
          coach_id?: string
          color?: string
          created_at?: string
          id?: string
          max_weekly_hours?: number | null
          meta_semanal_pct?: number | null
          min_weekly_hours?: number | null
          name?: string
          pool_length_m?: number | null
          recovery_cycle_weeks?: number | null
          tecnica_natacion?: Json | null
          updated_at?: string
          weekly_hours_target?: number | null
        }
        Relationships: []
      }
      athlete_injuries: {
        Row: {
          alta_prevista: string | null
          athlete_id: string
          body_zone: string
          created_at: string
          etapa_actual_id: string | null
          id: string
          inicio: string | null
          nota_para_atleta: string | null
          notes: string | null
          objetivo_gestion: string | null
          recuperacion_pedida_en: string | null
          recuperacion_rechazada_en: string | null
          resolved_on: string | null
          severity: string | null
          side: string | null
          source: string
          started_on: string | null
          status: string
          tejido: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          alta_prevista?: string | null
          athlete_id: string
          body_zone: string
          created_at?: string
          etapa_actual_id?: string | null
          id?: string
          inicio?: string | null
          nota_para_atleta?: string | null
          notes?: string | null
          objetivo_gestion?: string | null
          recuperacion_pedida_en?: string | null
          recuperacion_rechazada_en?: string | null
          resolved_on?: string | null
          severity?: string | null
          side?: string | null
          source?: string
          started_on?: string | null
          status?: string
          tejido?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          alta_prevista?: string | null
          athlete_id?: string
          body_zone?: string
          created_at?: string
          etapa_actual_id?: string | null
          id?: string
          inicio?: string | null
          nota_para_atleta?: string | null
          notes?: string | null
          objetivo_gestion?: string | null
          recuperacion_pedida_en?: string | null
          recuperacion_rechazada_en?: string | null
          resolved_on?: string | null
          severity?: string | null
          side?: string | null
          source?: string
          started_on?: string | null
          status?: string
          tejido?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_injuries_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_injuries_etapa_actual_fk"
            columns: ["etapa_actual_id"]
            isOneToOne: false
            referencedRelation: "injury_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_levels: {
        Row: {
          id: number
          n: number
        }
        Insert: {
          id?: never
          n: number
        }
        Update: {
          id?: never
          n?: number
        }
        Relationships: []
      }
      athlete_physiology: {
        Row: {
          athlete_id: string
          css_swim_s_per_100m: number | null
          ftp_watts: number | null
          max_hr: number | null
          threshold_hr: number | null
          threshold_pace_s_per_km: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          athlete_id: string
          css_swim_s_per_100m?: number | null
          ftp_watts?: number | null
          max_hr?: number | null
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          athlete_id?: string
          css_swim_s_per_100m?: number | null
          ftp_watts?: number | null
          max_hr?: number | null
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "athlete_physiology_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_physiology_history: {
        Row: {
          athlete_id: string
          created_at: string
          css_swim_s_per_100m: number | null
          ftp_watts: number | null
          max_hr: number | null
          threshold_hr: number | null
          threshold_pace_s_per_km: number | null
          valid_from: string
        }
        Insert: {
          athlete_id: string
          created_at?: string
          css_swim_s_per_100m?: number | null
          ftp_watts?: number | null
          max_hr?: number | null
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          valid_from: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          css_swim_s_per_100m?: number | null
          ftp_watts?: number | null
          max_hr?: number | null
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_physiology_history_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_physiology_temporadas: {
        Row: {
          athlete_id: string
          calculado_el: string
          corregidos: string[]
          css_swim_s_per_100m: number | null
          desde: string
          ftp_watts: number | null
          hasta: string
          max_hr: number | null
          respaldo: Json
          threshold_hr: number | null
          threshold_pace_s_per_km: number | null
          updated_at: string
        }
        Insert: {
          athlete_id: string
          calculado_el?: string
          corregidos?: string[]
          css_swim_s_per_100m?: number | null
          desde: string
          ftp_watts?: number | null
          hasta: string
          max_hr?: number | null
          respaldo?: Json
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          calculado_el?: string
          corregidos?: string[]
          css_swim_s_per_100m?: number | null
          desde?: string
          ftp_watts?: number | null
          hasta?: string
          max_hr?: number | null
          respaldo?: Json
          threshold_hr?: number | null
          threshold_pace_s_per_km?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_physiology_temporadas_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_threshold_proposals: {
        Row: {
          athlete_id: string
          discipline_id: number
          proposed_at: string
          proposed_cycling_decimal: number | null
          proposed_pace_seconds: number | null
          resolved_at: string | null
          resolved_by: string | null
          source: string
          status: string
        }
        Insert: {
          athlete_id: string
          discipline_id: number
          proposed_at?: string
          proposed_cycling_decimal?: number | null
          proposed_pace_seconds?: number | null
          resolved_at?: string | null
          resolved_by?: string | null
          source?: string
          status?: string
        }
        Update: {
          athlete_id?: string
          discipline_id?: number
          proposed_at?: string
          proposed_cycling_decimal?: number | null
          proposed_pace_seconds?: number | null
          resolved_at?: string | null
          resolved_by?: string | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_threshold_proposals_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_threshold_proposals_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_thresholds: {
        Row: {
          athlete_id: string
          discipline_id: number
          notes: string | null
          threshold_cycling_decimal: number | null
          threshold_pace_seconds: number | null
          updated_at: string
        }
        Insert: {
          athlete_id: string
          discipline_id: number
          notes?: string | null
          threshold_cycling_decimal?: number | null
          threshold_pace_seconds?: number | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          discipline_id?: number
          notes?: string | null
          threshold_cycling_decimal?: number | null
          threshold_pace_seconds?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_thresholds_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_thresholds_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_zone_overrides: {
        Row: {
          athlete_id: string
          discipline_id: number
          high_value: number | null
          low_value: number | null
          updated_at: string
          zone_code: string
        }
        Insert: {
          athlete_id: string
          discipline_id: number
          high_value?: number | null
          low_value?: number | null
          updated_at?: string
          zone_code: string
        }
        Update: {
          athlete_id?: string
          discipline_id?: number
          high_value?: number | null
          low_value?: number | null
          updated_at?: string
          zone_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_zone_overrides_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_zone_overrides_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
        ]
      }
      athletes: {
        Row: {
          available_days: number[] | null
          birthdate: string | null
          body_weight_kg: number | null
          coach_id: string
          coach_notes: string | null
          created_at: string
          email: string | null
          equipment_profile: Json | null
          first_name: string
          gender: string | null
          id: string
          inactivo_desde: string | null
          includes_gym: boolean
          intervals_icu_athlete_id: string | null
          is_active: boolean
          is_test: boolean
          last_name: string
          max_weekly_hours: number | null
          menstrual_cycle_tracking: boolean
          min_weekly_hours: number | null
          modality: string
          performance_limiter_bike: string | null
          performance_limiter_run: string | null
          performance_limiter_swim: string | null
          photo_path: string | null
          pool_length_m: number | null
          recovery_cycle_weeks: number | null
          tecnica_natacion: Json | null
          user_id: string | null
          weekly_hours_target: number | null
        }
        Insert: {
          available_days?: number[] | null
          birthdate?: string | null
          body_weight_kg?: number | null
          coach_id: string
          coach_notes?: string | null
          created_at?: string
          email?: string | null
          equipment_profile?: Json | null
          first_name: string
          gender?: string | null
          id?: string
          inactivo_desde?: string | null
          includes_gym?: boolean
          intervals_icu_athlete_id?: string | null
          is_active?: boolean
          is_test?: boolean
          last_name: string
          max_weekly_hours?: number | null
          menstrual_cycle_tracking?: boolean
          min_weekly_hours?: number | null
          modality?: string
          performance_limiter_bike?: string | null
          performance_limiter_run?: string | null
          performance_limiter_swim?: string | null
          photo_path?: string | null
          pool_length_m?: number | null
          recovery_cycle_weeks?: number | null
          tecnica_natacion?: Json | null
          user_id?: string | null
          weekly_hours_target?: number | null
        }
        Update: {
          available_days?: number[] | null
          birthdate?: string | null
          body_weight_kg?: number | null
          coach_id?: string
          coach_notes?: string | null
          created_at?: string
          email?: string | null
          equipment_profile?: Json | null
          first_name?: string
          gender?: string | null
          id?: string
          inactivo_desde?: string | null
          includes_gym?: boolean
          intervals_icu_athlete_id?: string | null
          is_active?: boolean
          is_test?: boolean
          last_name?: string
          max_weekly_hours?: number | null
          menstrual_cycle_tracking?: boolean
          min_weekly_hours?: number | null
          modality?: string
          performance_limiter_bike?: string | null
          performance_limiter_run?: string | null
          performance_limiter_swim?: string | null
          photo_path?: string | null
          pool_length_m?: number | null
          recovery_cycle_weeks?: number | null
          tecnica_natacion?: Json | null
          user_id?: string | null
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
      carreras: {
        Row: {
          alta: string
          alta_detalle: string | null
          categorias: string[]
          coach_id: string
          created_at: string
          created_by: string | null
          deporte: string | null
          dias_afinamiento: number | null
          dias_transicion: number | null
          distancia: string | null
          distancia_oficial: string | null
          enlace: string | null
          fecha: string
          fecha_fin: string | null
          fuente: string | null
          id: string
          lugar: string | null
          nombre: string
          notas: string | null
          por_equipos: boolean
          tipo_transicion: string | null
          updated_at: string
        }
        Insert: {
          alta?: string
          alta_detalle?: string | null
          categorias?: string[]
          coach_id: string
          created_at?: string
          created_by?: string | null
          deporte?: string | null
          dias_afinamiento?: number | null
          dias_transicion?: number | null
          distancia?: string | null
          distancia_oficial?: string | null
          enlace?: string | null
          fecha: string
          fecha_fin?: string | null
          fuente?: string | null
          id?: string
          lugar?: string | null
          nombre: string
          notas?: string | null
          por_equipos?: boolean
          tipo_transicion?: string | null
          updated_at?: string
        }
        Update: {
          alta?: string
          alta_detalle?: string | null
          categorias?: string[]
          coach_id?: string
          created_at?: string
          created_by?: string | null
          deporte?: string | null
          dias_afinamiento?: number | null
          dias_transicion?: number | null
          distancia?: string | null
          distancia_oficial?: string | null
          enlace?: string | null
          fecha?: string
          fecha_fin?: string | null
          fuente?: string | null
          id?: string
          lugar?: string | null
          nombre?: string
          notas?: string | null
          por_equipos?: boolean
          tipo_transicion?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      cell_progression_steps: {
        Row: {
          created_at: string
          id: number
          level_id: number | null
          notacion_al_guardar: string | null
          orden: number
          progression_id: string
          workout_id: number | null
        }
        Insert: {
          created_at?: string
          id?: never
          level_id?: number | null
          notacion_al_guardar?: string | null
          orden: number
          progression_id: string
          workout_id?: number | null
        }
        Update: {
          created_at?: string
          id?: never
          level_id?: number | null
          notacion_al_guardar?: string | null
          orden?: number
          progression_id?: string
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cell_progression_steps_progression_id_fkey"
            columns: ["progression_id"]
            isOneToOne: false
            referencedRelation: "cell_progressions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_progression_steps_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      cell_progressions: {
        Row: {
          created_at: string
          created_by: string | null
          discipline_id: number
          id: string
          nombre: string
          notas: string | null
          objective_id: number
          updated_at: string
          zone_id: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          discipline_id: number
          id?: string
          nombre: string
          notas?: string | null
          objective_id: number
          updated_at?: string
          zone_id: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          discipline_id?: number
          id?: string
          nombre?: string
          notas?: string | null
          objective_id?: number
          updated_at?: string
          zone_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "cell_progressions_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_progressions_objective_id_fkey"
            columns: ["objective_id"]
            isOneToOne: false
            referencedRelation: "objectives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_progressions_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_athlete_messages: {
        Row: {
          assignment_id: string | null
          athlete_id: string
          attachment_bytes: number | null
          attachment_duration_s: number | null
          attachment_kind: string | null
          attachment_mime: string | null
          attachment_path: string | null
          body: string
          broadcast_id: string | null
          created_at: string
          id: string
          read_at: string | null
          sender_role: string
          sender_user_id: string | null
        }
        Insert: {
          assignment_id?: string | null
          athlete_id: string
          attachment_bytes?: number | null
          attachment_duration_s?: number | null
          attachment_kind?: string | null
          attachment_mime?: string | null
          attachment_path?: string | null
          body: string
          broadcast_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          sender_role: string
          sender_user_id?: string | null
        }
        Update: {
          assignment_id?: string | null
          athlete_id?: string
          attachment_bytes?: number | null
          attachment_duration_s?: number | null
          attachment_kind?: string | null
          attachment_mime?: string | null
          attachment_path?: string | null
          body?: string
          broadcast_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          sender_role?: string
          sender_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coach_athlete_messages_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_athlete_messages_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_dial_overrides: {
        Row: {
          dial_name: string
          id: string
          plan_id: string
          updated_at: string
          value: number
        }
        Insert: {
          dial_name: string
          id?: string
          plan_id: string
          updated_at?: string
          value: number
        }
        Update: {
          dial_name?: string
          id?: string
          plan_id?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "coach_dial_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_week_pattern: {
        Row: {
          coach_id: string
          created_at: string
          day_of_week: number
          discipline_id: number
          id: string
          slot_kind: string
        }
        Insert: {
          coach_id: string
          created_at?: string
          day_of_week: number
          discipline_id: number
          id?: string
          slot_kind: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          day_of_week?: number
          discipline_id?: number
          id?: string
          slot_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_week_pattern_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
        ]
      }
      corpus_identidad: {
        Row: {
          athlete_id: string
          created_at: string
          perfil_id: string
        }
        Insert: {
          athlete_id: string
          created_at?: string
          perfil_id: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          perfil_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "corpus_identidad_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "corpus_identidad_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: true
            referencedRelation: "corpus_perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      corpus_perfiles: {
        Row: {
          coach_id: string
          created_at: string
          id: string
        }
        Insert: {
          coach_id?: string
          created_at?: string
          id?: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      corpus_sesiones: {
        Row: {
          created_at: string
          descripcion: string
          distancia_planificada_m: number | null
          duracion_planificada_h: number | null
          huella: string
          id: string
          importacion_id: string
          perfil_id: string
          tipo: string
          titulo: string
          workout_day: string
        }
        Insert: {
          created_at?: string
          descripcion?: string
          distancia_planificada_m?: number | null
          duracion_planificada_h?: number | null
          huella: string
          id?: string
          importacion_id: string
          perfil_id: string
          tipo: string
          titulo?: string
          workout_day: string
        }
        Update: {
          created_at?: string
          descripcion?: string
          distancia_planificada_m?: number | null
          duracion_planificada_h?: number | null
          huella?: string
          id?: string
          importacion_id?: string
          perfil_id?: string
          tipo?: string
          titulo?: string
          workout_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "corpus_sesiones_importacion_id_fkey"
            columns: ["importacion_id"]
            isOneToOne: false
            referencedRelation: "tp_importaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "corpus_sesiones_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "corpus_perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      corpus_temporadas: {
        Row: {
          coste_usd: number | null
          created_at: string
          desde: string
          error_mensaje: string | null
          estado: string
          generado_at: string | null
          hasta: string
          id: string
          modelo: string | null
          perfil_entonces: Json
          perfil_id: string
          resumen: Json | null
          veredicto: string
          veredicto_at: string | null
          veredicto_texto: string | null
        }
        Insert: {
          coste_usd?: number | null
          created_at?: string
          desde: string
          error_mensaje?: string | null
          estado?: string
          generado_at?: string | null
          hasta: string
          id?: string
          modelo?: string | null
          perfil_entonces?: Json
          perfil_id: string
          resumen?: Json | null
          veredicto?: string
          veredicto_at?: string | null
          veredicto_texto?: string | null
        }
        Update: {
          coste_usd?: number | null
          created_at?: string
          desde?: string
          error_mensaje?: string | null
          estado?: string
          generado_at?: string | null
          hasta?: string
          id?: string
          modelo?: string | null
          perfil_entonces?: Json
          perfil_id?: string
          resumen?: Json | null
          veredicto?: string
          veredicto_at?: string | null
          veredicto_texto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "corpus_temporadas_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "corpus_perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplines: {
        Row: {
          code: string
          id: number
          name: string
          order_index: number
        }
        Insert: {
          code: string
          id?: never
          name: string
          order_index?: number
        }
        Update: {
          code?: string
          id?: never
          name?: string
          order_index?: number
        }
        Relationships: []
      }
      group_plan_applications: {
        Row: {
          creado_en: string
          creado_por: string | null
          deshecho_en: string | null
          id: string
          lotes: Json
          periodization_id: string
          resumen: Json
          version: number
        }
        Insert: {
          creado_en?: string
          creado_por?: string | null
          deshecho_en?: string | null
          id?: string
          lotes?: Json
          periodization_id: string
          resumen?: Json
          version: number
        }
        Update: {
          creado_en?: string
          creado_por?: string | null
          deshecho_en?: string | null
          id?: string
          lotes?: Json
          periodization_id?: string
          resumen?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "group_plan_applications_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      group_plan_slots: {
        Row: {
          borrado_en: string | null
          carrera_id: string | null
          created_at: string
          day_of_week: number
          discipline: string
          distancia_pedida_m: number | null
          duracion_pedida_s: number | null
          family_id: string | null
          fijado: boolean
          id: string
          marco_editado: Json | null
          microcycle_id: string
          nivel_ref: number | null
          notas: string | null
          orden: number
          peldano: number | null
          periodization_id: string
          revision: number
          scheduled_time: string | null
          tipo_sesion: string | null
          titulo: string | null
          updated_at: string
          workout_id: number | null
          zone: string | null
        }
        Insert: {
          borrado_en?: string | null
          carrera_id?: string | null
          created_at?: string
          day_of_week: number
          discipline: string
          distancia_pedida_m?: number | null
          duracion_pedida_s?: number | null
          family_id?: string | null
          fijado?: boolean
          id?: string
          marco_editado?: Json | null
          microcycle_id: string
          nivel_ref?: number | null
          notas?: string | null
          orden?: number
          peldano?: number | null
          periodization_id: string
          revision?: number
          scheduled_time?: string | null
          tipo_sesion?: string | null
          titulo?: string | null
          updated_at?: string
          workout_id?: number | null
          zone?: string | null
        }
        Update: {
          borrado_en?: string | null
          carrera_id?: string | null
          created_at?: string
          day_of_week?: number
          discipline?: string
          distancia_pedida_m?: number | null
          duracion_pedida_s?: number | null
          family_id?: string | null
          fijado?: boolean
          id?: string
          marco_editado?: Json | null
          microcycle_id?: string
          nivel_ref?: number | null
          notas?: string | null
          orden?: number
          peldano?: number | null
          periodization_id?: string
          revision?: number
          scheduled_time?: string | null
          tipo_sesion?: string | null
          titulo?: string | null
          updated_at?: string
          workout_id?: number | null
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_plan_slots_carrera_id_fkey"
            columns: ["carrera_id"]
            isOneToOne: false
            referencedRelation: "carreras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_plan_slots_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_plan_slots_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_plan_slots_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      group_slot_overrides: {
        Row: {
          actualizado_en: string
          antes: Json
          assignment_id: string | null
          athlete_id: string
          creado_en: string
          creado_por: string | null
          despues: Json | null
          id: string
          revision_vista: number
          slot_id: string
          tipo: string
        }
        Insert: {
          actualizado_en?: string
          antes?: Json
          assignment_id?: string | null
          athlete_id: string
          creado_en?: string
          creado_por?: string | null
          despues?: Json | null
          id?: string
          revision_vista?: number
          slot_id: string
          tipo: string
        }
        Update: {
          actualizado_en?: string
          antes?: Json
          assignment_id?: string | null
          athlete_id?: string
          creado_en?: string
          creado_por?: string | null
          despues?: Json | null
          id?: string
          revision_vista?: number
          slot_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_slot_overrides_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_slot_overrides_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "group_plan_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_aplausos: {
        Row: {
          autor_athlete_id: string
          creado_en: string
          dueno_athlete_id: string
          group_id: string
          item_id: string
          item_tipo: string
        }
        Insert: {
          autor_athlete_id: string
          creado_en?: string
          dueno_athlete_id: string
          group_id: string
          item_id: string
          item_tipo: string
        }
        Update: {
          autor_athlete_id?: string
          creado_en?: string
          dueno_athlete_id?: string
          group_id?: string
          item_id?: string
          item_tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_aplausos_autor_athlete_id_fkey"
            columns: ["autor_athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_aplausos_dueno_athlete_id_fkey"
            columns: ["dueno_athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_aplausos_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_avisos_enviados: {
        Row: {
          autor_user_id: string | null
          destinatario_athlete_id: string
          enviado_en: string
          id: string
          item_id: string | null
          item_tipo: string | null
          motivo: string
        }
        Insert: {
          autor_user_id?: string | null
          destinatario_athlete_id: string
          enviado_en?: string
          id?: string
          item_id?: string | null
          item_tipo?: string | null
          motivo: string
        }
        Update: {
          autor_user_id?: string | null
          destinatario_athlete_id?: string
          enviado_en?: string
          id?: string
          item_id?: string | null
          item_tipo?: string | null
          motivo?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_avisos_enviados_destinatario_athlete_id_fkey"
            columns: ["destinatario_athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_comentarios: {
        Row: {
          autor_athlete_id: string | null
          autor_user_id: string
          borrado_en: string | null
          borrado_por: string | null
          creado_en: string
          cuerpo: string
          dueno_athlete_id: string
          group_id: string
          id: string
          item_id: string
          item_tipo: string
        }
        Insert: {
          autor_athlete_id?: string | null
          autor_user_id: string
          borrado_en?: string | null
          borrado_por?: string | null
          creado_en?: string
          cuerpo: string
          dueno_athlete_id: string
          group_id: string
          id?: string
          item_id: string
          item_tipo: string
        }
        Update: {
          autor_athlete_id?: string | null
          autor_user_id?: string
          borrado_en?: string | null
          borrado_por?: string | null
          creado_en?: string
          cuerpo?: string
          dueno_athlete_id?: string
          group_id?: string
          id?: string
          item_id?: string
          item_tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_comentarios_autor_athlete_id_fkey"
            columns: ["autor_athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_comentarios_dueno_athlete_id_fkey"
            columns: ["dueno_athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_comentarios_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_consentimientos_historial: {
        Row: {
          athlete_id: string
          cambiado_en: string
          comparte_entrenos: boolean
          comparte_insignias: boolean
          consentimiento_version: string | null
          en_rankings: boolean
          id: string
        }
        Insert: {
          athlete_id: string
          cambiado_en?: string
          comparte_entrenos: boolean
          comparte_insignias: boolean
          consentimiento_version?: string | null
          en_rankings: boolean
          id?: string
        }
        Update: {
          athlete_id?: string
          cambiado_en?: string
          comparte_entrenos?: boolean
          comparte_insignias?: boolean
          consentimiento_version?: string | null
          en_rankings?: boolean
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_consentimientos_historial_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_insignias: {
        Row: {
          athlete_id: string
          clave: string
          detalle: Json
          ganada_en: string
          id: string
          periodo: string
        }
        Insert: {
          athlete_id: string
          clave: string
          detalle?: Json
          ganada_en?: string
          id?: string
          periodo: string
        }
        Update: {
          athlete_id?: string
          clave?: string
          detalle?: Json
          ganada_en?: string
          id?: string
          periodo?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_insignias_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_social_ajustes: {
        Row: {
          actualizado_en: string
          athlete_id: string
          comparte_entrenos: boolean
          comparte_insignias: boolean
          consentido_en: string | null
          consentimiento_version: string | null
          en_rankings: boolean
        }
        Insert: {
          actualizado_en?: string
          athlete_id: string
          comparte_entrenos?: boolean
          comparte_insignias?: boolean
          consentido_en?: string | null
          consentimiento_version?: string | null
          en_rankings?: boolean
        }
        Update: {
          actualizado_en?: string
          athlete_id?: string
          comparte_entrenos?: boolean
          comparte_insignias?: boolean
          consentido_en?: string | null
          consentimiento_version?: string | null
          en_rankings?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "grupo_social_ajustes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_tablon: {
        Row: {
          adjunto_bytes: number | null
          adjunto_mime: string | null
          adjunto_path: string | null
          coach_id: string
          creado_en: string
          cuerpo: string
          fijado: boolean
          group_id: string
          id: string
        }
        Insert: {
          adjunto_bytes?: number | null
          adjunto_mime?: string | null
          adjunto_path?: string | null
          coach_id: string
          creado_en?: string
          cuerpo?: string
          fijado?: boolean
          group_id: string
          id?: string
        }
        Update: {
          adjunto_bytes?: number | null
          adjunto_mime?: string | null
          adjunto_path?: string | null
          coach_id?: string
          creado_en?: string
          cuerpo?: string
          fijado?: boolean
          group_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_tablon_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      injury_adjustments: {
        Row: {
          accion: string
          antes: Json | null
          application_id: string | null
          assignment_id: string | null
          athlete_id: string
          decidido_en: string
          decidido_por: string | null
          despues: Json | null
          id: string
          injury_id: string
          override_id: string | null
          porque: string
          revertido_en: string | null
          slot_id: string | null
          stage_id: string | null
        }
        Insert: {
          accion: string
          antes?: Json | null
          application_id?: string | null
          assignment_id?: string | null
          athlete_id: string
          decidido_en?: string
          decidido_por?: string | null
          despues?: Json | null
          id?: string
          injury_id: string
          override_id?: string | null
          porque: string
          revertido_en?: string | null
          slot_id?: string | null
          stage_id?: string | null
        }
        Update: {
          accion?: string
          antes?: Json | null
          application_id?: string | null
          assignment_id?: string | null
          athlete_id?: string
          decidido_en?: string
          decidido_por?: string | null
          despues?: Json | null
          id?: string
          injury_id?: string
          override_id?: string | null
          porque?: string
          revertido_en?: string | null
          slot_id?: string | null
          stage_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "injury_adjustments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "group_plan_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_adjustments_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_adjustments_injury_fk"
            columns: ["injury_id", "athlete_id"]
            isOneToOne: false
            referencedRelation: "athlete_injuries"
            referencedColumns: ["id", "athlete_id"]
          },
          {
            foreignKeyName: "injury_adjustments_override_id_fkey"
            columns: ["override_id"]
            isOneToOne: false
            referencedRelation: "group_slot_overrides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_adjustments_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "group_plan_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_adjustments_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "injury_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      injury_race_decisions: {
        Row: {
          antes: Json | null
          athlete_id: string
          carrera_id: string
          decidido_en: string
          decidido_por: string | null
          decision: string
          injury_id: string
          nota: string | null
        }
        Insert: {
          antes?: Json | null
          athlete_id: string
          carrera_id: string
          decidido_en?: string
          decidido_por?: string | null
          decision?: string
          injury_id: string
          nota?: string | null
        }
        Update: {
          antes?: Json | null
          athlete_id?: string
          carrera_id?: string
          decidido_en?: string
          decidido_por?: string | null
          decision?: string
          injury_id?: string
          nota?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "injury_race_decisions_carrera_id_fkey"
            columns: ["carrera_id"]
            isOneToOne: false
            referencedRelation: "carreras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_race_decisions_injury_fk"
            columns: ["injury_id", "athlete_id"]
            isOneToOne: false
            referencedRelation: "athlete_injuries"
            referencedColumns: ["id", "athlete_id"]
          },
        ]
      }
      injury_reports: {
        Row: {
          assignment_id: string | null
          athlete_id: string
          como_siempre: boolean | null
          created_at: string
          dolor: number | null
          fecha: string
          id: string
          injury_id: string | null
          nota: string | null
          tipo: string
          updated_at: string
          visto_en: string | null
        }
        Insert: {
          assignment_id?: string | null
          athlete_id: string
          como_siempre?: boolean | null
          created_at?: string
          dolor?: number | null
          fecha: string
          id?: string
          injury_id?: string | null
          nota?: string | null
          tipo: string
          updated_at?: string
          visto_en?: string | null
        }
        Update: {
          assignment_id?: string | null
          athlete_id?: string
          como_siempre?: boolean | null
          created_at?: string
          dolor?: number | null
          fecha?: string
          id?: string
          injury_id?: string | null
          nota?: string | null
          tipo?: string
          updated_at?: string
          visto_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "injury_reports_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_reports_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "injury_reports_injury_fk"
            columns: ["injury_id", "athlete_id"]
            isOneToOne: false
            referencedRelation: "athlete_injuries"
            referencedColumns: ["id", "athlete_id"]
          },
        ]
      }
      injury_stages: {
        Row: {
          athlete_id: string
          created_at: string
          criterio_paso: string | null
          etapa: string
          fin_previsto: string | null
          fin_real: string | null
          id: string
          inicio_previsto: string | null
          inicio_real: string | null
          injury_id: string
          orden: number
          politica: Json
          restrictions: string[]
          solo_aviso: string[]
          umbral_dolor: number | null
          updated_at: string
          vuelta_family_id: string | null
          vuelta_peldano_inicial: number | null
          vuelta_ritmo: number | null
        }
        Insert: {
          athlete_id: string
          created_at?: string
          criterio_paso?: string | null
          etapa: string
          fin_previsto?: string | null
          fin_real?: string | null
          id?: string
          inicio_previsto?: string | null
          inicio_real?: string | null
          injury_id: string
          orden: number
          politica?: Json
          restrictions?: string[]
          solo_aviso?: string[]
          umbral_dolor?: number | null
          updated_at?: string
          vuelta_family_id?: string | null
          vuelta_peldano_inicial?: number | null
          vuelta_ritmo?: number | null
        }
        Update: {
          athlete_id?: string
          created_at?: string
          criterio_paso?: string | null
          etapa?: string
          fin_previsto?: string | null
          fin_real?: string | null
          id?: string
          inicio_previsto?: string | null
          inicio_real?: string | null
          injury_id?: string
          orden?: number
          politica?: Json
          restrictions?: string[]
          solo_aviso?: string[]
          umbral_dolor?: number | null
          updated_at?: string
          vuelta_family_id?: string | null
          vuelta_peldano_inicial?: number | null
          vuelta_ritmo?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "injury_stages_injury_fk"
            columns: ["injury_id", "athlete_id"]
            isOneToOne: false
            referencedRelation: "athlete_injuries"
            referencedColumns: ["id", "athlete_id"]
          },
          {
            foreignKeyName: "injury_stages_vuelta_family_id_fkey"
            columns: ["vuelta_family_id"]
            isOneToOne: false
            referencedRelation: "workout_families"
            referencedColumns: ["id"]
          },
        ]
      }
      intervals_activities: {
        Row: {
          athlete_id: string
          average_cadence: number | null
          average_heartrate: number | null
          average_speed: number | null
          average_watts: number | null
          calories: number | null
          carga_base: string | null
          carga_motivo: string | null
          commute: boolean | null
          datos: Json | null
          decoupling: number | null
          description: string | null
          device_name: string | null
          device_watts: boolean | null
          distance_m: number | null
          eco: number | null
          efficiency_factor: number | null
          elapsed_time_s: number | null
          external_id: string | null
          feel: number | null
          fetched_at: string
          has_heartrate: boolean | null
          id: string
          if_factor: number | null
          intensity: number | null
          kilojoules: number | null
          lap_count: number | null
          manual_pair: boolean
          matched_assignment_id: string | null
          max_heartrate: number | null
          max_speed: number | null
          max_watts: number | null
          moving_time_s: number | null
          name: string | null
          perceived_exertion: number | null
          polarization_index: number | null
          pool_length: number | null
          source: string | null
          start_date: string | null
          start_date_local: string
          sub_type: string | null
          timezone: string | null
          total_elevation_gain: number | null
          trainer: boolean | null
          training_load: number | null
          trimp: number | null
          tss: number | null
          type: string | null
          weighted_average_watts: number | null
        }
        Insert: {
          athlete_id: string
          average_cadence?: number | null
          average_heartrate?: number | null
          average_speed?: number | null
          average_watts?: number | null
          calories?: number | null
          carga_base?: string | null
          carga_motivo?: string | null
          commute?: boolean | null
          datos?: Json | null
          decoupling?: number | null
          description?: string | null
          device_name?: string | null
          device_watts?: boolean | null
          distance_m?: number | null
          eco?: number | null
          efficiency_factor?: number | null
          elapsed_time_s?: number | null
          external_id?: string | null
          feel?: number | null
          fetched_at?: string
          has_heartrate?: boolean | null
          id: string
          if_factor?: number | null
          intensity?: number | null
          kilojoules?: number | null
          lap_count?: number | null
          manual_pair?: boolean
          matched_assignment_id?: string | null
          max_heartrate?: number | null
          max_speed?: number | null
          max_watts?: number | null
          moving_time_s?: number | null
          name?: string | null
          perceived_exertion?: number | null
          polarization_index?: number | null
          pool_length?: number | null
          source?: string | null
          start_date?: string | null
          start_date_local: string
          sub_type?: string | null
          timezone?: string | null
          total_elevation_gain?: number | null
          trainer?: boolean | null
          training_load?: number | null
          trimp?: number | null
          tss?: number | null
          type?: string | null
          weighted_average_watts?: number | null
        }
        Update: {
          athlete_id?: string
          average_cadence?: number | null
          average_heartrate?: number | null
          average_speed?: number | null
          average_watts?: number | null
          calories?: number | null
          carga_base?: string | null
          carga_motivo?: string | null
          commute?: boolean | null
          datos?: Json | null
          decoupling?: number | null
          description?: string | null
          device_name?: string | null
          device_watts?: boolean | null
          distance_m?: number | null
          eco?: number | null
          efficiency_factor?: number | null
          elapsed_time_s?: number | null
          external_id?: string | null
          feel?: number | null
          fetched_at?: string
          has_heartrate?: boolean | null
          id?: string
          if_factor?: number | null
          intensity?: number | null
          kilojoules?: number | null
          lap_count?: number | null
          manual_pair?: boolean
          matched_assignment_id?: string | null
          max_heartrate?: number | null
          max_speed?: number | null
          max_watts?: number | null
          moving_time_s?: number | null
          name?: string | null
          perceived_exertion?: number | null
          polarization_index?: number | null
          pool_length?: number | null
          source?: string | null
          start_date?: string | null
          start_date_local?: string
          sub_type?: string | null
          timezone?: string | null
          total_elevation_gain?: number | null
          trainer?: boolean | null
          training_load?: number | null
          trimp?: number | null
          tss?: number | null
          type?: string | null
          weighted_average_watts?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "intervals_activities_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervals_activities_matched_assignment_id_fkey"
            columns: ["matched_assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      intervals_activity_details: {
        Row: {
          activity_id: string
          hr_zone_buckets: Json | null
          laps: Json | null
          pace_zone_times: Json | null
          power_zone_buckets: Json | null
          streams: Json | null
          updated_at: string
        }
        Insert: {
          activity_id: string
          hr_zone_buckets?: Json | null
          laps?: Json | null
          pace_zone_times?: Json | null
          power_zone_buckets?: Json | null
          streams?: Json | null
          updated_at?: string
        }
        Update: {
          activity_id?: string
          hr_zone_buckets?: Json | null
          laps?: Json | null
          pace_zone_times?: Json | null
          power_zone_buckets?: Json | null
          streams?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intervals_activity_details_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: true
            referencedRelation: "intervals_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      intervals_icu_connections: {
        Row: {
          access_token: string | null
          athlete_id: string
          connected_at: string
          platforms: Json | null
          platforms_checked_at: string | null
          scope: string
          updated_at: string
        }
        Insert: {
          access_token?: string | null
          athlete_id: string
          connected_at?: string
          platforms?: Json | null
          platforms_checked_at?: string | null
          scope?: string
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          athlete_id?: string
          connected_at?: string
          platforms?: Json | null
          platforms_checked_at?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intervals_icu_connections_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string | null
          document_id: string | null
          embedding: string | null
          heading: string | null
          id: string
          metadata: Json | null
        }
        Insert: {
          chunk_index: number
          content: string
          created_at?: string | null
          document_id?: string | null
          embedding?: string | null
          heading?: string | null
          id?: string
          metadata?: Json | null
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string | null
          document_id?: string | null
          embedding?: string | null
          heading?: string | null
          id?: string
          metadata?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          category: string
          created_at: string | null
          description: string | null
          edition: string | null
          effective_on: string | null
          id: string
          methodology_code: string | null
          source: string | null
          sport_code: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          category: string
          created_at?: string | null
          description?: string | null
          edition?: string | null
          effective_on?: string | null
          id?: string
          methodology_code?: string | null
          source?: string | null
          sport_code?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          description?: string | null
          edition?: string | null
          effective_on?: string | null
          id?: string
          methodology_code?: string | null
          source?: string | null
          sport_code?: string | null
          title?: string
          updated_at?: string | null
        }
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
      lotes_automaticos: {
        Row: {
          borradas: Json
          creadas: string[]
          creado_en: string
          creado_por: string | null
          deshecho_en: string | null
          id: string
          periodization_id: string
          rejilla_antes: Json
          rejilla_creada: Json
          resumen: string | null
          sellos_antes: Json
          tipo: string
        }
        Insert: {
          borradas?: Json
          creadas?: string[]
          creado_en?: string
          creado_por?: string | null
          deshecho_en?: string | null
          id?: string
          periodization_id: string
          rejilla_antes?: Json
          rejilla_creada?: Json
          resumen?: string | null
          sellos_antes?: Json
          tipo: string
        }
        Update: {
          borradas?: Json
          creadas?: string[]
          creado_en?: string
          creado_por?: string | null
          deshecho_en?: string | null
          id?: string
          periodization_id?: string
          rejilla_antes?: Json
          rejilla_creada?: Json
          resumen?: string | null
          sellos_antes?: Json
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "lotes_automaticos_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mesocycle_discipline_intent: {
        Row: {
          discipline_code: string
          focus_zone: string | null
          intent_text: string | null
          load_mode: string | null
          mesocycle_id: string
          phase_code: string | null
          quality_band: string | null
          quality_emphasis: number
          updated_at: string
        }
        Insert: {
          discipline_code: string
          focus_zone?: string | null
          intent_text?: string | null
          load_mode?: string | null
          mesocycle_id: string
          phase_code?: string | null
          quality_band?: string | null
          quality_emphasis?: number
          updated_at?: string
        }
        Update: {
          discipline_code?: string
          focus_zone?: string | null
          intent_text?: string | null
          load_mode?: string | null
          mesocycle_id?: string
          phase_code?: string | null
          quality_band?: string | null
          quality_emphasis?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mesocycle_discipline_intent_mesocycle_id_fkey"
            columns: ["mesocycle_id"]
            isOneToOne: false
            referencedRelation: "mesocycles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesocycle_week_sessions: {
        Row: {
          caracter: string | null
          created_at: string
          day_of_week: number
          discipline: string
          duracion_s: number | null
          id: string
          mesocycle_id: string
          nota: string | null
          orden: number
          tipo: string
          zonas: string | null
        }
        Insert: {
          caracter?: string | null
          created_at?: string
          day_of_week: number
          discipline: string
          duracion_s?: number | null
          id?: string
          mesocycle_id: string
          nota?: string | null
          orden?: number
          tipo: string
          zonas?: string | null
        }
        Update: {
          caracter?: string | null
          created_at?: string
          day_of_week?: number
          discipline?: string
          duracion_s?: number | null
          id?: string
          mesocycle_id?: string
          nota?: string | null
          orden?: number
          tipo?: string
          zonas?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mesocycle_week_sessions_mesocycle_id_fkey"
            columns: ["mesocycle_id"]
            isOneToOne: false
            referencedRelation: "mesocycles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesocycles: {
        Row: {
          coach_block_adjusted: boolean
          coach_block_mode: string | null
          coach_block_objective: string | null
          coach_limiter_discipline: string | null
          deload_factor: number | null
          end_date: string
          id: string
          loading_pattern: string | null
          order_index: number
          periodization_id: string
          phase_id: number
          semana_tipo_propia: boolean
          start_date: string
          tecnica_natacion: Json | null
          weekly_hours_target: number | null
        }
        Insert: {
          coach_block_adjusted?: boolean
          coach_block_mode?: string | null
          coach_block_objective?: string | null
          coach_limiter_discipline?: string | null
          deload_factor?: number | null
          end_date: string
          id?: string
          loading_pattern?: string | null
          order_index: number
          periodization_id: string
          phase_id: number
          semana_tipo_propia?: boolean
          start_date: string
          tecnica_natacion?: Json | null
          weekly_hours_target?: number | null
        }
        Update: {
          coach_block_adjusted?: boolean
          coach_block_mode?: string | null
          coach_block_objective?: string | null
          coach_limiter_discipline?: string | null
          deload_factor?: number | null
          end_date?: string
          id?: string
          loading_pattern?: string | null
          order_index?: number
          periodization_id?: string
          phase_id?: number
          semana_tipo_propia?: boolean
          start_date?: string
          tecnica_natacion?: Json | null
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
      methodology_phase_guidance: {
        Row: {
          ai_guidance: string
          continuity_target_by_zone: Json | null
          deload_volume_reduction_pct: number | null
          methodology_id: string
          phase_code: string
          phase_focus: string
          quality_sessions_per_week: number | null
          taper_strategy: string
          tss_weekly_max: number | null
          tss_weekly_min: number | null
          warnings: string[]
          weekly_pattern: string
        }
        Insert: {
          ai_guidance: string
          continuity_target_by_zone?: Json | null
          deload_volume_reduction_pct?: number | null
          methodology_id: string
          phase_code: string
          phase_focus: string
          quality_sessions_per_week?: number | null
          taper_strategy?: string
          tss_weekly_max?: number | null
          tss_weekly_min?: number | null
          warnings?: string[]
          weekly_pattern: string
        }
        Update: {
          ai_guidance?: string
          continuity_target_by_zone?: Json | null
          deload_volume_reduction_pct?: number | null
          methodology_id?: string
          phase_code?: string
          phase_focus?: string
          quality_sessions_per_week?: number | null
          taper_strategy?: string
          tss_weekly_max?: number | null
          tss_weekly_min?: number | null
          warnings?: string[]
          weekly_pattern?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_phase_guidance_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "training_methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_zone_templates: {
        Row: {
          distance_band: string
          methodology_id: string
          phase_code: string
          target_pct: number
          zone_code: string
        }
        Insert: {
          distance_band?: string
          methodology_id: string
          phase_code: string
          target_pct: number
          zone_code: string
        }
        Update: {
          distance_band?: string
          methodology_id?: string
          phase_code?: string
          target_pct?: number
          zone_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_zone_templates_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "training_methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycle_plan_volume: {
        Row: {
          discipline_id: number
          id: number
          is_manual_override: boolean
          microcycle_id: string
          notes: string | null
          planned_distance_m: number | null
          planned_duration_s: number | null
          planned_sessions_count: number | null
          updated_at: string
        }
        Insert: {
          discipline_id: number
          id?: number
          is_manual_override?: boolean
          microcycle_id: string
          notes?: string | null
          planned_distance_m?: number | null
          planned_duration_s?: number | null
          planned_sessions_count?: number | null
          updated_at?: string
        }
        Update: {
          discipline_id?: number
          id?: number
          is_manual_override?: boolean
          microcycle_id?: string
          notes?: string | null
          planned_distance_m?: number | null
          planned_duration_s?: number | null
          planned_sessions_count?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "microcycle_plan_volume_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "microcycle_plan_volume_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycle_tests: {
        Row: {
          description: string
          microcycle_id: string
          updated_at: string
        }
        Insert: {
          description: string
          microcycle_id: string
          updated_at?: string
        }
        Update: {
          description?: string
          microcycle_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "microcycle_tests_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: true
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycle_zone_distribution: {
        Row: {
          discipline_id: number
          id: number
          is_manual_override: boolean
          microcycle_id: string
          planned_sessions_count: number
          updated_at: string
          zone_id: number
        }
        Insert: {
          discipline_id: number
          id?: number
          is_manual_override?: boolean
          microcycle_id: string
          planned_sessions_count?: number
          updated_at?: string
          zone_id: number
        }
        Update: {
          discipline_id?: number
          id?: number
          is_manual_override?: boolean
          microcycle_id?: string
          planned_sessions_count?: number
          updated_at?: string
          zone_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "microcycle_zone_distribution_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "microcycle_zone_distribution_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "microcycle_zone_distribution_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycle_zone_targets: {
        Row: {
          is_manual_override: boolean
          microcycle_id: string
          source: string
          source_methodology_id: string | null
          target_pct: number
          updated_at: string
          zone_code: string
        }
        Insert: {
          is_manual_override?: boolean
          microcycle_id: string
          source?: string
          source_methodology_id?: string | null
          target_pct: number
          updated_at?: string
          zone_code: string
        }
        Update: {
          is_manual_override?: boolean
          microcycle_id?: string
          source?: string
          source_methodology_id?: string | null
          target_pct?: number
          updated_at?: string
          zone_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "microcycle_zone_targets_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "microcycle_zone_targets_source_methodology_id_fkey"
            columns: ["source_methodology_id"]
            isOneToOne: false
            referencedRelation: "training_methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      microcycles: {
        Row: {
          id: string
          materialized_at: string | null
          mesocycle_id: string
          microcycle_type: string | null
          notes: string | null
          planned_hours_override: number | null
          target_tss: number | null
          week_start: string
        }
        Insert: {
          id?: string
          materialized_at?: string | null
          mesocycle_id: string
          microcycle_type?: string | null
          notes?: string | null
          planned_hours_override?: number | null
          target_tss?: number | null
          week_start: string
        }
        Update: {
          id?: string
          materialized_at?: string | null
          mesocycle_id?: string
          microcycle_type?: string | null
          notes?: string | null
          planned_hours_override?: number | null
          target_tss?: number | null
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
      peldanos_sustituidos: {
        Row: {
          block_id: number
          description: string | null
          id: number
          por_usuario: string | null
          source: string | null
          structure: Json | null
          sustituido_en: string
          variation_index: number
          workout_id: number
        }
        Insert: {
          block_id: number
          description?: string | null
          id?: number
          por_usuario?: string | null
          source?: string | null
          structure?: Json | null
          sustituido_en?: string
          variation_index: number
          workout_id: number
        }
        Update: {
          block_id?: number
          description?: string | null
          id?: number
          por_usuario?: string | null
          source?: string | null
          structure?: Json | null
          sustituido_en?: string
          variation_index?: number
          workout_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "peldanos_sustituidos_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "peldanos_sustituidos_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      period_objectives: {
        Row: {
          confidence: string | null
          created_at: string
          discipline: string
          free_text: string
          id: string
          plan_id: string
          rationale: string | null
          status: string
          updated_at: string
          volume_delta_pct: number | null
          week_from: number
          week_to: number
          zone_weight_delta: Json | null
        }
        Insert: {
          confidence?: string | null
          created_at?: string
          discipline: string
          free_text: string
          id?: string
          plan_id: string
          rationale?: string | null
          status?: string
          updated_at?: string
          volume_delta_pct?: number | null
          week_from: number
          week_to: number
          zone_weight_delta?: Json | null
        }
        Update: {
          confidence?: string | null
          created_at?: string
          discipline?: string
          free_text?: string
          id?: string
          plan_id?: string
          rationale?: string | null
          status?: string
          updated_at?: string
          volume_delta_pct?: number | null
          week_from?: number
          week_to?: number
          zone_weight_delta?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "period_objectives_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      periodization_day_preferences: {
        Row: {
          created_at: string
          day_of_week: number
          discipline_id: number
          id: string
          periodization_id: string
          slot_kind: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          discipline_id: number
          id?: string
          periodization_id: string
          slot_kind: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          discipline_id?: number
          id?: string
          periodization_id?: string
          slot_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "periodization_day_preferences_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periodization_day_preferences_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      periodizations: {
        Row: {
          athlete_id: string | null
          created_at: string
          end_date: string
          group_id: string | null
          group_plan_id: string | null
          horizonte_activo: boolean
          id: string
          is_inverse_active: boolean
          methodology_id: string | null
          name: string
          notes: string | null
          preferences_text: string | null
          recovery_cycle_weeks_override: number | null
          start_date: string
        }
        Insert: {
          athlete_id?: string | null
          created_at?: string
          end_date: string
          group_id?: string | null
          group_plan_id?: string | null
          horizonte_activo?: boolean
          id?: string
          is_inverse_active?: boolean
          methodology_id?: string | null
          name: string
          notes?: string | null
          preferences_text?: string | null
          recovery_cycle_weeks_override?: number | null
          start_date: string
        }
        Update: {
          athlete_id?: string | null
          created_at?: string
          end_date?: string
          group_id?: string | null
          group_plan_id?: string | null
          horizonte_activo?: boolean
          id?: string
          is_inverse_active?: boolean
          methodology_id?: string | null
          name?: string
          notes?: string | null
          preferences_text?: string | null
          recovery_cycle_weeks_override?: number | null
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "periodizations_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periodizations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "athlete_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periodizations_group_plan_id_fkey"
            columns: ["group_plan_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periodizations_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "training_methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_templates: {
        Row: {
          created_at: string
          id: string
          methodology_id: string | null
          name: string
          notes: string | null
          owner_user_id: string
          target_event_type: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          methodology_id?: string | null
          name: string
          notes?: string | null
          owner_user_id: string
          target_event_type?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          methodology_id?: string | null
          name?: string
          notes?: string | null
          owner_user_id?: string
          target_event_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_templates_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "training_methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_templates_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_warnings: {
        Row: {
          code: string
          created_at: string
          id: string
          message: string
          periodization_id: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          message: string
          periodization_id: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          message?: string
          periodization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_warnings_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          funciones_en_reserva_visibles: string[]
          id: string
          role: string
          voice_provider: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          funciones_en_reserva_visibles?: string[]
          id: string
          role?: string
          voice_provider?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          funciones_en_reserva_visibles?: string[]
          id?: string
          role?: string
          voice_provider?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          athlete_id: string
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          athlete_id: string
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          athlete_id?: string
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      rejected_cell_shapes: {
        Row: {
          block_id: number
          created_at: string
          created_by: string | null
          id: number
          sample_text: string | null
          shape_signature: string
        }
        Insert: {
          block_id: number
          created_at?: string
          created_by?: string | null
          id?: never
          sample_text?: string | null
          shape_signature: string
        }
        Update: {
          block_id?: number
          created_at?: string
          created_by?: string | null
          id?: never
          sample_text?: string | null
          shape_signature?: string
        }
        Relationships: [
          {
            foreignKeyName: "rejected_cell_shapes_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "rejected_cell_shapes_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      respaldo_20261012500000_limitador: {
        Row: {
          coach_limiter_discipline: string
          mesocycle_id: string
          respaldado_en: string
        }
        Insert: {
          coach_limiter_discipline: string
          mesocycle_id: string
          respaldado_en?: string
        }
        Update: {
          coach_limiter_discipline?: string
          mesocycle_id?: string
          respaldado_en?: string
        }
        Relationships: []
      }
      session_segments: {
        Row: {
          custom_description: string | null
          discipline_id: number | null
          duration_seconds: number | null
          id: string
          notes: string | null
          position: number
          segment_kind: string
          session_id: string
          swim_role: string | null
          volume_meters: number | null
          workout_id: number | null
        }
        Insert: {
          custom_description?: string | null
          discipline_id?: number | null
          duration_seconds?: number | null
          id?: string
          notes?: string | null
          position: number
          segment_kind: string
          session_id: string
          swim_role?: string | null
          volume_meters?: number | null
          workout_id?: number | null
        }
        Update: {
          custom_description?: string | null
          discipline_id?: number | null
          duration_seconds?: number | null
          id?: string
          notes?: string | null
          position?: number
          segment_kind?: string
          session_id?: string
          swim_role?: string | null
          volume_meters?: number | null
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "session_segments_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_segments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_segments_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      strength_exercises: {
        Row: {
          code: string
          created_at: string
          equipment: string
          id: number
          media_url: string | null
          name: string
          note: string | null
          pattern: string
          phases: string[]
          priority: number
          regimen: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          equipment: string
          id?: never
          media_url?: string | null
          name: string
          note?: string | null
          pattern: string
          phases: string[]
          priority: number
          regimen: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          equipment?: string
          id?: never
          media_url?: string | null
          name?: string
          note?: string | null
          pattern?: string
          phases?: string[]
          priority?: number
          regimen?: string
          updated_at?: string
        }
        Relationships: []
      }
      strength_session_items: {
        Row: {
          assignment_id: string
          created_at: string
          duration_s: number | null
          exercise_id: number
          id: number
          note: string | null
          ord: number
          pct_1rm: number | null
          principal: boolean
          reps: number | null
          rest_s: number
          sets: number
        }
        Insert: {
          assignment_id: string
          created_at?: string
          duration_s?: number | null
          exercise_id: number
          id?: never
          note?: string | null
          ord: number
          pct_1rm?: number | null
          principal?: boolean
          reps?: number | null
          rest_s: number
          sets: number
        }
        Update: {
          assignment_id?: string
          created_at?: string
          duration_s?: number | null
          exercise_id?: number
          id?: never
          note?: string | null
          ord?: number
          pct_1rm?: number | null
          principal?: boolean
          reps?: number | null
          rest_s?: number
          sets?: number
        }
        Relationships: [
          {
            foreignKeyName: "strength_session_items_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "strength_session_items_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "strength_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      sugerencias_decisiones: {
        Row: {
          assignment_id: string | null
          athlete_id: string
          coach_id: string | null
          copiar_de: string | null
          creado_en: string
          decidido_en: string | null
          desenlace: string
          dia_semana: number
          disciplina: string
          familia: string | null
          fase: string
          fecha: string
          id: string
          microcycle_id: string
          periodization_id: string
          porque: string | null
          regla: string
          workout_id: number | null
        }
        Insert: {
          assignment_id?: string | null
          athlete_id: string
          coach_id?: string | null
          copiar_de?: string | null
          creado_en?: string
          decidido_en?: string | null
          desenlace?: string
          dia_semana: number
          disciplina: string
          familia?: string | null
          fase: string
          fecha: string
          id?: string
          microcycle_id: string
          periodization_id: string
          porque?: string | null
          regla: string
          workout_id?: number | null
        }
        Update: {
          assignment_id?: string | null
          athlete_id?: string
          coach_id?: string | null
          copiar_de?: string | null
          creado_en?: string
          decidido_en?: string | null
          desenlace?: string
          dia_semana?: number
          disciplina?: string
          familia?: string | null
          fase?: string
          fecha?: string
          id?: string
          microcycle_id?: string
          periodization_id?: string
          porque?: string | null
          regla?: string
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sugerencias_decisiones_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "workout_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sugerencias_decisiones_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sugerencias_decisiones_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sugerencias_decisiones_periodization_id_fkey"
            columns: ["periodization_id"]
            isOneToOne: false
            referencedRelation: "periodizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sugerencias_decisiones_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      template_blocks: {
        Row: {
          coach_block_mode: string | null
          coach_block_objective: string | null
          coach_limiter_discipline: string | null
          created_at: string
          id: string
          loading_pattern: string | null
          phase_id: number
          position: number
          template_id: string
          weeks: number
        }
        Insert: {
          coach_block_mode?: string | null
          coach_block_objective?: string | null
          coach_limiter_discipline?: string | null
          created_at?: string
          id?: string
          loading_pattern?: string | null
          phase_id: number
          position: number
          template_id: string
          weeks: number
        }
        Update: {
          coach_block_mode?: string | null
          coach_block_objective?: string | null
          coach_limiter_discipline?: string | null
          created_at?: string
          id?: string
          loading_pattern?: string | null
          phase_id?: number
          position?: number
          template_id?: string
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "template_blocks_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "training_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_blocks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "plan_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      template_week_pattern: {
        Row: {
          created_at: string
          day_of_week: number
          discipline_id: number
          id: string
          slot_kind: string
          template_id: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          discipline_id: number
          id?: string
          slot_kind: string
          template_id: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          discipline_id?: number
          id?: string
          slot_kind?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_week_pattern_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_week_pattern_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "plan_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_importaciones: {
        Row: {
          atletas_creados: string[]
          coach_id: string
          consentimiento_declarado_at: string
          consentimiento_version: string
          created_at: string
          deshecha_at: string | null
          grupos_creados: string[]
          id: string
          pertenencias_antes: Json
          resumen: Json
        }
        Insert: {
          atletas_creados?: string[]
          coach_id?: string
          consentimiento_declarado_at: string
          consentimiento_version: string
          created_at?: string
          deshecha_at?: string | null
          grupos_creados?: string[]
          id?: string
          pertenencias_antes?: Json
          resumen?: Json
        }
        Update: {
          atletas_creados?: string[]
          coach_id?: string
          consentimiento_declarado_at?: string
          consentimiento_version?: string
          created_at?: string
          deshecha_at?: string | null
          grupos_creados?: string[]
          id?: string
          pertenencias_antes?: Json
          resumen?: Json
        }
        Relationships: []
      }
      training_methodologies: {
        Row: {
          ai_system_instructions: string
          applicable_modalities: string[]
          applicable_sports: string[]
          athlete_explanation: string
          coach_tips: string[]
          code: string
          created_at: string
          description_long: string
          description_short: string
          display_order: number
          evidence_summary: string
          id: string
          is_active: boolean
          name: string
          when_not_to_use: string[]
          when_to_use: string[]
        }
        Insert: {
          ai_system_instructions: string
          applicable_modalities?: string[]
          applicable_sports?: string[]
          athlete_explanation: string
          coach_tips?: string[]
          code: string
          created_at?: string
          description_long: string
          description_short: string
          display_order?: number
          evidence_summary: string
          id?: string
          is_active?: boolean
          name: string
          when_not_to_use?: string[]
          when_to_use?: string[]
        }
        Update: {
          ai_system_instructions?: string
          applicable_modalities?: string[]
          applicable_sports?: string[]
          athlete_explanation?: string
          coach_tips?: string[]
          code?: string
          created_at?: string
          description_long?: string
          description_short?: string
          display_order?: number
          evidence_summary?: string
          id?: string
          is_active?: boolean
          name?: string
          when_not_to_use?: string[]
          when_to_use?: string[]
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
      trainingpeaks_activities: {
        Row: {
          athlete_id: string
          average_cadence: number | null
          average_heartrate: number | null
          average_speed_ms: number | null
          average_watts: number | null
          carga_base: string | null
          carga_motivo: string | null
          comentario_atleta: string | null
          comentario_entrenador: string | null
          created_at: string
          datos: Json
          distance_m: number | null
          eco: number | null
          huella: string
          id: string
          if_factor: number | null
          if_tp: number | null
          importacion_id: string
          kilojoules: number | null
          max_cadence: number | null
          max_heartrate: number | null
          max_speed: number | null
          max_watts: number | null
          moving_time_s: number | null
          name: string | null
          rpe: number | null
          sensacion: number | null
          sport_type: string
          start_date_local: string | null
          tss: number | null
          tss_tp: number | null
          workout_day: string
        }
        Insert: {
          athlete_id: string
          average_cadence?: number | null
          average_heartrate?: number | null
          average_speed_ms?: number | null
          average_watts?: number | null
          carga_base?: string | null
          carga_motivo?: string | null
          comentario_atleta?: string | null
          comentario_entrenador?: string | null
          created_at?: string
          datos?: Json
          distance_m?: number | null
          eco?: number | null
          huella: string
          id?: string
          if_factor?: number | null
          if_tp?: number | null
          importacion_id: string
          kilojoules?: number | null
          max_cadence?: number | null
          max_heartrate?: number | null
          max_speed?: number | null
          max_watts?: number | null
          moving_time_s?: number | null
          name?: string | null
          rpe?: number | null
          sensacion?: number | null
          sport_type: string
          start_date_local?: string | null
          tss?: number | null
          tss_tp?: number | null
          workout_day: string
        }
        Update: {
          athlete_id?: string
          average_cadence?: number | null
          average_heartrate?: number | null
          average_speed_ms?: number | null
          average_watts?: number | null
          carga_base?: string | null
          carga_motivo?: string | null
          comentario_atleta?: string | null
          comentario_entrenador?: string | null
          created_at?: string
          datos?: Json
          distance_m?: number | null
          eco?: number | null
          huella?: string
          id?: string
          if_factor?: number | null
          if_tp?: number | null
          importacion_id?: string
          kilojoules?: number | null
          max_cadence?: number | null
          max_heartrate?: number | null
          max_speed?: number | null
          max_watts?: number | null
          moving_time_s?: number | null
          name?: string | null
          rpe?: number | null
          sensacion?: number | null
          sport_type?: string
          start_date_local?: string | null
          tss?: number | null
          tss_tp?: number | null
          workout_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainingpeaks_activities_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainingpeaks_activities_importacion_id_fkey"
            columns: ["importacion_id"]
            isOneToOne: false
            referencedRelation: "tp_importaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      trainingpeaks_detalle: {
        Row: {
          actividad_id: string
          created_at: string
          detalle: Json
          importacion_id: string
        }
        Insert: {
          actividad_id: string
          created_at?: string
          detalle: Json
          importacion_id: string
        }
        Update: {
          actividad_id?: string
          created_at?: string
          detalle?: Json
          importacion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainingpeaks_detalle_actividad_id_fkey"
            columns: ["actividad_id"]
            isOneToOne: true
            referencedRelation: "trainingpeaks_activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainingpeaks_detalle_importacion_id_fkey"
            columns: ["importacion_id"]
            isOneToOne: false
            referencedRelation: "tp_importaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      trainingpeaks_mmp: {
        Row: {
          actividad_id: string
          created_at: string
          importacion_id: string
          mmp: Json | null
          np_watts: number | null
          ritmo: Json | null
        }
        Insert: {
          actividad_id: string
          created_at?: string
          importacion_id: string
          mmp?: Json | null
          np_watts?: number | null
          ritmo?: Json | null
        }
        Update: {
          actividad_id?: string
          created_at?: string
          importacion_id?: string
          mmp?: Json | null
          np_watts?: number | null
          ritmo?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "trainingpeaks_mmp_actividad_id_fkey"
            columns: ["actividad_id"]
            isOneToOne: true
            referencedRelation: "trainingpeaks_activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainingpeaks_mmp_importacion_id_fkey"
            columns: ["importacion_id"]
            isOneToOne: false
            referencedRelation: "tp_importaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_assignments: {
        Row: {
          actual_eco: number | null
          actual_tss: number | null
          actual_tss_source: string | null
          athlete_feedback: string | null
          athlete_feeling: string | null
          athlete_rpe: number | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          custom_description: string | null
          generated_status: string | null
          group_application_id: string | null
          group_slot_id: string | null
          group_slot_revision: number | null
          grupo_aviso: string | null
          id: string
          is_manual_override: boolean
          marco_editado: Json | null
          microcycle_id: string
          override_cooldown_session_id: string | null
          override_warmup_session_id: string | null
          planned_distance_m: number | null
          planned_duration_s: number | null
          planned_tss: number | null
          scheduled_date: string
          scheduled_time: string | null
          session_id: string | null
          status: string
          workout_id: number | null
        }
        Insert: {
          actual_eco?: number | null
          actual_tss?: number | null
          actual_tss_source?: string | null
          athlete_feedback?: string | null
          athlete_feeling?: string | null
          athlete_rpe?: number | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          custom_description?: string | null
          generated_status?: string | null
          group_application_id?: string | null
          group_slot_id?: string | null
          group_slot_revision?: number | null
          grupo_aviso?: string | null
          id?: string
          is_manual_override?: boolean
          marco_editado?: Json | null
          microcycle_id: string
          override_cooldown_session_id?: string | null
          override_warmup_session_id?: string | null
          planned_distance_m?: number | null
          planned_duration_s?: number | null
          planned_tss?: number | null
          scheduled_date: string
          scheduled_time?: string | null
          session_id?: string | null
          status?: string
          workout_id?: number | null
        }
        Update: {
          actual_eco?: number | null
          actual_tss?: number | null
          actual_tss_source?: string | null
          athlete_feedback?: string | null
          athlete_feeling?: string | null
          athlete_rpe?: number | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          custom_description?: string | null
          generated_status?: string | null
          group_application_id?: string | null
          group_slot_id?: string | null
          group_slot_revision?: number | null
          grupo_aviso?: string | null
          id?: string
          is_manual_override?: boolean
          marco_editado?: Json | null
          microcycle_id?: string
          override_cooldown_session_id?: string | null
          override_warmup_session_id?: string | null
          planned_distance_m?: number | null
          planned_duration_s?: number | null
          planned_tss?: number | null
          scheduled_date?: string
          scheduled_time?: string | null
          session_id?: string | null
          status?: string
          workout_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_assignments_group_application_id_fkey"
            columns: ["group_application_id"]
            isOneToOne: false
            referencedRelation: "group_plan_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_group_slot_id_fkey"
            columns: ["group_slot_id"]
            isOneToOne: false
            referencedRelation: "group_plan_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_microcycle_id_fkey"
            columns: ["microcycle_id"]
            isOneToOne: false
            referencedRelation: "microcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_override_cooldown_session_id_fkey"
            columns: ["override_cooldown_session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_override_warmup_session_id_fkey"
            columns: ["override_warmup_session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_assignments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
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
          bloque_n: number
          default_cooldown_session_id: string | null
          default_warmup_session_id: string | null
          derived_from_canonical_at: string | null
          discipline_id: number
          estimated_tss: number | null
          family_id: string | null
          hardness_span: number | null
          id: number
          is_whole_workout: boolean
          level_id: number
          level_locked: boolean
          name: string | null
          notes: string | null
          objective_id: number
          owner_user_id: string | null
          progression_mechanic: string | null
          progression_proposal_source: string | null
          progression_rules: Json | null
          progression_rules_accepted_at: string | null
          progression_semantics: Json | null
          structure: Json | null
          swim_role: string | null
          target_duration_seconds: number | null
          target_volume_meters: number | null
          zone_id: number
          zone_volume_meters: number | null
          zone_volume_seconds: number | null
        }
        Insert: {
          bloque_n?: number
          default_cooldown_session_id?: string | null
          default_warmup_session_id?: string | null
          derived_from_canonical_at?: string | null
          discipline_id: number
          estimated_tss?: number | null
          family_id?: string | null
          hardness_span?: number | null
          id?: never
          is_whole_workout?: boolean
          level_id: number
          level_locked?: boolean
          name?: string | null
          notes?: string | null
          objective_id: number
          owner_user_id?: string | null
          progression_mechanic?: string | null
          progression_proposal_source?: string | null
          progression_rules?: Json | null
          progression_rules_accepted_at?: string | null
          progression_semantics?: Json | null
          structure?: Json | null
          swim_role?: string | null
          target_duration_seconds?: number | null
          target_volume_meters?: number | null
          zone_id: number
          zone_volume_meters?: number | null
          zone_volume_seconds?: number | null
        }
        Update: {
          bloque_n?: number
          default_cooldown_session_id?: string | null
          default_warmup_session_id?: string | null
          derived_from_canonical_at?: string | null
          discipline_id?: number
          estimated_tss?: number | null
          family_id?: string | null
          hardness_span?: number | null
          id?: never
          is_whole_workout?: boolean
          level_id?: number
          level_locked?: boolean
          name?: string | null
          notes?: string | null
          objective_id?: number
          owner_user_id?: string | null
          progression_mechanic?: string | null
          progression_proposal_source?: string | null
          progression_rules?: Json | null
          progression_rules_accepted_at?: string | null
          progression_semantics?: Json | null
          structure?: Json | null
          swim_role?: string | null
          target_duration_seconds?: number | null
          target_volume_meters?: number | null
          zone_id?: number
          zone_volume_meters?: number | null
          zone_volume_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_blocks_default_cooldown_session_id_fkey"
            columns: ["default_cooldown_session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_default_warmup_session_id_fkey"
            columns: ["default_warmup_session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_blocks_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "workout_families"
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
      workout_families: {
        Row: {
          canonical_block_id: number | null
          created_at: string
          discipline_id: number
          id: string
          name: string | null
          notes: string | null
          objective_id: number
          owner_user_id: string | null
          scaling_rule: Json | null
          updated_at: string
          zone_id: number
        }
        Insert: {
          canonical_block_id?: number | null
          created_at?: string
          discipline_id: number
          id?: string
          name?: string | null
          notes?: string | null
          objective_id: number
          owner_user_id?: string | null
          scaling_rule?: Json | null
          updated_at?: string
          zone_id: number
        }
        Update: {
          canonical_block_id?: number | null
          created_at?: string
          discipline_id?: number
          id?: string
          name?: string | null
          notes?: string | null
          objective_id?: number
          owner_user_id?: string | null
          scaling_rule?: Json | null
          updated_at?: string
          zone_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_families_canonical_block_id_fkey"
            columns: ["canonical_block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "workout_families_canonical_block_id_fkey"
            columns: ["canonical_block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_families_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_families_objective_id_fkey"
            columns: ["objective_id"]
            isOneToOne: false
            referencedRelation: "objectives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_families_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_session_tags: {
        Row: {
          session_id: string
          tag_id: number
        }
        Insert: {
          session_id: string
          tag_id: number
        }
        Update: {
          session_id?: string
          tag_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_session_tags_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_session_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "workout_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_sessions: {
        Row: {
          created_at: string
          discipline_id: number | null
          historical_uses: number | null
          id: string
          kind: string
          level_id: number | null
          level_max: number | null
          level_min: number | null
          name: string
          notes: string | null
          owner_user_id: string | null
          piece_kind: string | null
          size_band: string | null
          total_duration_estimate_s: number | null
        }
        Insert: {
          created_at?: string
          discipline_id?: number | null
          historical_uses?: number | null
          id?: string
          kind?: string
          level_id?: number | null
          level_max?: number | null
          level_min?: number | null
          name: string
          notes?: string | null
          owner_user_id?: string | null
          piece_kind?: string | null
          size_band?: string | null
          total_duration_estimate_s?: number | null
        }
        Update: {
          created_at?: string
          discipline_id?: number | null
          historical_uses?: number | null
          id?: string
          kind?: string
          level_id?: number | null
          level_max?: number | null
          level_min?: number | null
          name?: string
          notes?: string | null
          owner_user_id?: string | null
          piece_kind?: string | null
          size_band?: string | null
          total_duration_estimate_s?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sessions_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "athlete_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_tag_assignments: {
        Row: {
          block_id: number
          created_at: string
          source: string
          tag_id: number
        }
        Insert: {
          block_id: number
          created_at?: string
          source?: string
          tag_id: number
        }
        Update: {
          block_id?: number
          created_at?: string
          source?: string
          tag_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_tag_assignments_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "workout_tag_assignments_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_tag_assignments_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "workout_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_tags: {
        Row: {
          code: string
          description: string | null
          dimension: string
          id: number
          label: string
        }
        Insert: {
          code: string
          description?: string | null
          dimension: string
          id?: number
          label: string
        }
        Update: {
          code?: string
          description?: string | null
          dimension?: string
          id?: number
          label?: string
        }
        Relationships: []
      }
      workout_variations: {
        Row: {
          block_id: number
          computed_at: string
          computed_duration_seconds: number | null
          computed_volume_meters: number | null
          id: number
          level_n: number
          structure: Json
          week_in_meso: number
        }
        Insert: {
          block_id: number
          computed_at?: string
          computed_duration_seconds?: number | null
          computed_volume_meters?: number | null
          id?: number
          level_n: number
          structure: Json
          week_in_meso: number
        }
        Update: {
          block_id?: number
          computed_at?: string
          computed_duration_seconds?: number | null
          computed_volume_meters?: number | null
          id?: number
          level_n?: number
          structure?: Json
          week_in_meso?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_variations_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "workout_variations_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      workouts: {
        Row: {
          block_id: number
          continuity: number | null
          created_at: string
          density: number | null
          description: string
          execution_notes: string | null
          hardness: number | null
          id: number
          longest_bout: number | null
          measure_unit: string | null
          metrics_computed_at: string | null
          parent_workout_id: number | null
          peldano_locked: boolean
          pieces: number | null
          recovery_amount: number | null
          source: string
          structure: Json | null
          structure_status: string
          variation_index: number | null
          zone_amount: number | null
        }
        Insert: {
          block_id: number
          continuity?: number | null
          created_at?: string
          density?: number | null
          description: string
          execution_notes?: string | null
          hardness?: number | null
          id?: never
          longest_bout?: number | null
          measure_unit?: string | null
          metrics_computed_at?: string | null
          parent_workout_id?: number | null
          peldano_locked?: boolean
          pieces?: number | null
          recovery_amount?: number | null
          source: string
          structure?: Json | null
          structure_status?: string
          variation_index?: number | null
          zone_amount?: number | null
        }
        Update: {
          block_id?: number
          continuity?: number | null
          created_at?: string
          density?: number | null
          description?: string
          execution_notes?: string | null
          hardness?: number | null
          id?: never
          longest_bout?: number | null
          measure_unit?: string | null
          metrics_computed_at?: string | null
          parent_workout_id?: number | null
          peldano_locked?: boolean
          pieces?: number | null
          recovery_amount?: number | null
          source?: string
          structure?: Json | null
          structure_status?: string
          variation_index?: number | null
          zone_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workouts_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_block_audit"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "workouts_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workout_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_parent_workout_id_fkey"
            columns: ["parent_workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      zone_definitions: {
        Row: {
          discipline_id: number
          label: string | null
          order_index: number
          pct_high: number
          pct_low: number
          zone_code: string
        }
        Insert: {
          discipline_id: number
          label?: string | null
          order_index: number
          pct_high: number
          pct_low: number
          zone_code: string
        }
        Update: {
          discipline_id?: number
          label?: string | null
          order_index?: number
          pct_high?: number
          pct_low?: number
          zone_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "zone_definitions_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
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
    Views: {
      workout_block_audit: {
        Row: {
          block_id: number | null
          bucket: string | null
          discipline_code: string | null
          has_placeholder: boolean | null
          has_progression: boolean | null
          level_n: number | null
          objective_code: string | null
          shape: string | null
          zone_code: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_batch_atomic: {
        Args: { p_batch_id: string }
        Returns: {
          assignment_id: string
          proposal_id: string
        }[]
      }
      accept_proposal_atomic: {
        Args: { p_proposal_id: string }
        Returns: string
      }
      alta_es_de_grupo: { Args: { p_codigo: string }; Returns: boolean }
      athlete_delete_push_subscription: {
        Args: { p_athlete_id: string; p_endpoint: string }
        Returns: undefined
      }
      athlete_log_assignment: {
        Args: {
          p_assignment_id: string
          p_feedback: string
          p_feeling?: string
          p_rpe?: number
          p_status: string
        }
        Returns: undefined
      }
      athlete_mark_channel_read: {
        Args: { p_athlete_id: string }
        Returns: number
      }
      athlete_mark_thread_read: {
        Args: { p_assignment_id?: string; p_athlete_id: string }
        Returns: number
      }
      athlete_physiology_fechar: {
        Args: { p_athlete_id: string; p_columnas: string[]; p_desde: string }
        Returns: undefined
      }
      athlete_post_message: {
        Args: {
          p_assignment_id?: string
          p_athlete_id: string
          p_attachment_bytes?: number
          p_attachment_duration_s?: number
          p_attachment_kind?: string
          p_attachment_mime?: string
          p_attachment_path?: string
          p_body: string
        }
        Returns: string
      }
      athlete_propose_threshold: {
        Args: {
          p_athlete_id: string
          p_cycling_decimal?: number
          p_discipline_id: number
          p_pace_seconds?: number
          p_source?: string
        }
        Returns: string
      }
      athlete_update_own_profile: {
        Args: {
          p_available_days?: number[]
          p_body_weight_kg?: number
          p_equipment_profile?: Json
          p_includes_gym?: boolean
          p_max_weekly_hours?: number
          p_min_weekly_hours?: number
          p_weekly_hours_target?: number
        }
        Returns: {
          available_days: number[] | null
          birthdate: string | null
          body_weight_kg: number | null
          coach_id: string
          coach_notes: string | null
          created_at: string
          email: string | null
          equipment_profile: Json | null
          first_name: string
          gender: string | null
          id: string
          includes_gym: boolean
          intervals_icu_athlete_id: string | null
          is_active: boolean
          is_test: boolean
          last_name: string
          max_weekly_hours: number | null
          menstrual_cycle_tracking: boolean
          min_weekly_hours: number | null
          modality: string
          performance_limiter_bike: string | null
          performance_limiter_run: string | null
          performance_limiter_swim: string | null
          photo_path: string | null
          pool_length_m: number | null
          recovery_cycle_weeks: number | null
          tecnica_natacion: Json | null
          user_id: string | null
          weekly_hours_target: number | null
        }
        SetofOptions: {
          from: "*"
          to: "athletes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      athlete_upsert_push_subscription: {
        Args: {
          p_athlete_id: string
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      auto_match_intervals_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      borrar_datos_alta: { Args: { p_alta: string }; Returns: string }
      coach_drop_push_subscription: {
        Args: { p_endpoint: string }
        Returns: undefined
      }
      coach_inbox_summary: {
        Args: never
        Returns: {
          athlete_id: string
          last_assignment_id: string
          last_at: string
          last_body: string
          last_broadcast_id: string
          last_sender_role: string
          total_count: number
          unread_count: number
        }[]
      }
      coach_push_targets: {
        Args: { p_athlete_ids: string[] }
        Returns: {
          athlete_id: string
          auth: string
          endpoint: string
          p256dh: string
        }[]
      }
      colgar_piezas_en_bloque_canonico: {
        Args: {
          p_block_id: number
          p_calentamiento_id: string
          p_tocar_calentamiento: boolean
          p_tocar_vuelta: boolean
          p_vuelta_id: string
        }
        Returns: number
      }
      create_workout_and_assign: {
        Args: { p_proposal_id: string }
        Returns: {
          assignment_id: string
          workout_id: number
        }[]
      }
      datos_para_completar: { Args: { p_codigo: string }; Returns: Json }
      enviar_alta:
        | {
            Args: { p_codigo: string; p_consentimiento: boolean; p_datos: Json }
            Returns: string
          }
        | {
            Args: {
              p_codigo: string
              p_consentimiento: boolean
              p_datos: Json
              p_version: string
            }
            Returns: string
          }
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
          structure_status: string
          target_duration_seconds: number
          target_volume_meters: number
          total_count: number
          variation_index: number
          zone_code: string
          zone_order: number
        }[]
      }
      fn_alta_es_de_grupo: { Args: { p_codigo: string }; Returns: boolean }
      fn_assignment_managed_by_coach: {
        Args: { p_assignment_id: string }
        Returns: boolean
      }
      fn_assignment_owned_by_athlete: {
        Args: { p_assignment_id: string }
        Returns: boolean
      }
      fn_athlete_is_self: { Args: { p_athlete_id: string }; Returns: boolean }
      fn_athlete_managed_by_coach: {
        Args: { p_athlete_id: string }
        Returns: boolean
      }
      fn_estado_codigo_alta: { Args: { p_codigo: string }; Returns: string }
      fn_group_slot_visible_to_athlete: {
        Args: { p_slot_id: string }
        Returns: boolean
      }
      fn_grupo_del_entrenador: {
        Args: { p_group_id: string }
        Returns: boolean
      }
      fn_grupo_path_group: {
        Args: { p_name: string }
        Returns: string
      }
      fn_injury_restriction_code_valid: {
        Args: { p_code: string }
        Returns: boolean
      }
      fn_injury_restrictions_valid: {
        Args: { p_codes: string[] }
        Returns: boolean
      }
      fn_is_coach_or_admin: { Args: never; Returns: boolean }
      fn_mesocycle_managed_by_coach: {
        Args: { p_meso_id: string }
        Returns: boolean
      }
      fn_mesocycle_owned_by_athlete: {
        Args: { p_meso_id: string }
        Returns: boolean
      }
      fn_microcycle_managed_by_coach: {
        Args: { p_mc_id: string }
        Returns: boolean
      }
      fn_microcycle_owned_by_athlete: {
        Args: { p_mc_id: string }
        Returns: boolean
      }
      fn_mis_carreras: { Args: never; Returns: string[] }
      fn_mis_grupos: { Args: never; Returns: string[] }
      fn_me_he_recuperado: {
        Args: { p_injury_id: string; p_si?: boolean }
        Returns: string
      }
      fn_mis_lesiones: {
        Args: never
        Returns: {
          alta_prevista: string
          athlete_id: string
          body_zone: string
          etapa_actual_id: string
          id: string
          nota_para_atleta: string
          resolved_on: string
          severity: string
          side: string
          started_on: string
          status: string
          tejido: string
          recuperacion_pedida_en: string
          recuperacion_rechazada_en: string
          title: string
        }[]
      }
      fn_periodization_managed_by_coach: {
        Args: { p_periodization_id: string }
        Returns: boolean
      }
      fn_periodization_owned_by_athlete: {
        Args: { p_periodization_id: string }
        Returns: boolean
      }
      fn_protected_microcycle_ids: {
        Args: { p_microcycle_ids: string[] }
        Returns: string[]
      }
      fn_session_owned_by_user: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      fn_session_readable_by_user: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      fn_session_visible_to_athlete: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      fn_trusted_coach_id: { Args: { p_coach_id: string }; Returns: string }
      get_blocks_with_all_tags: {
        Args: { p_tags: string[] }
        Returns: {
          block_id: number
        }[]
      }
      grupo_aplaudir: {
        Args: { p_item_id: string; p_item_tipo: string }
        Returns: number
      }
      grupo_borrar_comentario: {
        Args: { p_comentario_id: string }
        Returns: boolean
      }
      grupo_comentar: {
        Args: { p_cuerpo: string; p_item_id: string; p_item_tipo: string }
        Returns: string
      }
      grupo_comentarios_de: {
        Args: { p_item_id: string; p_item_tipo: string }
        Returns: {
          autor_es_entrenador: boolean
          autor_nombre: string
          creado_en: string
          cuerpo: string
          es_mio: boolean
          id: string
          puedo_borrar: boolean
        }[]
      }
      grupo_consentimientos: {
        Args: { p_group_id: string }
        Returns: {
          athlete_id: string
          comparte_entrenos: boolean
          comparte_insignias: boolean
          consentido_en: string
          consentimiento_version: string
          en_rankings: boolean
          es_menor: boolean
          nombre: string
        }[]
      }
      grupo_atletas_para_insignias: {
        Args: { p_secreto: string }
        Returns: {
          athlete_id: string
        }[]
      }
      grupo_estadisticas_para_insignias: {
        Args: {
          p_athlete_ids?: string[]
          p_hasta?: string
          p_secreto: string
          p_semanas?: number
        }
        Returns: {
          athlete_id: string
          ganadas: Json
          group_id: string
          meses: Json
          records: Json
          semanas: Json
        }[]
      }
      grupo_feed: {
        Args: { p_antes?: string; p_group_id?: string; p_limite?: number }
        Returns: {
          athlete_id: string
          cursor_feed: string
          deporte: string
          dia: string
          distancia_m: number
          duracion_s: number
          es_mio: boolean
          franja: string
          insignia_clave: string
          insignia_periodo: string
          item_id: string
          item_tipo: string
          n_aplausos: number
          n_comentarios: number
          nombre: string
          titulo: string
          yo_aplaudi: boolean
        }[]
      }
      grupo_guardar_ajustes: {
        Args: {
          p_athlete_id?: string
          p_comparte_entrenos: boolean
          p_comparte_insignias: boolean
          p_en_rankings: boolean
          p_version: string
        }
        Returns: undefined
      }
      grupo_insignias_de: {
        Args: { p_athlete_id?: string }
        Returns: {
          athlete_id: string
          clave: string
          detalle: Json
          ganada_en: string
          id: string
          periodo: string
        }[]
      }
      grupo_meta_semana: {
        Args: { p_group_id?: string; p_semana?: string }
        Returns: {
          alcanzada: boolean
          hechas: number
          meta_pct: number
          participantes: number
          pct: number
          planificadas: number
          semana: string
        }[]
      }
      grupo_mis_ajustes: {
        Args: never
        Returns: {
          athlete_id: string
          comparte_entrenos: boolean
          comparte_insignias: boolean
          consentido_en: string
          consentimiento_version: string
          en_rankings: boolean
          es_menor: boolean
          group_id: string
          group_nombre: string
        }[]
      }
      grupo_mis_estadisticas_para_insignias: {
        Args: { p_hasta?: string; p_semanas?: number }
        Returns: {
          athlete_id: string
          ganadas: Json
          group_id: string
          meses: Json
          records: Json
          semanas: Json
        }[]
      }
      grupo_otorgar_insignias: {
        Args: { p_insignias: Json; p_secreto: string }
        Returns: {
          athlete_id: string
          clave: string
          detalle: Json
          ganada_en: string
          id: string
          periodo: string
        }[]
      }
      grupo_push_destinos_cron: {
        Args: { p_athlete_ids: string[]; p_secreto: string }
        Returns: {
          athlete_id: string
          auth: string
          endpoint: string
          p256dh: string
        }[]
      }
      grupo_push_destinos_grupo: {
        Args: { p_group_id: string }
        Returns: {
          athlete_id: string
          auth: string
          endpoint: string
          p256dh: string
        }[]
      }
      grupo_push_destinos_item: {
        Args: {
          p_autor_user_id?: string
          p_item_id: string
          p_item_tipo: string
          p_motivo: string
          p_secreto?: string
        }
        Returns: {
          athlete_id: string
          auth: string
          autores: string[]
          endpoint: string
          p256dh: string
          titulo_item: string
          total_autores: number
        }[]
      }
      grupo_push_soltar: {
        Args: { p_endpoint: string; p_secreto?: string }
        Returns: undefined
      }
      grupo_push_soltar_cron: {
        Args: { p_endpoint: string; p_secreto: string }
        Returns: undefined
      }
      grupo_quitar_aplauso: {
        Args: { p_item_id: string; p_item_tipo: string }
        Returns: number
      }
      grupo_rankings_semana: {
        Args: { p_group_id?: string; p_semana?: string }
        Returns: {
          athlete_id: string
          es_mio: boolean
          nombre: string
          puesto: number
          ranking: string
          valor: number
        }[]
      }
      grupo_tablon_borrar: {
        Args: { p_id: string }
        Returns: string
      }
      grupo_tablon_fijar: {
        Args: { p_fijado: boolean; p_id: string }
        Returns: boolean
      }
      grupo_tablon_leer: {
        Args: { p_group_id?: string; p_limite?: number }
        Returns: {
          adjunto_mime: string
          adjunto_path: string
          coach_nombre: string
          creado_en: string
          cuerpo: string
          fijado: boolean
          group_id: string
          id: string
        }[]
      }
      grupo_tablon_publicar: {
        Args: {
          p_adjunto_bytes?: number
          p_adjunto_mime?: string
          p_adjunto_path?: string
          p_cuerpo: string
          p_fijado?: boolean
          p_group_id: string
        }
        Returns: string
      }
      guardar_series_de_pieza_compartida: {
        Args: {
          p_bloques_esperados: number
          p_nombre: string
          p_notas: string
          p_series: Json
          p_session_id: string
        }
        Returns: number
      }
      icu_can_manage_athlete: {
        Args: { p_athlete_id: string }
        Returns: boolean
      }
      icu_disconnect: { Args: { p_athlete_id: string }; Returns: undefined }
      icu_emparejado_candidatos: {
        Args: { p_secret: string }
        Returns: {
          athlete_id: string
          email: string
          first_name: string
          icu_athlete_id: string
          last_name: string
        }[]
      }
      icu_emparejado_enlazar: {
        Args: {
          p_athlete_id: string
          p_icu_athlete_id: string
          p_secret: string
        }
        Returns: boolean
      }
      icu_emparejado_plataformas: {
        Args: { p_athlete_id: string; p_platforms: Json; p_secret: string }
        Returns: undefined
      }
      icu_get_token: { Args: { p_athlete_id: string }; Returns: string }
      icu_save_connection: {
        Args: {
          p_access_token: string
          p_athlete_id: string
          p_icu_athlete_id: string
          p_scope: string
        }
        Returns: undefined
      }
      icu_save_platforms: {
        Args: { p_athlete_id: string; p_platforms: Json }
        Returns: undefined
      }
      icu_status: {
        Args: { p_athlete_id: string }
        Returns: {
          connected_at: string
          has_token: boolean
          platforms: Json
          platforms_checked_at: string
          scope: string
        }[]
      }
      icu_traida_al_momento: {
        Args: { p_athlete_id: string; p_secret: string; p_segundos: number }
        Returns: boolean
      }
      icu_traida_atletas: {
        Args: { p_secret: string }
        Returns: {
          athlete_id: string
          icu_athlete_id: string
        }[]
      }
      icu_traida_carga: {
        Args: { p_athlete_id: string; p_cargas: Json; p_secret: string }
        Returns: number
      }
      icu_traida_contexto_carga: {
        Args: { p_athlete_id: string; p_ids: string[]; p_secret: string }
        Returns: Json
      }
      icu_traida_detalle: {
        Args: {
          p_activity_id: string
          p_athlete_id: string
          p_laps: Json
          p_max_watts?: number
          p_secret: string
          p_streams: Json
        }
        Returns: boolean
      }
      icu_traida_guardar: {
        Args: {
          p_athlete_id: string
          p_filas: Json
          p_secret: string
          p_zonas?: Json
        }
        Returns: number
      }
      icu_traida_resolver: {
        Args: { p_icu_athlete_id: string; p_secret: string }
        Returns: string
      }
      icu_traida_sin_streams: {
        Args: { p_athlete_id: string; p_ids: string[]; p_secret: string }
        Returns: string[]
      }
      icu_traida_traza: {
        Args: {
          p_activity_id: string
          p_athlete_id: string
          p_secret: string
          p_traza: Json
        }
        Returns: boolean
      }
      icu_traida_turno: {
        Args: { p_secret: string; p_segundos: number; p_soltar?: boolean }
        Returns: boolean
      }
      match_knowledge_chunks: {
        Args: {
          filter_category?: string
          filter_methodology?: string
          filter_sport?: string
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          category: string
          content: string
          document_edition: string
          document_effective_on: string
          document_id: string
          document_title: string
          heading: string
          id: string
          methodology_code: string
          similarity: number
          sport_code: string
        }[]
      }
      orchestrate_meso_commit: {
        Args: {
          p_coach_id: string
          p_mesocycle_id: string
          p_microcycles: Json
        }
        Returns: Json
      }
      renombrar_pieza_de_calentamiento: {
        Args: { p_nombre: string; p_session_id: string }
        Returns: string
      }
      seed_microcycle_plan_volume: {
        Args: {
          p_coach_id: string
          p_overwrite?: boolean
          p_periodization_id: string
          p_rows: Json
        }
        Returns: number
      }
      undo_accept_proposal: {
        Args: { p_proposal_id: string }
        Returns: boolean
      }
      upsert_athlete_family_progress: {
        Args: {
          p_athlete_id: string
          p_family_id: string
          p_inferred: boolean
          p_microcycle_id?: string
          p_new_level: number
        }
        Returns: undefined
      }
      upsert_athlete_field_atomic: {
        Args: {
          p_athlete_id: string
          p_field_name: string
          p_new_value: Json
          p_updated_by: string
          p_updated_by_role: string
        }
        Returns: Json
      }
      validar_codigo_alta: { Args: { p_codigo: string }; Returns: string }
      rgpd_borrar_atleta: { Args: { p_athlete_id: string }; Returns: Json }
      rgpd_mis_consentimientos: {
        Args: never
        Returns: {
          consentimiento_salud: boolean
          consentimiento_salud_en: string
          consentimiento_version: string | null
          creada_en: string
          datos: Json
          datos_borrados_en: string | null
          estado: string
          resuelta_en: string | null
          tutor_nombre: string | null
        }[]
      }
      rgpd_purga: {
        Args: {
          p_alta_resuelta_antes_de: string
          p_baja_antes_de: string
          p_secret: string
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
  public: {
    Enums: {},
  },
} as const

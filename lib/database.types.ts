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
    PostgrestVersion: "14.18"
  }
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
      activity_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          meta: Json
          target_id: string | null
          target_type: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          meta?: Json
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          meta?: Json
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      badges: {
        Row: {
          earned_at: string
          level: number
          person_id: string
        }
        Insert: {
          earned_at?: string
          level: number
          person_id: string
        }
        Update: {
          earned_at?: string
          level?: number
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "badges_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      banned_email_hashes: {
        Row: {
          banned_at: string
          email_hash: string
        }
        Insert: {
          banned_at?: string
          email_hash: string
        }
        Update: {
          banned_at?: string
          email_hash?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          active: boolean
          area: string
          id: string
          is_sample: boolean
          name: string
          neighbour_slugs: string[]
          slug: string
          sort_order: number
        }
        Insert: {
          active?: boolean
          area: string
          id?: string
          is_sample?: boolean
          name: string
          neighbour_slugs?: string[]
          slug: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          area?: string
          id?: string
          is_sample?: boolean
          name?: string
          neighbour_slugs?: string[]
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      categories: {
        Row: {
          icon: string
          id: string
          is_valuable: boolean
          name: string
          question_suggestions: string[]
          slug: string
          sort_order: number
        }
        Insert: {
          icon: string
          id?: string
          is_valuable?: boolean
          name: string
          question_suggestions?: string[]
          slug: string
          sort_order?: number
        }
        Update: {
          icon?: string
          id?: string
          is_valuable?: boolean
          name?: string
          question_suggestions?: string[]
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      claims: {
        Row: {
          answer: string
          approved_at: string | null
          attempt: number
          claimant_id: string
          collect_reminded_at: string | null
          created_at: string
          decided_at: string | null
          decision_note: string | null
          follow_up_answer: string | null
          follow_up_answered_at: string | null
          follow_up_question: string | null
          found_post_id: string
          id: string
          lost_report_id: string | null
          note: string | null
          reminded_24h_at: string | null
          reminded_72h_at: string | null
          status: string
        }
        Insert: {
          answer: string
          approved_at?: string | null
          attempt: number
          claimant_id: string
          collect_reminded_at?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          follow_up_answer?: string | null
          follow_up_answered_at?: string | null
          follow_up_question?: string | null
          found_post_id: string
          id?: string
          lost_report_id?: string | null
          note?: string | null
          reminded_24h_at?: string | null
          reminded_72h_at?: string | null
          status?: string
        }
        Update: {
          answer?: string
          approved_at?: string | null
          attempt?: number
          claimant_id?: string
          collect_reminded_at?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          follow_up_answer?: string | null
          follow_up_answered_at?: string | null
          follow_up_question?: string | null
          found_post_id?: string
          id?: string
          lost_report_id?: string | null
          note?: string | null
          reminded_24h_at?: string | null
          reminded_72h_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "claims_claimant_id_fkey"
            columns: ["claimant_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: false
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_lost_report_id_fkey"
            columns: ["lost_report_id"]
            isOneToOne: false
            referencedRelation: "lost_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      desks: {
        Row: {
          active: boolean
          block_id: string
          hours: string
          id: string
          is_sample: boolean
          kind: string
          last_checked_on: string | null
          name: string
          permission_noted_on: string | null
          where_in_block: string
        }
        Insert: {
          active?: boolean
          block_id: string
          hours: string
          id?: string
          is_sample?: boolean
          kind: string
          last_checked_on?: string | null
          name: string
          permission_noted_on?: string | null
          where_in_block: string
        }
        Update: {
          active?: boolean
          block_id?: string
          hours?: string
          id?: string
          is_sample?: boolean
          kind?: string
          last_checked_on?: string | null
          name?: string
          permission_noted_on?: string | null
          where_in_block?: string
        }
        Relationships: [
          {
            foreignKeyName: "desks_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      email_pause: {
        Row: {
          id: number
          paused_until: string | null
          reason: string | null
          updated_at: string
        }
        Insert: {
          id?: number
          paused_until?: string | null
          reason?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          paused_until?: string | null
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      found_post_secrets: {
        Row: {
          answer: string
          found_post_id: string
        }
        Insert: {
          answer: string
          found_post_id: string
        }
        Update: {
          answer?: string
          found_post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "found_post_secrets_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: true
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      found_posts: {
        Row: {
          block_id: string
          category_id: string
          closes_at: string
          created_at: string
          desk_id: string | null
          feed_until: string | null
          finder_id: string | null
          finder_unresponsive: boolean
          found_at: string
          hidden_at: string | null
          hidden_question: string | null
          id: string
          id_initial: string | null
          item_name: string | null
          is_sample: boolean
          last_nudged_at: string | null
          nudged_day30_at: string | null
          nudged_day7_at: string | null
          photo_is_private: boolean
          photo_path: string | null
          room_spot: string | null
          seconds_to_post: number | null
          seeded_by_founder: boolean
          short_id: string
          status: string
          status_before_hidden: string | null
          thumb_path: string | null
        }
        Insert: {
          block_id: string
          category_id: string
          closes_at: string
          created_at?: string
          desk_id?: string | null
          feed_until?: string | null
          finder_id?: string | null
          finder_unresponsive?: boolean
          found_at?: string
          hidden_at?: string | null
          hidden_question?: string | null
          id?: string
          id_initial?: string | null
          item_name?: string | null
          is_sample?: boolean
          last_nudged_at?: string | null
          nudged_day30_at?: string | null
          nudged_day7_at?: string | null
          photo_is_private?: boolean
          photo_path?: string | null
          room_spot?: string | null
          seconds_to_post?: number | null
          seeded_by_founder?: boolean
          short_id?: string
          status?: string
          status_before_hidden?: string | null
          thumb_path?: string | null
        }
        Update: {
          block_id?: string
          category_id?: string
          closes_at?: string
          created_at?: string
          desk_id?: string | null
          feed_until?: string | null
          finder_id?: string | null
          finder_unresponsive?: boolean
          found_at?: string
          hidden_at?: string | null
          hidden_question?: string | null
          id?: string
          id_initial?: string | null
          item_name?: string | null
          is_sample?: boolean
          last_nudged_at?: string | null
          nudged_day30_at?: string | null
          nudged_day7_at?: string | null
          photo_is_private?: boolean
          photo_path?: string | null
          room_spot?: string | null
          seconds_to_post?: number | null
          seeded_by_founder?: boolean
          short_id?: string
          status?: string
          status_before_hidden?: string | null
          thumb_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "found_posts_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "found_posts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "found_posts_desk_id_fkey"
            columns: ["desk_id"]
            isOneToOne: false
            referencedRelation: "desks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "found_posts_finder_id_fkey"
            columns: ["finder_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founder_alerts: {
        Row: {
          created_at: string
          emailed_at: string | null
          found_post_id: string | null
          id: string
          kind: string
          meta: Json
          resolved_at: string | null
        }
        Insert: {
          created_at?: string
          emailed_at?: string | null
          found_post_id?: string | null
          id?: string
          kind: string
          meta?: Json
          resolved_at?: string | null
        }
        Update: {
          created_at?: string
          emailed_at?: string | null
          found_post_id?: string | null
          id?: string
          kind?: string
          meta?: Json
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "founder_alerts_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: false
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      lost_report_blocks: {
        Row: {
          block_id: string
          lost_report_id: string
        }
        Insert: {
          block_id: string
          lost_report_id: string
        }
        Update: {
          block_id?: string
          lost_report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lost_report_blocks_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lost_report_blocks_lost_report_id_fkey"
            columns: ["lost_report_id"]
            isOneToOne: false
            referencedRelation: "lost_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      lost_reports: {
        Row: {
          category_id: string
          closed_at: string | null
          created_at: string
          description: string | null
          description_updated_at: string | null
          expires_at: string
          id: string
          lost_from: string
          lost_to: string
          owner_id: string
          reminded_at: string | null
          status: string
        }
        Insert: {
          category_id: string
          closed_at?: string | null
          created_at?: string
          description?: string | null
          description_updated_at?: string | null
          expires_at?: string
          id?: string
          lost_from: string
          lost_to: string
          owner_id: string
          reminded_at?: string | null
          status?: string
        }
        Update: {
          category_id?: string
          closed_at?: string | null
          created_at?: string
          description?: string | null
          description_updated_at?: string | null
          expires_at?: string
          id?: string
          lost_from?: string
          lost_to?: string
          owner_id?: string
          reminded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lost_reports_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lost_reports_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          dismissed_by_owner: boolean
          found_post_id: string
          id: string
          lost_report_id: string
          notified_at: string | null
        }
        Insert: {
          created_at?: string
          dismissed_by_owner?: boolean
          found_post_id: string
          id?: string
          lost_report_id: string
          notified_at?: string | null
        }
        Update: {
          created_at?: string
          dismissed_by_owner?: boolean
          found_post_id?: string
          id?: string
          lost_report_id?: string
          notified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: false
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_lost_report_id_fkey"
            columns: ["lost_report_id"]
            isOneToOne: false
            referencedRelation: "lost_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          claim_id: string
          created_at: string
          id: string
          read_at: string | null
          sender_id: string
        }
        Insert: {
          body: string
          claim_id: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_id?: string
        }
        Update: {
          body?: string
          claim_id?: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          emailed_at: string | null
          id: string
          link: string
          pushed_at: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          link: string
          pushed_at?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          link?: string
          pushed_at?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          age_ok_at: string | null
          claims_paused_until: string | null
          created_at: string
          email_on: boolean
          first_name: string | null
          id: string
          on_returners_list: boolean
          points: number
          push_on: boolean
          status: string
        }
        Insert: {
          age_ok_at?: string | null
          claims_paused_until?: string | null
          created_at?: string
          email_on?: boolean
          first_name?: string | null
          id: string
          on_returners_list?: boolean
          points?: number
          push_on?: boolean
          status?: string
        }
        Update: {
          age_ok_at?: string | null
          claims_paused_until?: string | null
          created_at?: string
          email_on?: boolean
          first_name?: string | null
          id?: string
          on_returners_list?: boolean
          points?: number
          push_on?: boolean
          status?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          about_id: string | null
          created_at: string
          found_post_id: string | null
          id: string
          note: string | null
          reason: string
          reporter_id: string
          status: string
          target_id: string
          target_type: string
        }
        Insert: {
          about_id?: string | null
          created_at?: string
          found_post_id?: string | null
          id?: string
          note?: string | null
          reason: string
          reporter_id: string
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          about_id?: string | null
          created_at?: string
          found_post_id?: string | null
          id?: string
          note?: string | null
          reason?: string
          reporter_id?: string
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_about_id_fkey"
            columns: ["about_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: false
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      returns: {
        Row: {
          badge_level: number | null
          claim_id: string | null
          disputed: boolean
          finder_id: string | null
          found_post_id: string | null
          id: string
          marked_at: string
          marked_by: string
          owner_confirmed_at: string | null
          owner_id: string | null
          points_given: number
          removed_at: string | null
          thank_you: string | null
        }
        Insert: {
          badge_level?: number | null
          claim_id?: string | null
          disputed?: boolean
          finder_id?: string | null
          found_post_id?: string | null
          id?: string
          marked_at?: string
          marked_by: string
          owner_confirmed_at?: string | null
          owner_id?: string | null
          points_given?: number
          removed_at?: string | null
          thank_you?: string | null
        }
        Update: {
          badge_level?: number | null
          claim_id?: string | null
          disputed?: boolean
          finder_id?: string | null
          found_post_id?: string | null
          id?: string
          marked_at?: string
          marked_by?: string
          owner_confirmed_at?: string | null
          owner_id?: string | null
          points_given?: number
          removed_at?: string | null
          thank_you?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "returns_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: true
            referencedRelation: "claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_finder_id_fkey"
            columns: ["finder_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_found_post_id_fkey"
            columns: ["found_post_id"]
            isOneToOne: true
            referencedRelation: "found_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      public_found_posts: {
        Row: {
          block_id: string | null
          category_id: string | null
          closes_at: string | null
          created_at: string | null
          desk_id: string | null
          feed_until: string | null
          finder_unresponsive: boolean | null
          found_at: string | null
          id_initial: string | null
          item_name: string | null
          photo_path: string | null
          room_spot: string | null
          short_id: string | null
          status: string | null
          thumb_path: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      answer_follow_up: {
        Args: { p_answer: string; p_claim_id: string }
        Returns: undefined
      }
      approve_claim: { Args: { p_claim_id: string }; Returns: undefined }
      ask_follow_up: {
        Args: { p_claim_id: string; p_question: string }
        Returns: undefined
      }
      close_lost_report: {
        Args: { p_report_id: string; p_status: string }
        Returns: undefined
      }
      confirm_return: {
        Args: { p_claim_id: string }
        Returns: {
          badge_level: number
          outcome: string
          points_given: number
          return_id: string
        }[]
      }
      count_lost_near: {
        Args: { p_block_id: string; p_category_id: string }
        Returns: number
      }
      count_post_matches: { Args: { p_post_id: string }; Returns: number }
      create_found_post: {
        Args: {
          p_answer: string
          p_block_id: string
          p_category_id: string
          p_desk_id: string
          p_hidden_question: string
          p_id: string
          p_id_initial: string
          p_item_name?: string
          p_room_spot: string
          p_seconds_to_post: number
          p_status: string
        }
        Returns: {
          post_id: string
          post_short_id: string
        }[]
      }
      dismiss_match: {
        Args: { p_report_id: string; p_short_id: string }
        Returns: undefined
      }
      dispute_return: { Args: { p_claim_id: string }; Returns: undefined }
      extend_lost_report: { Args: { p_report_id: string }; Returns: string }
      get_chat: {
        Args: { p_claim_id: string }
        Returns: {
          block_id: string
          blocked: boolean
          category_id: string
          claim_id: string
          claim_status: string
          desk_id: string
          found_post_id: string
          i_blocked: boolean
          is_finder: boolean
          other_first_name: string
          photo_is_private: boolean
          photo_path: string
          post_status: string
          short_id: string
          thumb_path: string
        }[]
      }
      get_claim_question: {
        Args: { p_short_id: string }
        Returns: {
          finder_first_name: string
          is_id_card: boolean
          is_own: boolean
          question: string
        }[]
      }
      get_looking_for: {
        Args: never
        Returns: {
          block_id: string
          category_id: string
          lost_from: string
          lost_to: string
          people: number
        }[]
      }
      get_my_chats: {
        Args: never
        Returns: {
          claim_id: string
          found_post_id: string
          is_finder: boolean
          other_first_name: string
          unread: number
        }[]
      }
      get_my_claims: {
        Args: { p_short_id?: string }
        Returns: {
          answer: string
          attempt: number
          block_id: string
          category_id: string
          closes_at: string
          created_at: string
          decided_at: string
          decision_note: string
          desk_id: string
          finder_first_name: string
          follow_up_answer: string
          follow_up_question: string
          found_post_id: string
          id: string
          note: string
          photo_is_private: boolean
          photo_path: string
          post_status: string
          room_spot: string
          short_id: string
          status: string
          thumb_path: string
        }[]
      }
      get_my_lost_matches: {
        Args: never
        Returns: {
          block_id: string
          category_id: string
          closes_at: string
          created_at: string
          desk_id: string
          found_at: string
          id_initial: string
          lost_report_id: string
          photo_path: string
          room_spot: string
          short_id: string
          status: string
          thumb_path: string
        }[]
      }
      get_post_claims: {
        Args: { p_post_id: string }
        Returns: {
          answer: string
          attempt: number
          claimant_first_name: string
          created_at: string
          decided_at: string
          follow_up_answer: string
          follow_up_question: string
          id: string
          note: string
          status: string
          written_before: string
        }[]
      }
      get_return_count: { Args: never; Returns: number }
      get_returners: {
        Args: never
        Returns: {
          badge_level: number
          first_name: string
          month: string
          return_count: number
        }[]
      }
      keep_found_post: { Args: { p_post_id: string }; Returns: string }
      mark_chat_read: { Args: { p_claim_id: string }; Returns: undefined }
      mark_returned: {
        Args: { p_claim_id: string }
        Returns: {
          badge_level: number
          outcome: string
          points_given: number
          return_id: string
        }[]
      }
      my_open_chat_count: { Args: never; Returns: number }
      post_is_hidden: { Args: { p_short_id: string }; Returns: boolean }
      prepare_account_deletion: {
        Args: { p_user_id: string }
        Returns: {
          claims: number
          lost_reports: number
          open_chats: number
          posts: number
        }[]
      }
      reject_claim: { Args: { p_claim_id: string }; Returns: undefined }
      report_content: {
        Args: {
          p_note: string
          p_reason: string
          p_ref: string
          p_target_type: string
        }
        Returns: {
          earlier_scam_reports: number
          founder_alert_id: string
          message_body: string
          outcome: string
          post_hidden: boolean
          post_reports: number
          report_id: string
          short_id: string
        }[]
      }
      returners_at: {
        Args: { p_now: string }
        Returns: {
          badge_level: number
          first_name: string
          month: string
          return_count: number
        }[]
      }
      save_lost_report: {
        Args: {
          p_block_ids: string[]
          p_category_id: string
          p_description: string
          p_lost_from: string
          p_lost_to: string
        }
        Returns: {
          matches: number
          outcome: string
          report_id: string
        }[]
      }
      search_found_posts: {
        Args: {
          p_block_ids: string[]
          p_category_id: string
          p_lost_from: string
          p_lost_to: string
        }
        Returns: {
          block_id: string
          category_id: string
          closes_at: string
          created_at: string
          desk_id: string
          found_at: string
          id_initial: string
          photo_path: string
          room_spot: string
          short_id: string
          status: string
          thumb_path: string
        }[]
      }
      send_thank_you: {
        Args: { p_claim_id: string; p_text: string }
        Returns: undefined
      }
      set_block: {
        Args: { p_block: boolean; p_claim_id: string }
        Returns: string
      }
      submit_claim: {
        Args: { p_answer: string; p_note: string; p_short_id: string }
        Returns: {
          claim_id: string
          outcome: string
          paused_until: string
        }[]
      }
      tick_apply: {
        Args: { p_id: string; p_kind: string; p_now: string }
        Returns: boolean
      }
      update_found_post: {
        Args: {
          p_answer: string
          p_desk_id: string
          p_hidden_question: string
          p_id: string
          p_room_spot: string
          p_status: string
        }
        Returns: undefined
      }
      update_lost_report: {
        Args: {
          p_block_ids: string[]
          p_description: string
          p_lost_from: string
          p_lost_to: string
          p_report_id: string
        }
        Returns: number
      }
      weekly_numbers: {
        Args: { p_now: string }
        Returns: {
          last_7_days: number
          metric: string
          note: string
          previous_7_days: number
          sort: number
        }[]
      }
      withdraw_claim: { Args: { p_claim_id: string }; Returns: undefined }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

export type Recurrence =
  | "none"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "custom";

export interface User {
  id: string;
  line_user_id: string;
  display_name: string | null;
  picture_url: string | null;
  created_at: string;
}

export interface Asset {
  id: string;
  user_id: string;
  name: string;
  category: string;
  item_name: string | null;
  subcategory: string | null;
  notes: string | null;
  purchase_price: number | null;
  created_at: string;
  updated_at: string;
}

export interface Reminder {
  id: string;
  asset_id: string;
  due_date: string; // ISO date string YYYY-MM-DD
  recurrence: Recurrence;
  recurrence_value: number;
  recurrence_unit: "days" | "weeks" | "months" | "years";
  advance_notice_days: number[];
  last_sent_at: string | null;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface AssetWithReminder extends Asset {
  reminders: Reminder[];
}

export interface LoginToken {
  token_hash: string;
  user_id: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      users: {
        Row: User;
        Insert: Omit<User, "id" | "created_at">;
        Update: Partial<Omit<User, "id" | "created_at">>;
        Relationships: [];
      };
      assets: {
        Row: Asset;
        Insert: Omit<Asset, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Asset, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      reminders: {
        Row: Reminder;
        Insert: Omit<Reminder, "id" | "created_at" | "last_sent_at" | "completed_at"> &
          Partial<Pick<Reminder, "last_sent_at" | "completed_at">>;
        Update: Partial<Omit<Reminder, "id" | "created_at">>;
        Relationships: [];
      };
      login_tokens: {
        Row: LoginToken;
        Insert: Omit<LoginToken, "created_at" | "used_at"> & Partial<Pick<LoginToken, "used_at">>;
        Update: Partial<LoginToken>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

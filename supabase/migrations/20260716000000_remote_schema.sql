


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_default_categories"("uid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into categories (user_id, name, type, color, sort_order) values
    (uid, 'バイト', 'income', '#2d6a4f', 1),
    (uid, 'その他収入', 'income', '#34d399', 2),
    (uid, '食費', 'expense', '#f59e0b', 1),
    (uid, '美容・コスメ', 'expense', '#ec4899', 2),
    (uid, 'ファッション', 'expense', '#8b5cf6', 3),
    (uid, '娯楽・趣味', 'expense', '#3b82f6', 4),
    (uid, '交通費', 'expense', '#6b7280', 5),
    (uid, '通信費', 'expense', '#10b981', 6),
    (uid, '日用品', 'expense', '#f97316', 7),
    (uid, '医療・薬', 'expense', '#ef4444', 8),
    (uid, '交際費', 'expense', '#a78bfa', 9),
    (uid, 'その他支出', 'expense', '#9ca3af', 10),
    (uid, '生活防衛費', 'saving', '#2d6a4f', 1),
    (uid, 'NISA', 'saving', '#b8860b', 2),
    (uid, '東京移住費', 'saving', '#1d4e8f', 3),
    (uid, 'イベント積み立て', 'saving', '#c2185b', 4),
    (uid, 'その他貯金', 'saving', '#60a5fa', 5);
end;
$$;


ALTER FUNCTION "public"."insert_default_categories"("uid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_default_goals"("uid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into goals (user_id, label, target_amount, color, priority, keyword, due_date, is_event) values
    (uid, '🛡️ 生活防衛費', 500000, '#2d6a4f', 1, '生活防衛費', null, false),
    (uid, '🗼 東京移住費', 1250000, '#1d4e8f', 2, '東京移住費', '2029年', false),
    (uid, '📈 NISA（年間）', 120000, '#b8860b', 3, 'NISA', null, false),
    (uid, '🗼 東京旅行', 40000, '#b8860b', 1, '東京旅行', '2026年8月', true),
    (uid, '🎃 USJハロウィン', 50000, '#f97316', 2, 'USJ', '2026年10月中旬', true),
    (uid, '💝 彼氏の誕生日', 50000, '#c2185b', 3, '誕生日', '2027年3月9日', true),
    (uid, '🇰🇷 韓国旅行', 160000, '#5e35b1', 4, '韓国', '東京移住後', true);
end;
$$;


ALTER FUNCTION "public"."insert_default_goals"("uid" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."assets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "type" "text" NOT NULL,
    "balance" numeric DEFAULT 0,
    "color" "text" DEFAULT '#2d6a4f'::"text",
    "icon" "text" DEFAULT '💰'::"text",
    "sort_order" integer DEFAULT 99,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "include_in_balance" boolean DEFAULT true
);


ALTER TABLE "public"."assets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."budgets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "category" "text" NOT NULL,
    "amount" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."budgets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "name" "text" NOT NULL,
    "type" "text" NOT NULL,
    "color" "text" DEFAULT '#9a918a'::"text" NOT NULL,
    "sort_order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "budget" integer,
    "icon" "text"
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."challenges" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "label" "text" NOT NULL,
    "done" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."challenges" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."credit_cards" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text" DEFAULT '#c8553d'::"text",
    "billing_day" integer DEFAULT 26,
    "billing_asset_id" "uuid",
    "sort_order" integer DEFAULT 99,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."credit_cards" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."favorites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "memo" "text" NOT NULL,
    "category" "text" NOT NULL,
    "amount" integer,
    "type" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."favorites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."friend_comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_user_id" "uuid",
    "to_user_id" "uuid",
    "content" "text",
    "stamp" "text",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "read_at" timestamp with time zone
);


ALTER TABLE "public"."friend_comments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."friend_reactions" (
    "from_user_id" "uuid" NOT NULL,
    "to_user_id" "uuid" NOT NULL
);


ALTER TABLE "public"."friend_reactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."friend_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_user_id" "uuid" NOT NULL,
    "to_user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "friend_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."friend_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."friendships" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "requester_id" "uuid",
    "receiver_id" "uuid",
    "status" "text" DEFAULT 'pending'::"text",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "friend_group" "text" DEFAULT 'friends'::"text",
    "close_request_by" "uuid",
    "close_status" "text" DEFAULT 'none'::"text"
);


ALTER TABLE "public"."friendships" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."goals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "label" "text" NOT NULL,
    "target_amount" integer NOT NULL,
    "color" "text" DEFAULT '#2d6a4f'::"text",
    "priority" integer DEFAULT 0,
    "goal_type" "text" DEFAULT 'saving'::"text",
    "keyword" "text",
    "due_date" "text",
    "is_event" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."goals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."invite_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "token" "text" DEFAULT ("gen_random_uuid"())::"text",
    "created_by" "uuid",
    "used_by" "uuid",
    "expires_at" timestamp without time zone DEFAULT ("now"() + '24:00:00'::interval),
    "used_at" timestamp without time zone,
    "created_at" timestamp without time zone DEFAULT "now"()
);


ALTER TABLE "public"."invite_tokens" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_histories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "paid_at" timestamp with time zone DEFAULT "now"(),
    "asset_id" "uuid",
    "amount" integer NOT NULL,
    "memo" "text",
    "transaction_ids" "uuid"[] DEFAULT '{}'::"uuid"[]
);


ALTER TABLE "public"."payment_histories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_services" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "color" "text" DEFAULT '#c8553d'::"text",
    "sort_order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "payment_services_kind_check" CHECK (("kind" = ANY (ARRAY['credit_card'::"text", 'deferred'::"text"])))
);


ALTER TABLE "public"."payment_services" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "avatar_emoji" "text" DEFAULT '🐱'::"text",
    "display_name" "text",
    "dark_mode" boolean DEFAULT false,
    "credit_payday" integer DEFAULT 25,
    "salary_amount" integer DEFAULT 0,
    "savings_goal" integer DEFAULT 50000,
    "payday" integer DEFAULT 25,
    "job_title" "text",
    "company" "text",
    "saving_rate_goal" integer DEFAULT 30,
    "show_credit_info" boolean DEFAULT true,
    "carryover_enabled" boolean DEFAULT false,
    "goals_initialized" boolean DEFAULT false,
    "categories_initialized" boolean DEFAULT false,
    "hide_amounts" boolean DEFAULT false,
    "accent_color" "text" DEFAULT 'rose'::"text",
    "avatar_url" "text"
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."progress_friend_reactions" (
    "from_user_id" "uuid" NOT NULL,
    "to_user_id" "uuid" NOT NULL
);


ALTER TABLE "public"."progress_friend_reactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."progress_friend_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_user_id" "uuid" NOT NULL,
    "to_user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "progress_friend_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."progress_friend_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."progress_profiles" (
    "id" "uuid" NOT NULL,
    "email" "text",
    "display_name" "text",
    "friend_code" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."progress_profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."progress_user_data" (
    "id" "uuid" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."progress_user_data" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recurring_schedules" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "amount" integer NOT NULL,
    "category" "text",
    "payment_day" integer NOT NULL,
    "payment_months" integer DEFAULT 1,
    "asset_id" "uuid",
    "credit_card" "text",
    "is_credit" boolean DEFAULT false,
    "is_active" boolean DEFAULT true,
    "last_paid_month" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."recurring_schedules" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "type" "text" NOT NULL,
    "amount" integer NOT NULL,
    "category" "text" NOT NULL,
    "memo" "text",
    "date" "date" NOT NULL,
    "is_credit" boolean DEFAULT false,
    "billing_month" "text",
    "is_paid" boolean DEFAULT false,
    "is_recurring" boolean DEFAULT false,
    "recurring_months" integer,
    "recurring_end_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "credit_card" "text",
    "asset_id" "uuid",
    "updated_at" timestamp with time zone,
    "payment_ref_ids" "uuid"[] DEFAULT '{}'::"uuid"[],
    "receipt_url" "text"
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "payday" integer DEFAULT 25,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."user_settings" OWNER TO "postgres";


ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budgets"
    ADD CONSTRAINT "budgets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budgets"
    ADD CONSTRAINT "budgets_user_id_category_key" UNIQUE ("user_id", "category");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."challenges"
    ADD CONSTRAINT "challenges_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."credit_cards"
    ADD CONSTRAINT "credit_cards_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friend_comments"
    ADD CONSTRAINT "friend_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friend_reactions"
    ADD CONSTRAINT "friend_reactions_pkey" PRIMARY KEY ("from_user_id", "to_user_id");



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_from_user_id_to_user_id_key" UNIQUE ("from_user_id", "to_user_id");



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_requester_id_receiver_id_key" UNIQUE ("requester_id", "receiver_id");



ALTER TABLE ONLY "public"."goals"
    ADD CONSTRAINT "goals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invite_tokens"
    ADD CONSTRAINT "invite_tokens_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invite_tokens"
    ADD CONSTRAINT "invite_tokens_token_key" UNIQUE ("token");



ALTER TABLE ONLY "public"."payment_histories"
    ADD CONSTRAINT "payment_histories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_services"
    ADD CONSTRAINT "payment_services_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."progress_friend_reactions"
    ADD CONSTRAINT "progress_friend_reactions_pkey" PRIMARY KEY ("from_user_id", "to_user_id");



ALTER TABLE ONLY "public"."progress_friend_requests"
    ADD CONSTRAINT "progress_friend_requests_from_user_id_to_user_id_key" UNIQUE ("from_user_id", "to_user_id");



ALTER TABLE ONLY "public"."progress_friend_requests"
    ADD CONSTRAINT "progress_friend_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."progress_profiles"
    ADD CONSTRAINT "progress_profiles_friend_code_key" UNIQUE ("friend_code");



ALTER TABLE ONLY "public"."progress_profiles"
    ADD CONSTRAINT "progress_profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."progress_user_data"
    ADD CONSTRAINT "progress_user_data_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recurring_schedules"
    ADD CONSTRAINT "recurring_schedules_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_user_id_key" UNIQUE ("user_id");



CREATE UNIQUE INDEX "goals_one_per_user_label" ON "public"."goals" USING "btree" ("user_id", "label") WHERE ("label" = '貯金'::"text");



CREATE INDEX "idx_friend_comments_read_at" ON "public"."friend_comments" USING "btree" ("to_user_id", "read_at") WHERE ("read_at" IS NULL);



ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budgets"
    ADD CONSTRAINT "budgets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."challenges"
    ADD CONSTRAINT "challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."credit_cards"
    ADD CONSTRAINT "credit_cards_billing_asset_id_fkey" FOREIGN KEY ("billing_asset_id") REFERENCES "public"."assets"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."credit_cards"
    ADD CONSTRAINT "credit_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_comments"
    ADD CONSTRAINT "friend_comments_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_comments"
    ADD CONSTRAINT "friend_comments_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_reactions"
    ADD CONSTRAINT "friend_reactions_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_reactions"
    ADD CONSTRAINT "friend_reactions_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_close_request_by_fkey" FOREIGN KEY ("close_request_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."goals"
    ADD CONSTRAINT "goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invite_tokens"
    ADD CONSTRAINT "invite_tokens_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invite_tokens"
    ADD CONSTRAINT "invite_tokens_used_by_fkey" FOREIGN KEY ("used_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."payment_histories"
    ADD CONSTRAINT "payment_histories_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_histories"
    ADD CONSTRAINT "payment_histories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payment_services"
    ADD CONSTRAINT "payment_services_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_friend_reactions"
    ADD CONSTRAINT "progress_friend_reactions_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "public"."progress_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_friend_reactions"
    ADD CONSTRAINT "progress_friend_reactions_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "public"."progress_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_friend_requests"
    ADD CONSTRAINT "progress_friend_requests_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "public"."progress_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_friend_requests"
    ADD CONSTRAINT "progress_friend_requests_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "public"."progress_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_profiles"
    ADD CONSTRAINT "progress_profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_user_data"
    ADD CONSTRAINT "progress_user_data_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_schedules"
    ADD CONSTRAINT "recurring_schedules_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."recurring_schedules"
    ADD CONSTRAINT "recurring_schedules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



CREATE POLICY "Users can manage own payment_services" ON "public"."payment_services" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users manage their own data" ON "public"."progress_user_data" USING (("auth"."uid"() = "id")) WITH CHECK (("auth"."uid"() = "id"));



ALTER TABLE "public"."assets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."budgets" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "budgets_policy" ON "public"."budgets" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "categories_policy" ON "public"."categories" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."challenges" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "challenges_friends_read" ON "public"."challenges" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."friendships"
  WHERE (("friendships"."status" = 'accepted'::"text") AND ("friendships"."close_status" = 'accepted'::"text") AND ((("friendships"."requester_id" = "auth"."uid"()) AND ("friendships"."receiver_id" = "challenges"."user_id")) OR (("friendships"."receiver_id" = "auth"."uid"()) AND ("friendships"."requester_id" = "challenges"."user_id")))))));



CREATE POLICY "challenges_own" ON "public"."challenges" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."credit_cards" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."favorites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "favorites_policy" ON "public"."favorites" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "fr_delete" ON "public"."friend_requests" FOR DELETE USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



CREATE POLICY "fr_insert" ON "public"."friend_requests" FOR INSERT WITH CHECK (("auth"."uid"() = "from_user_id"));



CREATE POLICY "fr_select" ON "public"."friend_requests" FOR SELECT USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



CREATE POLICY "fr_update" ON "public"."friend_requests" FOR UPDATE USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



ALTER TABLE "public"."friend_comments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "friend_comments_policy" ON "public"."friend_comments" USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



ALTER TABLE "public"."friend_reactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."friend_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."friendships" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "friendships_policy" ON "public"."friendships" USING ((("auth"."uid"() = "requester_id") OR ("auth"."uid"() = "receiver_id")));



ALTER TABLE "public"."goals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "goals_friends_read" ON "public"."goals" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."friendships"
  WHERE (("friendships"."status" = 'accepted'::"text") AND ("friendships"."close_status" = 'accepted'::"text") AND ((("friendships"."requester_id" = "auth"."uid"()) AND ("friendships"."receiver_id" = "goals"."user_id")) OR (("friendships"."receiver_id" = "auth"."uid"()) AND ("friendships"."requester_id" = "goals"."user_id")))))));



CREATE POLICY "goals_own" ON "public"."goals" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."invite_tokens" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invite_tokens_delete" ON "public"."invite_tokens" FOR DELETE USING (("auth"."uid"() = "created_by"));



CREATE POLICY "invite_tokens_insert" ON "public"."invite_tokens" FOR INSERT WITH CHECK (("auth"."uid"() = "created_by"));



CREATE POLICY "invite_tokens_read" ON "public"."invite_tokens" FOR SELECT USING (true);



CREATE POLICY "invite_tokens_update" ON "public"."invite_tokens" FOR UPDATE USING (true);



ALTER TABLE "public"."payment_histories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_services" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pfr_delete" ON "public"."progress_friend_requests" FOR DELETE USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



CREATE POLICY "pfr_insert" ON "public"."progress_friend_requests" FOR INSERT WITH CHECK (("auth"."uid"() = "from_user_id"));



CREATE POLICY "pfr_select" ON "public"."progress_friend_requests" FOR SELECT USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



CREATE POLICY "pfr_update" ON "public"."progress_friend_requests" FOR UPDATE USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id")));



CREATE POLICY "pp_insert" ON "public"."progress_profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "id"));



CREATE POLICY "pp_select" ON "public"."progress_profiles" FOR SELECT USING (true);



CREATE POLICY "pp_update" ON "public"."progress_profiles" FOR UPDATE USING (("auth"."uid"() = "id"));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_insert" ON "public"."profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "id"));



CREATE POLICY "profiles_read_all" ON "public"."profiles" FOR SELECT USING (true);



CREATE POLICY "profiles_select" ON "public"."profiles" FOR SELECT USING (true);



CREATE POLICY "profiles_update" ON "public"."profiles" FOR UPDATE USING (("auth"."uid"() = "id"));



CREATE POLICY "profiles_write_own" ON "public"."profiles" USING (("auth"."uid"() = "id"));



ALTER TABLE "public"."progress_friend_reactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."progress_friend_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."progress_profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."progress_user_data" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pud_friends_select" ON "public"."progress_user_data" FOR SELECT USING ((("auth"."uid"() = "id") OR (EXISTS ( SELECT 1
   FROM "public"."progress_friend_requests"
  WHERE (("progress_friend_requests"."status" = 'accepted'::"text") AND ((("progress_friend_requests"."from_user_id" = "auth"."uid"()) AND ("progress_friend_requests"."to_user_id" = "progress_user_data"."id")) OR (("progress_friend_requests"."to_user_id" = "auth"."uid"()) AND ("progress_friend_requests"."from_user_id" = "progress_user_data"."id"))))))));



CREATE POLICY "react_all" ON "public"."friend_reactions" USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id"))) WITH CHECK (("auth"."uid"() = "from_user_id"));



CREATE POLICY "react_all" ON "public"."progress_friend_reactions" USING ((("auth"."uid"() = "from_user_id") OR ("auth"."uid"() = "to_user_id"))) WITH CHECK (("auth"."uid"() = "from_user_id"));



ALTER TABLE "public"."recurring_schedules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "transactions_friends_read" ON "public"."transactions" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."friendships"
  WHERE (("friendships"."status" = 'accepted'::"text") AND ((("friendships"."requester_id" = "auth"."uid"()) AND ("friendships"."receiver_id" = "transactions"."user_id")) OR (("friendships"."receiver_id" = "auth"."uid"()) AND ("friendships"."requester_id" = "transactions"."user_id")))))));



CREATE POLICY "transactions_own" ON "public"."transactions" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."user_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_settings_policy" ON "public"."user_settings" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users can manage own assets" ON "public"."assets" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users can manage own credit_cards" ON "public"."credit_cards" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users can manage own recurring_schedules" ON "public"."recurring_schedules" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users own payment_histories" ON "public"."payment_histories" USING (("auth"."uid"() = "user_id"));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."insert_default_categories"("uid" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."insert_default_categories"("uid" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."insert_default_categories"("uid" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."insert_default_goals"("uid" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."insert_default_goals"("uid" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."insert_default_goals"("uid" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."assets" TO "anon";
GRANT ALL ON TABLE "public"."assets" TO "authenticated";
GRANT ALL ON TABLE "public"."assets" TO "service_role";



GRANT ALL ON TABLE "public"."budgets" TO "anon";
GRANT ALL ON TABLE "public"."budgets" TO "authenticated";
GRANT ALL ON TABLE "public"."budgets" TO "service_role";



GRANT ALL ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT ALL ON TABLE "public"."categories" TO "service_role";



GRANT ALL ON TABLE "public"."challenges" TO "anon";
GRANT ALL ON TABLE "public"."challenges" TO "authenticated";
GRANT ALL ON TABLE "public"."challenges" TO "service_role";



GRANT ALL ON TABLE "public"."credit_cards" TO "anon";
GRANT ALL ON TABLE "public"."credit_cards" TO "authenticated";
GRANT ALL ON TABLE "public"."credit_cards" TO "service_role";



GRANT ALL ON TABLE "public"."favorites" TO "anon";
GRANT ALL ON TABLE "public"."favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."favorites" TO "service_role";



GRANT ALL ON TABLE "public"."friend_comments" TO "anon";
GRANT ALL ON TABLE "public"."friend_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."friend_comments" TO "service_role";



GRANT ALL ON TABLE "public"."friend_reactions" TO "anon";
GRANT ALL ON TABLE "public"."friend_reactions" TO "authenticated";
GRANT ALL ON TABLE "public"."friend_reactions" TO "service_role";



GRANT ALL ON TABLE "public"."friend_requests" TO "anon";
GRANT ALL ON TABLE "public"."friend_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."friend_requests" TO "service_role";



GRANT ALL ON TABLE "public"."friendships" TO "anon";
GRANT ALL ON TABLE "public"."friendships" TO "authenticated";
GRANT ALL ON TABLE "public"."friendships" TO "service_role";



GRANT ALL ON TABLE "public"."goals" TO "anon";
GRANT ALL ON TABLE "public"."goals" TO "authenticated";
GRANT ALL ON TABLE "public"."goals" TO "service_role";



GRANT ALL ON TABLE "public"."invite_tokens" TO "anon";
GRANT ALL ON TABLE "public"."invite_tokens" TO "authenticated";
GRANT ALL ON TABLE "public"."invite_tokens" TO "service_role";



GRANT ALL ON TABLE "public"."payment_histories" TO "anon";
GRANT ALL ON TABLE "public"."payment_histories" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_histories" TO "service_role";



GRANT ALL ON TABLE "public"."payment_services" TO "anon";
GRANT ALL ON TABLE "public"."payment_services" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_services" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."progress_friend_reactions" TO "anon";
GRANT ALL ON TABLE "public"."progress_friend_reactions" TO "authenticated";
GRANT ALL ON TABLE "public"."progress_friend_reactions" TO "service_role";



GRANT ALL ON TABLE "public"."progress_friend_requests" TO "anon";
GRANT ALL ON TABLE "public"."progress_friend_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."progress_friend_requests" TO "service_role";



GRANT ALL ON TABLE "public"."progress_profiles" TO "anon";
GRANT ALL ON TABLE "public"."progress_profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."progress_profiles" TO "service_role";



GRANT ALL ON TABLE "public"."progress_user_data" TO "anon";
GRANT ALL ON TABLE "public"."progress_user_data" TO "authenticated";
GRANT ALL ON TABLE "public"."progress_user_data" TO "service_role";



GRANT ALL ON TABLE "public"."recurring_schedules" TO "anon";
GRANT ALL ON TABLE "public"."recurring_schedules" TO "authenticated";
GRANT ALL ON TABLE "public"."recurring_schedules" TO "service_role";



GRANT ALL ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."transactions" TO "service_role";



GRANT ALL ON TABLE "public"."user_settings" TO "anon";
GRANT ALL ON TABLE "public"."user_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."user_settings" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";








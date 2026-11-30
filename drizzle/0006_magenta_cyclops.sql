CREATE TYPE "public"."loyalty_tier" AS ENUM('bronze', 'argent', 'or', 'platine');--> statement-breakpoint
CREATE TYPE "public"."loyalty_tx_type" AS ENUM('earn', 'redeem', 'bonus', 'adjustment');--> statement-breakpoint
CREATE TABLE "loyalty_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"customer_user_id" uuid,
	"customer_phone" text NOT NULL,
	"customer_name" text NOT NULL,
	"points_balance" integer DEFAULT 0 NOT NULL,
	"lifetime_points" integer DEFAULT 0 NOT NULL,
	"tier" "loyalty_tier" DEFAULT 'bronze' NOT NULL,
	"visits_count" integer DEFAULT 0 NOT NULL,
	"last_activity_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_accounts_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "loyalty_accounts_est_phone_uq" UNIQUE("establishment_id","customer_phone"),
	CONSTRAINT "loyalty_accounts_points_non_neg_chk" CHECK ("loyalty_accounts"."points_balance" >= 0 AND "loyalty_accounts"."lifetime_points" >= 0 AND "loyalty_accounts"."visits_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "loyalty_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"order_id" uuid,
	"reservation_id" uuid,
	"actor_user_id" uuid,
	"tx_type" "loyalty_tx_type" NOT NULL,
	"points_delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_tx_delta_non_zero_chk" CHECK ("loyalty_transactions"."points_delta" <> 0),
	CONSTRAINT "loyalty_tx_balance_non_neg_chk" CHECK ("loyalty_transactions"."balance_after" >= 0)
);
--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loyalty_accounts_est_points_idx" ON "loyalty_accounts" USING btree ("establishment_id","lifetime_points");--> statement-breakpoint
CREATE INDEX "loyalty_tx_account_created_idx" ON "loyalty_transactions" USING btree ("establishment_id","account_id","created_at");
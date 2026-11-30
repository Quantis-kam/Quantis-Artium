CREATE TYPE "public"."cash_session_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."inventory_movement_type" AS ENUM('restock', 'sale_deduction', 'adjustment', 'waste');--> statement-breakpoint
CREATE TYPE "public"."inventory_unit" AS ENUM('unit', 'kg', 'l', 'bottle', 'pack');--> statement-breakpoint
CREATE TYPE "public"."shift_station" AS ENUM('salle', 'cuisine', 'accueil', 'livraison', 'management');--> statement-breakpoint
CREATE TYPE "public"."shift_status" AS ENUM('scheduled', 'confirmed', 'completed', 'absent');--> statement-breakpoint
CREATE TABLE "cash_register_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"opened_by_user_id" uuid,
	"closed_by_user_id" uuid,
	"register_name" text DEFAULT 'Caisse principale' NOT NULL,
	"status" "cash_session_status" DEFAULT 'open' NOT NULL,
	"opening_float_minor" integer DEFAULT 0 NOT NULL,
	"expected_cash_minor" integer DEFAULT 0 NOT NULL,
	"counted_cash_minor" integer,
	"variance_minor" integer DEFAULT 0 NOT NULL,
	"mobile_and_card_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"notes" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_register_opening_non_neg_chk" CHECK ("cash_register_sessions"."opening_float_minor" >= 0),
	CONSTRAINT "cash_register_expected_non_neg_chk" CHECK ("cash_register_sessions"."expected_cash_minor" >= 0),
	CONSTRAINT "cash_register_counted_non_neg_chk" CHECK ("cash_register_sessions"."counted_cash_minor" IS NULL OR "cash_register_sessions"."counted_cash_minor" >= 0),
	CONSTRAINT "cash_register_mobile_card_non_neg_chk" CHECK ("cash_register_sessions"."mobile_and_card_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'cuisine' NOT NULL,
	"unit" "inventory_unit" DEFAULT 'unit' NOT NULL,
	"current_qty" double precision DEFAULT 0 NOT NULL,
	"reorder_threshold" double precision DEFAULT 0 NOT NULL,
	"unit_cost_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"supplier_name" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "inventory_items_establishment_sku_uq" UNIQUE("establishment_id","sku"),
	CONSTRAINT "inventory_items_qty_non_neg_chk" CHECK ("inventory_items"."current_qty" >= 0),
	CONSTRAINT "inventory_items_threshold_non_neg_chk" CHECK ("inventory_items"."reorder_threshold" >= 0),
	CONSTRAINT "inventory_items_cost_non_neg_chk" CHECK ("inventory_items"."unit_cost_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"movement_type" "inventory_movement_type" NOT NULL,
	"delta_qty" double precision NOT NULL,
	"balance_after" double precision NOT NULL,
	"unit_cost_minor" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_delta_non_zero_chk" CHECK ("inventory_movements"."delta_qty" <> 0),
	CONSTRAINT "inventory_movements_balance_non_neg_chk" CHECK ("inventory_movements"."balance_after" >= 0),
	CONSTRAINT "inventory_movements_cost_non_neg_chk" CHECK ("inventory_movements"."unit_cost_minor" IS NULL OR "inventory_movements"."unit_cost_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "staff_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"station" "shift_station" DEFAULT 'salle' NOT NULL,
	"role_label" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "shift_status" DEFAULT 'scheduled' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_shifts_time_range_chk" CHECK ("staff_shifts"."ends_at" > "staff_shifts"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "cash_register_sessions" ADD CONSTRAINT "cash_register_sessions_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_register_sessions" ADD CONSTRAINT "cash_register_sessions_opened_by_user_id_users_id_fk" FOREIGN KEY ("opened_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_register_sessions" ADD CONSTRAINT "cash_register_sessions_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_register_est_status_idx" ON "cash_register_sessions" USING btree ("establishment_id","status","opened_at");--> statement-breakpoint
CREATE INDEX "inventory_items_establishment_active_idx" ON "inventory_items" USING btree ("establishment_id","is_active");--> statement-breakpoint
CREATE INDEX "inventory_movements_item_created_idx" ON "inventory_movements" USING btree ("establishment_id","item_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_shifts_est_starts_idx" ON "staff_shifts" USING btree ("establishment_id","starts_at");--> statement-breakpoint
CREATE INDEX "staff_shifts_staff_user_idx" ON "staff_shifts" USING btree ("establishment_id","staff_user_id","starts_at");
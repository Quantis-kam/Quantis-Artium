CREATE TYPE "public"."currency_code" AS ENUM('XOF', 'XAF', 'EUR');--> statement-breakpoint
CREATE TYPE "public"."notification_channel" AS ENUM('whatsapp', 'sms', 'email');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('queued', 'sent', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending_payment', 'confirmed', 'preparing', 'ready', 'served', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('orange_money', 'moov_money', 'wave', 'card', 'cash_on_site');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'processing', 'succeeded', 'failed', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('pending', 'confirmed', 'seated_or_checked_in', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."resource_kind" AS ENUM('table', 'room', 'suite', 'lounge');--> statement-breakpoint
CREATE TYPE "public"."service_mode" AS ENUM('dine_in', 'takeaway');--> statement-breakpoint
CREATE TABLE "menu_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_categories_establishment_id_id_uq" UNIQUE("establishment_id","id")
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price_minor" integer NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"image_key" text,
	"prep_time_minutes" integer,
	"is_available" boolean DEFAULT true NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_items_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "menu_items_price_non_neg_chk" CHECK ("menu_items"."price_minor" >= 0),
	CONSTRAINT "menu_items_prep_time_pos_chk" CHECK ("menu_items"."prep_time_minutes" IS NULL OR "menu_items"."prep_time_minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"item_name" text NOT NULL,
	"unit_price_minor" integer NOT NULL,
	"quantity" integer NOT NULL,
	"line_total_minor" integer NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_qty_pos_chk" CHECK ("order_items"."quantity" > 0),
	CONSTRAINT "order_items_price_non_neg_chk" CHECK ("order_items"."unit_price_minor" >= 0 AND "order_items"."line_total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"customer_user_id" uuid,
	"order_number" text NOT NULL,
	"service_mode" "service_mode" NOT NULL,
	"table_label" text,
	"customer_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"notes" text,
	"status" "order_status" DEFAULT 'pending_payment' NOT NULL,
	"total_minor" integer NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"confirmed_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "orders_establishment_number_uq" UNIQUE("establishment_id","order_number"),
	CONSTRAINT "orders_total_non_neg_chk" CHECK ("orders"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "bookable_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"kind" "resource_kind" NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"capacity" integer DEFAULT 2 NOT NULL,
	"base_price_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"scene_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookable_resources_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "bookable_resources_establishment_code_uq" UNIQUE("establishment_id","code"),
	CONSTRAINT "bookable_resources_capacity_pos_chk" CHECK ("bookable_resources"."capacity" > 0),
	CONSTRAINT "bookable_resources_price_non_neg_chk" CHECK ("bookable_resources"."base_price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"resource_id" uuid,
	"customer_user_id" uuid,
	"reservation_code" text NOT NULL,
	"kind" "resource_kind" NOT NULL,
	"guest_name" text NOT NULL,
	"guest_phone" text NOT NULL,
	"guest_email" text,
	"party_size" integer DEFAULT 2 NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "reservation_status" DEFAULT 'pending' NOT NULL,
	"deposit_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "reservations_establishment_code_uq" UNIQUE("establishment_id","reservation_code"),
	CONSTRAINT "reservations_time_range_chk" CHECK ("reservations"."ends_at" > "reservations"."starts_at"),
	CONSTRAINT "reservations_party_pos_chk" CHECK ("reservations"."party_size" > 0),
	CONSTRAINT "reservations_deposit_non_neg_chk" CHECK ("reservations"."deposit_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"order_id" uuid,
	"reservation_id" uuid,
	"provider" "payment_provider" NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"platform_fee_minor" integer DEFAULT 0 NOT NULL,
	"provider_reference" text,
	"checkout_url" text,
	"webhook_event_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_provider_reference_unique" UNIQUE("provider_reference"),
	CONSTRAINT "payment_transactions_webhook_event_id_unique" UNIQUE("webhook_event_id"),
	CONSTRAINT "payment_tx_target_chk" CHECK ("payment_transactions"."order_id" IS NOT NULL OR "payment_transactions"."reservation_id" IS NOT NULL),
	CONSTRAINT "payment_tx_amount_pos_chk" CHECK ("payment_transactions"."amount_minor" > 0 AND "payment_transactions"."platform_fee_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"order_id" uuid,
	"reservation_id" uuid,
	"channel" "notification_channel" NOT NULL,
	"recipient_masked" text NOT NULL,
	"template_key" text NOT NULL,
	"message_preview" text NOT NULL,
	"status" "notification_status" DEFAULT 'queued' NOT NULL,
	"provider_message_id" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_target_chk" CHECK ("notification_logs"."order_id" IS NOT NULL OR "notification_logs"."reservation_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_establishment_category_fk" FOREIGN KEY ("establishment_id","category_id") REFERENCES "public"."menu_categories"("establishment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_establishment_order_fk" FOREIGN KEY ("establishment_id","order_id") REFERENCES "public"."orders"("establishment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookable_resources" ADD CONSTRAINT "bookable_resources_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_categories_establishment_sort_idx" ON "menu_categories" USING btree ("establishment_id","sort_order");--> statement-breakpoint
CREATE INDEX "menu_items_category_sort_idx" ON "menu_items" USING btree ("category_id","sort_order");--> statement-breakpoint
CREATE INDEX "menu_items_establishment_idx" ON "menu_items" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_establishment_idx" ON "order_items" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "orders_establishment_status_idx" ON "orders" USING btree ("establishment_id","status","created_at");--> statement-breakpoint
CREATE INDEX "orders_customer_user_idx" ON "orders" USING btree ("customer_user_id");--> statement-breakpoint
CREATE INDEX "bookable_resources_establishment_kind_idx" ON "bookable_resources" USING btree ("establishment_id","kind","is_active");--> statement-breakpoint
CREATE INDEX "reservations_establishment_window_idx" ON "reservations" USING btree ("establishment_id","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "reservations_resource_window_idx" ON "reservations" USING btree ("resource_id","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "payment_tx_establishment_status_idx" ON "payment_transactions" USING btree ("establishment_id","status","created_at");--> statement-breakpoint
CREATE INDEX "notification_logs_establishment_idx" ON "notification_logs" USING btree ("establishment_id","created_at");
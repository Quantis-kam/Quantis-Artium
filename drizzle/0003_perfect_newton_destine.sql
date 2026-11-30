CREATE TYPE "public"."delivery_status" AS ENUM('pending_dispatch', 'assigned', 'accepted', 'picked_up', 'en_route', 'delivered', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."delivery_vehicle" AS ENUM('moto', 'velo', 'voiture', 'pied');--> statement-breakpoint
ALTER TYPE "public"."service_mode" ADD VALUE 'delivery';--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"driver_id" uuid,
	"status" "delivery_status" DEFAULT 'pending_dispatch' NOT NULL,
	"delivery_address" text NOT NULL,
	"delivery_landmarks" text,
	"customer_lat" double precision,
	"customer_lng" double precision,
	"driver_lat" double precision,
	"driver_lng" double precision,
	"location_updated_at" timestamp with time zone,
	"fee_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"delivery_otp_code" text NOT NULL,
	"proof_recipient_name" text,
	"proof_photo_key" text,
	"proof_notes" text,
	"proof_verified_otp" boolean DEFAULT false NOT NULL,
	"assigned_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"picked_up_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deliveries_establishment_order_uq" UNIQUE("establishment_id","order_id"),
	CONSTRAINT "deliveries_fee_non_neg_chk" CHECK ("deliveries"."fee_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_drivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"user_id" uuid,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"vehicle_type" "delivery_vehicle" DEFAULT 'moto' NOT NULL,
	"vehicle_plate" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"current_lat" double precision,
	"current_lng" double precision,
	"location_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_drivers_establishment_id_id_uq" UNIQUE("establishment_id","id")
);
--> statement-breakpoint
CREATE TABLE "delivery_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"fee_minor" integer DEFAULT 0 NOT NULL,
	"min_order_minor" integer DEFAULT 0 NOT NULL,
	"currency" "currency_code" DEFAULT 'XOF' NOT NULL,
	"estimated_minutes" integer DEFAULT 35 NOT NULL,
	"center_lat" double precision,
	"center_lng" double precision,
	"radius_km" double precision,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_zones_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "delivery_zones_fee_non_neg_chk" CHECK ("delivery_zones"."fee_minor" >= 0),
	CONSTRAINT "delivery_zones_min_order_non_neg_chk" CHECK ("delivery_zones"."min_order_minor" >= 0),
	CONSTRAINT "delivery_zones_eta_pos_chk" CHECK ("delivery_zones"."estimated_minutes" > 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_fee_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_drivers" ADD CONSTRAINT "delivery_drivers_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_drivers" ADD CONSTRAINT "delivery_drivers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deliveries_establishment_status_idx" ON "deliveries" USING btree ("establishment_id","status","created_at");--> statement-breakpoint
CREATE INDEX "deliveries_driver_status_idx" ON "deliveries" USING btree ("driver_id","status");--> statement-breakpoint
CREATE INDEX "delivery_drivers_establishment_avail_idx" ON "delivery_drivers" USING btree ("establishment_id","is_active","is_available");--> statement-breakpoint
CREATE INDEX "delivery_drivers_establishment_user_idx" ON "delivery_drivers" USING btree ("establishment_id","user_id");--> statement-breakpoint
CREATE INDEX "delivery_zones_establishment_active_idx" ON "delivery_zones" USING btree ("establishment_id","is_active","sort_order");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivery_fee_non_neg_chk" CHECK ("orders"."delivery_fee_minor" >= 0);
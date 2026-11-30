CREATE TYPE "public"."capture_request_status" AS ENUM('pending', 'contacted', 'scheduled', 'captured', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."establishment_status" AS ENUM('draft', 'active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."establishment_type" AS ENUM('hotel', 'restaurant', 'hotel_restaurant');--> statement-breakpoint
CREATE TYPE "public"."hotspot_kind" AS ENUM('navigation', 'info', 'menu_item', 'booking_spot');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('owner', 'manager', 'staff', 'client');--> statement-breakpoint
CREATE TYPE "public"."processing_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."room_category" AS ENUM('lobby', 'dining_room', 'terrace', 'suite', 'room', 'bar', 'pool', 'facade', 'other');--> statement-breakpoint
CREATE TYPE "public"."subscription_plan" AS ENUM('essentiel', 'pro', 'premium_3d', 'groupe');--> statement-breakpoint
CREATE TYPE "public"."tour_level" AS ENUM('panorama_360', 'scan_3d', 'model_3d');--> statement-breakpoint
CREATE TABLE "establishments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"type" "establishment_type" NOT NULL,
	"plan" "subscription_plan" DEFAULT 'essentiel' NOT NULL,
	"status" "establishment_status" DEFAULT 'draft' NOT NULL,
	"description" text,
	"city" text NOT NULL,
	"country" text DEFAULT 'CI' NOT NULL,
	"address" text,
	"phone" text,
	"email" text,
	"website_url" text,
	"cover_image_key" text,
	"branding_json" jsonb,
	"default_locale" text DEFAULT 'fr' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "establishments_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "establishment_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "member_role" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"invited_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "establishment_members_establishment_user_uq" UNIQUE("establishment_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"active_establishment_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"full_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"is_platform_admin" boolean DEFAULT false NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "hotspots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"scene_id" uuid NOT NULL,
	"target_scene_id" uuid,
	"kind" "hotspot_kind" DEFAULT 'navigation' NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"yaw" double precision NOT NULL,
	"pitch" double precision NOT NULL,
	"metadata_json" jsonb,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotspots_pitch_range_chk" CHECK ("hotspots"."pitch" >= -1.5708 AND "hotspots"."pitch" <= 1.5708),
	CONSTRAINT "hotspots_no_self_loop_chk" CHECK ("hotspots"."target_scene_id" IS NULL OR "hotspots"."target_scene_id" <> "hotspots"."scene_id"),
	CONSTRAINT "hotspots_navigation_target_chk" CHECK ("hotspots"."kind" <> 'navigation' OR "hotspots"."target_scene_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"tour_id" uuid NOT NULL,
	"title" text NOT NULL,
	"room_category" "room_category" DEFAULT 'other' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"initial_yaw" double precision DEFAULT 0 NOT NULL,
	"initial_pitch" double precision DEFAULT 0 NOT NULL,
	"initial_fov" double precision DEFAULT 75 NOT NULL,
	"fallback_image_key" text,
	"thumbnail_key" text,
	"preview_image_key" text,
	"full_image_key" text,
	"tile_manifest_key" text,
	"width_px" integer,
	"height_px" integer,
	"file_size_bytes" integer,
	"processing_status" "processing_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenes_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "scenes_pitch_range_chk" CHECK ("scenes"."initial_pitch" >= -1.5708 AND "scenes"."initial_pitch" <= 1.5708),
	CONSTRAINT "scenes_fov_range_chk" CHECK ("scenes"."initial_fov" >= 20 AND "scenes"."initial_fov" <= 120)
);
--> statement-breakpoint
CREATE TABLE "tours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"level" "tour_level" DEFAULT 'panorama_360' NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"qr_code_slug" text NOT NULL,
	"initial_scene_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tours_qr_code_slug_unique" UNIQUE("qr_code_slug"),
	CONSTRAINT "tours_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "tours_establishment_slug_uq" UNIQUE("establishment_id","slug")
);
--> statement-breakpoint
CREATE TABLE "capture_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid,
	"requester_user_id" uuid,
	"establishment_name" text NOT NULL,
	"establishment_type" "establishment_type" NOT NULL,
	"city" text NOT NULL,
	"address" text,
	"contact_name" text NOT NULL,
	"contact_phone" text NOT NULL,
	"contact_email" text,
	"estimated_rooms_count" integer,
	"preferred_date" text,
	"notes" text,
	"status" "capture_request_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "establishment_members" ADD CONSTRAINT "establishment_members_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "establishment_members" ADD CONSTRAINT "establishment_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "establishment_members" ADD CONSTRAINT "establishment_members_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_active_establishment_id_establishments_id_fk" FOREIGN KEY ("active_establishment_id") REFERENCES "public"."establishments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotspots" ADD CONSTRAINT "hotspots_establishment_scene_fk" FOREIGN KEY ("establishment_id","scene_id") REFERENCES "public"."scenes"("establishment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotspots" ADD CONSTRAINT "hotspots_establishment_target_scene_fk" FOREIGN KEY ("establishment_id","target_scene_id") REFERENCES "public"."scenes"("establishment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_establishment_tour_fk" FOREIGN KEY ("establishment_id","tour_id") REFERENCES "public"."tours"("establishment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tours" ADD CONSTRAINT "tours_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_requests" ADD CONSTRAINT "capture_requests_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_requests" ADD CONSTRAINT "capture_requests_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "establishments_status_city_idx" ON "establishments" USING btree ("status","city");--> statement-breakpoint
CREATE INDEX "establishments_type_idx" ON "establishments" USING btree ("type");--> statement-breakpoint
CREATE INDEX "establishment_members_user_idx" ON "establishment_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "establishment_members_establishment_role_idx" ON "establishment_members" USING btree ("establishment_id","role");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "hotspots_scene_idx" ON "hotspots" USING btree ("scene_id","sort_order");--> statement-breakpoint
CREATE INDEX "hotspots_establishment_idx" ON "hotspots" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "scenes_tour_sort_idx" ON "scenes" USING btree ("tour_id","sort_order");--> statement-breakpoint
CREATE INDEX "scenes_establishment_idx" ON "scenes" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "tours_establishment_published_idx" ON "tours" USING btree ("establishment_id","is_published");--> statement-breakpoint
CREATE INDEX "capture_requests_status_idx" ON "capture_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "capture_requests_establishment_idx" ON "capture_requests" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "audit_logs_establishment_created_idx" ON "audit_logs" USING btree ("establishment_id","created_at");
CREATE TYPE "public"."spatial_file_format" AS ENUM('glb', 'gltf', 'ply', 'splat', 'procedural_plan');--> statement-breakpoint
CREATE TYPE "public"."spatial_pin_kind" AS ENUM('resource', 'menu_spot', 'camera_preset', 'info');--> statement-breakpoint
CREATE TABLE "immersive_spaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"tour_id" uuid,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"level" "tour_level" DEFAULT 'model_3d' NOT NULL,
	"file_format" "spatial_file_format" DEFAULT 'procedural_plan' NOT NULL,
	"model_asset_key" text,
	"mobile_asset_key" text,
	"thumbnail_key" text,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"mobile_file_size_bytes" integer DEFAULT 0 NOT NULL,
	"default_camera_json" jsonb,
	"floorplan_config_json" jsonb,
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "immersive_spaces_establishment_id_id_uq" UNIQUE("establishment_id","id"),
	CONSTRAINT "immersive_spaces_establishment_slug_uq" UNIQUE("establishment_id","slug"),
	CONSTRAINT "immersive_spaces_level_chk" CHECK ("immersive_spaces"."level" IN ('scan_3d', 'model_3d')),
	CONSTRAINT "immersive_spaces_file_size_non_neg_chk" CHECK ("immersive_spaces"."file_size_bytes" >= 0 AND "immersive_spaces"."mobile_file_size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "spatial_pins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"space_id" uuid NOT NULL,
	"resource_id" uuid,
	"menu_item_id" uuid,
	"kind" "spatial_pin_kind" DEFAULT 'resource' NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"pos_x" double precision DEFAULT 0 NOT NULL,
	"pos_y" double precision DEFAULT 0.9 NOT NULL,
	"pos_z" double precision DEFAULT 0 NOT NULL,
	"color" text DEFAULT '#d9b26f' NOT NULL,
	"metadata_json" jsonb,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "immersive_spaces" ADD CONSTRAINT "immersive_spaces_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spatial_pins" ADD CONSTRAINT "spatial_pins_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "immersive_spaces_establishment_pub_idx" ON "immersive_spaces" USING btree ("establishment_id","is_published","sort_order");--> statement-breakpoint
CREATE INDEX "spatial_pins_space_sort_idx" ON "spatial_pins" USING btree ("space_id","sort_order");--> statement-breakpoint
CREATE INDEX "spatial_pins_establishment_idx" ON "spatial_pins" USING btree ("establishment_id");--> statement-breakpoint
CREATE INDEX "spatial_pins_resource_idx" ON "spatial_pins" USING btree ("resource_id");
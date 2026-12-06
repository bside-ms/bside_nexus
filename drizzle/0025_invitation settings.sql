CREATE TABLE "invitation_settings" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"review_group_id" varchar(255),
	"updated_at" timestamp,
	"updated_by" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "invitation_settings" ADD CONSTRAINT "invitation_settings_review_group_id_groups_id_fk" FOREIGN KEY ("review_group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_settings" ADD CONSTRAINT "invitation_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
CREATE TABLE "invitation_type_groups" (
	"type_id" varchar(36) NOT NULL,
	"group_id" varchar(255) NOT NULL,
	CONSTRAINT "invitation_type_groups_type_id_group_id_pk" PRIMARY KEY("type_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "invitation_types" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"inviter_group_id" varchar(255),
	"mail_subject" varchar(255) NOT NULL,
	"mail_body" text NOT NULL,
	"reply_to" varchar(255),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" varchar(255),
	"updated_at" timestamp,
	"updated_by" varchar(255),
	"deleted_at" timestamp,
	"deleted_by" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "invitation_type_groups" ADD CONSTRAINT "invitation_type_groups_type_id_invitation_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."invitation_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_type_groups" ADD CONSTRAINT "invitation_type_groups_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_types" ADD CONSTRAINT "invitation_types_inviter_group_id_groups_id_fk" FOREIGN KEY ("inviter_group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_types" ADD CONSTRAINT "invitation_types_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_types" ADD CONSTRAINT "invitation_types_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_types" ADD CONSTRAINT "invitation_types_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
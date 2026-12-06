CREATE TABLE "invitations" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"type_id" varchar(36) NOT NULL,
	"first_name" varchar(255) NOT NULL,
	"last_name" varchar(255),
	"email" varchar(255) NOT NULL,
	"invited_by" varchar(255) NOT NULL,
	"review_required" boolean DEFAULT false NOT NULL,
	"status" varchar(20) NOT NULL,
	"reviewed_by" varchar(255),
	"reviewed_at" timestamp,
	"review_note" text,
	"user_id" varchar(255),
	"sent_at" timestamp,
	"expires_at" timestamp,
	"accepted_at" timestamp,
	"expired_at" timestamp,
	"last_error" text,
	"previous_invitation_id" varchar(36),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_type_id_invitation_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."invitation_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_open_email_unique_idx" ON "invitations" USING btree (lower("email")) WHERE "invitations"."status" in ('queued', 'processing', 'in_review', 'failed', 'sent');--> statement-breakpoint
CREATE INDEX "invitations_invited_by_idx" ON "invitations" USING btree ("invited_by");--> statement-breakpoint
CREATE INDEX "invitations_status_idx" ON "invitations" USING btree ("status");
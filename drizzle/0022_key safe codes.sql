CREATE TABLE "key_safe_codes" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"code_number" integer NOT NULL,
	"user_profile_id" varchar(255),
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" varchar(255),
	"updated_at" timestamp,
	"deactivated_at" timestamp,
	"deactivated_by" varchar(255),
	"deleted_at" timestamp,
	"deleted_by" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "key_safe_codes" ADD CONSTRAINT "key_safe_codes_user_profile_id_user_profiles_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_safe_codes" ADD CONSTRAINT "key_safe_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_safe_codes" ADD CONSTRAINT "key_safe_codes_deactivated_by_users_id_fk" FOREIGN KEY ("deactivated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_safe_codes" ADD CONSTRAINT "key_safe_codes_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "key_safe_codes_code_number_unique_idx" ON "key_safe_codes" USING btree ("code_number") WHERE "key_safe_codes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "key_safe_codes_user_profile_idx" ON "key_safe_codes" USING btree ("user_profile_id");
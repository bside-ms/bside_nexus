CREATE TABLE "request_approval_rules" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"request_type" varchar(50) NOT NULL,
	"field" varchar(50) NOT NULL,
	"value" varchar(255) NOT NULL,
	"list_id" varchar(36) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" varchar(255)
);
--> statement-breakpoint
CREATE TABLE "request_approvals" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"request_id" varchar(36) NOT NULL,
	"list_id" varchar(36),
	"user_ids" varchar(255)[] DEFAULT '{}' NOT NULL,
	"label" varchar(255) NOT NULL,
	"scope" text,
	"note" text,
	"notified_user_ids" varchar(255)[] DEFAULT '{}' NOT NULL,
	"requested_by" varchar(255),
	"requested_at" timestamp DEFAULT now() NOT NULL,
	"decision" varchar(20) DEFAULT 'pending' NOT NULL,
	"decided_by" varchar(255),
	"decided_at" timestamp,
	"comment" text
);
--> statement-breakpoint
CREATE TABLE "request_approver_list_members" (
	"list_id" varchar(36) NOT NULL,
	"user_id" varchar(255) NOT NULL,
	"added_at" timestamp DEFAULT now() NOT NULL,
	"added_by" varchar(255),
	CONSTRAINT "request_approver_list_members_list_id_user_id_pk" PRIMARY KEY("list_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "request_approver_lists" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"label" varchar(255) NOT NULL,
	"description" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" varchar(255),
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "request_category_settings" (
	"category" varchar(30) PRIMARY KEY NOT NULL,
	"mattermost_channel_id" varchar(50),
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(255)
);
--> statement-breakpoint
CREATE TABLE "request_events" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"request_id" varchar(36) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"author_id" varchar(255),
	"kind" varchar(30) NOT NULL,
	"visibility" varchar(10) NOT NULL,
	"body" text,
	"payload" jsonb
);
--> statement-breakpoint
CREATE TABLE "request_links" (
	"request_id" varchar(36) NOT NULL,
	"entity_type" varchar(30) NOT NULL,
	"entity_id" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" varchar(255),
	CONSTRAINT "request_links_request_id_entity_type_entity_id_pk" PRIMARY KEY("request_id","entity_type","entity_id")
);
--> statement-breakpoint
CREATE TABLE "request_notifications" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"request_id" varchar(36) NOT NULL,
	"kind" varchar(20) NOT NULL,
	"recipient" varchar(255),
	"message" text NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"post_id" varchar(50),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"sent_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"request_number" integer GENERATED ALWAYS AS IDENTITY (sequence name "requests_request_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"category" varchar(30) NOT NULL,
	"type" varchar(50) NOT NULL,
	"type_version" integer NOT NULL,
	"status" varchar(30) NOT NULL,
	"requested_by" varchar(255) NOT NULL,
	"subject_kind" varchar(20) NOT NULL,
	"subject_user_id" varchar(255),
	"subject_profile_id" varchar(255),
	"subject_name" varchar(255) NOT NULL,
	"data" jsonb NOT NULL,
	"assignee_id" varchar(255),
	"mattermost_root_post_id" varchar(50),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"closed_at" timestamp,
	"closed_by" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "request_approval_rules" ADD CONSTRAINT "request_approval_rules_list_id_request_approver_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."request_approver_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approval_rules" ADD CONSTRAINT "request_approval_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approvals" ADD CONSTRAINT "request_approvals_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approvals" ADD CONSTRAINT "request_approvals_list_id_request_approver_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."request_approver_lists"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approvals" ADD CONSTRAINT "request_approvals_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approvals" ADD CONSTRAINT "request_approvals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approver_list_members" ADD CONSTRAINT "request_approver_list_members_list_id_request_approver_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."request_approver_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approver_list_members" ADD CONSTRAINT "request_approver_list_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approver_list_members" ADD CONSTRAINT "request_approver_list_members_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_approver_lists" ADD CONSTRAINT "request_approver_lists_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_category_settings" ADD CONSTRAINT "request_category_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_events" ADD CONSTRAINT "request_events_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_events" ADD CONSTRAINT "request_events_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_links" ADD CONSTRAINT "request_links_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_links" ADD CONSTRAINT "request_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_notifications" ADD CONSTRAINT "request_notifications_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_subject_user_id_users_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_subject_profile_id_user_profiles_id_fk" FOREIGN KEY ("subject_profile_id") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "request_approval_rules_unique_idx" ON "request_approval_rules" USING btree ("request_type","field","value","list_id");--> statement-breakpoint
CREATE INDEX "request_approvals_request_idx" ON "request_approvals" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "request_events_request_idx" ON "request_events" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "request_links_entity_idx" ON "request_links" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "request_notifications_request_idx" ON "request_notifications" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "requests_request_number_unique_idx" ON "requests" USING btree ("request_number");--> statement-breakpoint
CREATE INDEX "requests_requested_by_idx" ON "requests" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "requests_category_status_idx" ON "requests" USING btree ("category","status");
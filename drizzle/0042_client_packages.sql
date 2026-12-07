CREATE TABLE "client_package_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"user_agent" text,
	"detail" text,
	CONSTRAINT "client_package_events_kind_chk" CHECK ("client_package_events"."kind" in ('viewed', 'downloaded', 'emailed'))
);
--> statement-breakpoint
CREATE TABLE "client_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_ciphertext" text NOT NULL,
	"status" text NOT NULL,
	"client_name" text NOT NULL,
	"message" text,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"contents" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"storage_path" text NOT NULL,
	"file_name" text NOT NULL,
	"bytes" bigint,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"file_removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	CONSTRAINT "client_packages_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "client_packages_status_chk" CHECK ("client_packages"."status" in ('building', 'ready'))
);
--> statement-breakpoint
ALTER TABLE "client_package_events" ADD CONSTRAINT "client_package_events_package_id_client_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."client_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_packages" ADD CONSTRAINT "client_packages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_packages" ADD CONSTRAINT "client_packages_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_package_events_package_idx" ON "client_package_events" USING btree ("package_id","at");--> statement-breakpoint
CREATE INDEX "client_packages_account_idx" ON "client_packages" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "client_packages_client_idx" ON "client_packages" USING btree ("client_id");--> statement-breakpoint
-- Server-only tables (the app connects as the table owner); deny everything to the Supabase API roles
ALTER TABLE "client_packages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "client_package_events" ENABLE ROW LEVEL SECURITY;

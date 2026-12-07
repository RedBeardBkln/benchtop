CREATE TABLE "client_package_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_package_events" DROP CONSTRAINT "client_package_events_kind_chk";--> statement-breakpoint
ALTER TABLE "client_packages" ADD COLUMN "recipients" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "client_package_codes" ADD CONSTRAINT "client_package_codes_package_id_client_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."client_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_package_codes_package_idx" ON "client_package_codes" USING btree ("package_id","created_at");--> statement-breakpoint
ALTER TABLE "client_package_events" ADD CONSTRAINT "client_package_events_kind_chk" CHECK ("client_package_events"."kind" in ('viewed', 'code_sent', 'code_failed', 'unlocked', 'downloaded', 'emailed'));--> statement-breakpoint
-- Server-only table (the app connects as the table owner); deny everything to the Supabase API roles
ALTER TABLE "client_package_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Packages already emailed: the addresses they went to can receive access codes
UPDATE "client_packages" p SET "recipients" = sub.emails
FROM (
  SELECT e."package_id", array_agg(DISTINCT lower(trim(x))) AS emails
  FROM "client_package_events" e, unnest(string_to_array(e."detail", ',')) AS x
  WHERE e."kind" = 'emailed' AND e."detail" IS NOT NULL AND trim(x) <> ''
  GROUP BY e."package_id"
) sub
WHERE p."id" = sub."package_id";

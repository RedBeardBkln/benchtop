CREATE TABLE "sous_chef_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid,
	"title" text NOT NULL,
	"format" text NOT NULL,
	"spec" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sous_chef_documents_format_chk" CHECK ("sous_chef_documents"."format" in ('pdf', 'docx', 'xlsx'))
);
--> statement-breakpoint
ALTER TABLE "sous_chef_documents" ADD CONSTRAINT "sous_chef_documents_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sous_chef_documents" ADD CONSTRAINT "sous_chef_documents_conversation_id_sous_chef_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."sous_chef_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sous_chef_documents" ADD CONSTRAINT "sous_chef_documents_message_id_sous_chef_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."sous_chef_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sous_chef_documents_conversation_idx" ON "sous_chef_documents" USING btree ("conversation_id","created_at");--> statement-breakpoint
-- Server-only table (the app connects as the table owner); deny everything to the Supabase API roles
ALTER TABLE "sous_chef_documents" ENABLE ROW LEVEL SECURITY;

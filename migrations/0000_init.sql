CREATE SEQUENCE "public"."order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1002 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."return_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"line1" text NOT NULL,
	"city" text NOT NULL,
	"postcode" text NOT NULL,
	"phone" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "addresses_name_length" CHECK (char_length("addresses"."name") BETWEEN 1 AND 80),
	CONSTRAINT "addresses_line1_length" CHECK (char_length("addresses"."line1") BETWEEN 1 AND 120),
	CONSTRAINT "addresses_city_length" CHECK (char_length("addresses"."city") BETWEEN 1 AND 60),
	CONSTRAINT "addresses_postcode_length" CHECK (char_length("addresses"."postcode") BETWEEN 1 AND 12),
	CONSTRAINT "addresses_phone_length" CHECK (char_length("addresses"."phone") BETWEEN 1 AND 24)
);
--> statement-breakpoint
CREATE TABLE "cart_items" (
	"user_id" text NOT NULL,
	"product_id" integer NOT NULL,
	"colour" text DEFAULT '' NOT NULL,
	"qty" integer NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_items_pkey" PRIMARY KEY("user_id","product_id","colour"),
	CONSTRAINT "cart_items_qty_range" CHECK ("cart_items"."qty" BETWEEN 1 AND 10),
	CONSTRAINT "cart_items_colour_length" CHECK (char_length("cart_items"."colour") <= 40)
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"order_id" uuid NOT NULL,
	"status" text NOT NULL,
	"actor" text NOT NULL,
	"actor_id" text,
	"note" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_events_status_check" CHECK ("order_events"."status" IN ('pending', 'failed', 'processing', 'in-transit', 'delivered', 'cancelled')),
	CONSTRAINT "order_events_actor_check" CHECK ("order_events"."actor" IN ('user', 'admin', 'system')),
	CONSTRAINT "order_events_actor_id_matches_actor" CHECK (("order_events"."actor_id" IS NULL) = ("order_events"."actor" = 'system')),
	CONSTRAINT "order_events_note_length" CHECK ("order_events"."note" IS NULL OR char_length("order_events"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"colour" text DEFAULT '' NOT NULL,
	"qty" integer NOT NULL,
	"unit_price_cents" integer NOT NULL,
	CONSTRAINT "order_items_order_position_unique" UNIQUE("order_id","position"),
	CONSTRAINT "order_items_order_product_colour_unique" UNIQUE("order_id","product_id","colour"),
	CONSTRAINT "order_items_id_order_unique" UNIQUE("id","order_id"),
	CONSTRAINT "order_items_position_not_negative" CHECK ("order_items"."position" >= 0),
	CONSTRAINT "order_items_name_length" CHECK (char_length("order_items"."name") BETWEEN 1 AND 200),
	CONSTRAINT "order_items_colour_length" CHECK (char_length("order_items"."colour") <= 40),
	CONSTRAINT "order_items_qty_range" CHECK ("order_items"."qty" BETWEEN 1 AND 10),
	CONSTRAINT "order_items_unit_price_range" CHECK ("order_items"."unit_price_cents" BETWEEN 1 AND 1000000)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" integer DEFAULT nextval('order_number_seq') NOT NULL,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"idempotency_key" uuid,
	"subtotal_cents" integer NOT NULL,
	"tax_cents" integer NOT NULL,
	"delivery_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer NOT NULL,
	"ship_name" text NOT NULL,
	"ship_line1" text NOT NULL,
	"ship_city" text NOT NULL,
	"ship_postcode" text NOT NULL,
	"ship_phone" text NOT NULL,
	"payment_method" text NOT NULL,
	"payment_last4" text,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"estimated_delivery" date NOT NULL,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"stock_release_pending" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number"),
	CONSTRAINT "orders_user_idempotency_key_unique" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" IN ('pending', 'failed', 'processing', 'in-transit', 'delivered', 'cancelled')),
	CONSTRAINT "orders_payment_method_check" CHECK ("orders"."payment_method" IN ('card', 'upi', 'netbanking')),
	CONSTRAINT "orders_payment_last4_format" CHECK ("orders"."payment_last4" IS NULL OR ("orders"."payment_method" = 'card' AND "orders"."payment_last4" ~ '^[0-9]{4}$')),
	CONSTRAINT "orders_email_length" CHECK (char_length("orders"."email") BETWEEN 3 AND 254),
	CONSTRAINT "orders_money_not_negative" CHECK ("orders"."subtotal_cents" >= 0 AND "orders"."tax_cents" >= 0 AND "orders"."delivery_cents" >= 0),
	CONSTRAINT "orders_total_adds_up" CHECK ("orders"."total_cents" = "orders"."subtotal_cents" + "orders"."tax_cents" + "orders"."delivery_cents"),
	CONSTRAINT "orders_ship_name_length" CHECK (char_length("orders"."ship_name") BETWEEN 1 AND 80),
	CONSTRAINT "orders_ship_line1_length" CHECK (char_length("orders"."ship_line1") BETWEEN 1 AND 120),
	CONSTRAINT "orders_ship_city_length" CHECK (char_length("orders"."ship_city") BETWEEN 1 AND 60),
	CONSTRAINT "orders_ship_postcode_length" CHECK (char_length("orders"."ship_postcode") BETWEEN 1 AND 12),
	CONSTRAINT "orders_ship_phone_length" CHECK (char_length("orders"."ship_phone") BETWEEN 1 AND 24),
	CONSTRAINT "orders_shipped_at_matches_status" CHECK (("orders"."shipped_at" IS NOT NULL) = ("orders"."status" IN ('in-transit', 'delivered'))),
	CONSTRAINT "orders_delivered_at_matches_status" CHECK (("orders"."delivered_at" IS NOT NULL) = ("orders"."status" = 'delivered')),
	CONSTRAINT "orders_cancelled_at_matches_status" CHECK (("orders"."cancelled_at" IS NOT NULL) = ("orders"."status" = 'cancelled')),
	CONSTRAINT "orders_timestamps_in_order" CHECK (("orders"."shipped_at" IS NULL OR "orders"."shipped_at" >= "orders"."placed_at")
    AND ("orders"."delivered_at" IS NULL OR "orders"."delivered_at" >= "orders"."shipped_at")
    AND ("orders"."cancelled_at" IS NULL OR "orders"."cancelled_at" >= "orders"."placed_at")),
	CONSTRAINT "orders_failed_has_no_key" CHECK ("orders"."status" <> 'failed' OR "orders"."idempotency_key" IS NULL),
	CONSTRAINT "orders_release_pending_status" CHECK (NOT "orders"."stock_release_pending" OR "orders"."status" IN ('failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "return_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "return_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"return_id" uuid NOT NULL,
	"status" text NOT NULL,
	"actor" text NOT NULL,
	"actor_id" text,
	"note" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "return_events_status_check" CHECK ("return_events"."status" IN ('requested', 'approved', 'rejected', 'received', 'refunded')),
	CONSTRAINT "return_events_actor_check" CHECK ("return_events"."actor" IN ('user', 'admin', 'system')),
	CONSTRAINT "return_events_actor_id_matches_actor" CHECK (("return_events"."actor_id" IS NULL) = ("return_events"."actor" = 'system')),
	CONSTRAINT "return_events_note_length" CHECK ("return_events"."note" IS NULL OR char_length("return_events"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"return_number" integer DEFAULT nextval('return_number_seq') NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"qty" integer NOT NULL,
	"reason" text NOT NULL,
	"refund_method" text NOT NULL,
	"refund_cents" integer NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "returns_return_number_unique" UNIQUE("return_number"),
	CONSTRAINT "returns_status_check" CHECK ("returns"."status" IN ('requested', 'approved', 'rejected', 'received', 'refunded')),
	CONSTRAINT "returns_reason_check" CHECK ("returns"."reason" IN ('changed_mind', 'damaged', 'not_as_described', 'wrong_item', 'doesnt_fit')),
	CONSTRAINT "returns_refund_method_check" CHECK ("returns"."refund_method" IN ('original', 'credit')),
	CONSTRAINT "returns_qty_range" CHECK ("returns"."qty" BETWEEN 1 AND 10),
	CONSTRAINT "returns_refund_not_negative" CHECK ("returns"."refund_cents" >= 0),
	CONSTRAINT "returns_approved_at_matches_status" CHECK (("returns"."approved_at" IS NOT NULL) = ("returns"."status" IN ('approved', 'received', 'refunded'))),
	CONSTRAINT "returns_rejected_at_matches_status" CHECK (("returns"."rejected_at" IS NOT NULL) = ("returns"."status" = 'rejected')),
	CONSTRAINT "returns_received_at_matches_status" CHECK (("returns"."received_at" IS NOT NULL) = ("returns"."status" IN ('received', 'refunded'))),
	CONSTRAINT "returns_refunded_at_matches_status" CHECK (("returns"."refunded_at" IS NOT NULL) = ("returns"."status" = 'refunded')),
	CONSTRAINT "returns_timestamps_in_order" CHECK (("returns"."approved_at" IS NULL OR "returns"."approved_at" >= "returns"."requested_at")
    AND ("returns"."rejected_at" IS NULL OR "returns"."rejected_at" >= "returns"."requested_at")
    AND ("returns"."received_at" IS NULL OR "returns"."received_at" >= "returns"."approved_at")
    AND ("returns"."refunded_at" IS NULL OR "returns"."refunded_at" >= "returns"."received_at"))
);
--> statement-breakpoint
CREATE TABLE "wishlist_items" (
	"user_id" text NOT NULL,
	"product_id" integer NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wishlist_items_pkey" PRIMARY KEY("user_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_events" ADD CONSTRAINT "return_events_return_id_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_item_fk" FOREIGN KEY ("order_item_id","order_id") REFERENCES "public"."order_items"("id","order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "addresses_dedupe_unique" ON "addresses" USING btree ("user_id",lower("name"),lower("line1"),lower("postcode"));--> statement-breakpoint
CREATE UNIQUE INDEX "addresses_one_default_per_user" ON "addresses" USING btree ("user_id") WHERE "addresses"."is_default";--> statement-breakpoint
CREATE INDEX "order_events_order_at_idx" ON "order_events" USING btree ("order_id","at");--> statement-breakpoint
CREATE INDEX "orders_user_placed_idx" ON "orders" USING btree ("user_id","placed_at");--> statement-breakpoint
CREATE INDEX "orders_status_placed_idx" ON "orders" USING btree ("status","placed_at");--> statement-breakpoint
CREATE INDEX "orders_release_pending_idx" ON "orders" USING btree ("id") WHERE "orders"."stock_release_pending";--> statement-breakpoint
CREATE INDEX "return_events_return_at_idx" ON "return_events" USING btree ("return_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "returns_one_open_per_item" ON "returns" USING btree ("order_item_id") WHERE "returns"."status" <> 'rejected';--> statement-breakpoint
CREATE INDEX "returns_user_requested_idx" ON "returns" USING btree ("user_id","requested_at");--> statement-breakpoint
CREATE INDEX "returns_status_requested_idx" ON "returns" USING btree ("status","requested_at");
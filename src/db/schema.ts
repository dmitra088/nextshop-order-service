// order_db, as docs/backend/database.md (nextshop-infra) defines it: carts, wishlists, addresses, orders with their
// items and history, and returns. Constraint and index names are part of the design: handlers match on them.
// After a change, `npm run db:generate -- --name=<change>` writes the migration; commit it with the schema.
//
// user_id columns hold Better Auth user ids (auth_db) and product_id columns catalog product ids (catalog_db). Neither
// has a foreign key: nothing joins across databases.
import { relations, sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgSequence,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  EVENT_ACTORS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  REFUND_METHODS,
  RETURN_REASONS,
  RETURN_STATUSES,
} from "./statuses.js";

/** `<column> IN ('a', 'b')` for a CHECK. The values are compile-time constants, never user input. */
export const inList = (column: AnyPgColumn, values: readonly string[]): SQL =>
  sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(", "))})`;

const length = (column: AnyPgColumn, min: number, max: number): SQL =>
  sql`char_length(${column}) BETWEEN ${sql.raw(String(min))} AND ${sql.raw(String(max))}`;

/** Order numbers continue Phase 1's numbering (#1001 was the sample order). They can have gaps. */
export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 1002, maxValue: 2147483647 });
/** Shown as "R" + number (R1001). */
export const returnNumberSeq = pgSequence("return_number_seq", { startWith: 1001, maxValue: 2147483647 });

/** A signed-in shopper's cart is the set of rows with their user_id; there's no carts table. */
export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id").notNull(),
    productId: integer("product_id").notNull(),
    /** '' means "no colour": a NULL can't be part of a primary key. */
    colour: text("colour").notNull().default(""),
    qty: integer("qty").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "cart_items_pkey", columns: [t.userId, t.productId, t.colour] }),
    check("cart_items_qty_range", sql`${t.qty} BETWEEN 1 AND 10`),
    check("cart_items_colour_length", sql`char_length(${t.colour}) <= 40`),
  ]
);

/** At most 100 rows per user (checked by order-service). */
export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: text("user_id").notNull(),
    productId: integer("product_id").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "wishlist_items_pkey", columns: [t.userId, t.productId] })]
);

/** Only place-order adds or updates an address (an upsert of the ship-to); a user's first address is the default. */
export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    line1: text("line1").notNull(),
    city: text("city").notNull(),
    postcode: text("postcode").notNull(),
    phone: text("phone").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("addresses_name_length", length(t.name, 1, 80)),
    check("addresses_line1_length", length(t.line1, 1, 120)),
    check("addresses_city_length", length(t.city, 1, 60)),
    check("addresses_postcode_length", length(t.postcode, 1, 12)),
    check("addresses_phone_length", length(t.phone, 1, 24)),
    uniqueIndex("addresses_dedupe_unique").on(
      t.userId,
      sql`lower(${t.name})`,
      sql`lower(${t.line1})`,
      sql`lower(${t.postcode})`
    ),
    uniqueIndex("addresses_one_default_per_user")
      .on(t.userId)
      .where(sql`${t.isDefault}`),
  ]
);

export const orders = pgTable(
  "orders",
  {
    /** Internal; outside order-service it's only the reservation key sent to catalog-service. */
    id: uuid("id").primaryKey().defaultRandom(),
    /** The public order id ("1002"), web-kit's Order.id. */
    orderNumber: integer("order_number")
      .notNull()
      .default(sql`nextval('order_number_seq')`),
    /** Copied from the session, never from the request. */
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("pending"),
    /** The checkout's checkoutId (Idempotency-Key). NULL on failed attempts and demo orders. */
    idempotencyKey: uuid("idempotency_key"),
    /** USD cents. tax = round(subtotal * 8 / 100); delivery is free for now. */
    subtotalCents: integer("subtotal_cents").notNull(),
    taxCents: integer("tax_cents").notNull(),
    deliveryCents: integer("delivery_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    // Snapshots of the checkout. No card data is stored.
    shipName: text("ship_name").notNull(),
    shipLine1: text("ship_line1").notNull(),
    shipCity: text("ship_city").notNull(),
    shipPostcode: text("ship_postcode").notNull(),
    shipPhone: text("ship_phone").notNull(),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull(),
    paymentLast4: text("payment_last4"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    /** The UTC date of placed_at plus 5 days. */
    estimatedDelivery: date("estimated_delivery", { mode: "string" }).notNull(),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** True from failed/cancelled until catalog-service confirms the stock release. */
    stockReleasePending: boolean("stock_release_pending").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    unique("orders_order_number_unique").on(t.orderNumber),
    // NULLs are distinct here, so failed attempts and demo orders (no key) never collide.
    unique("orders_user_idempotency_key_unique").on(t.userId, t.idempotencyKey),
    check("orders_status_check", inList(t.status, ORDER_STATUSES)),
    check("orders_payment_method_check", inList(t.paymentMethod, PAYMENT_METHODS)),
    check(
      "orders_payment_last4_format",
      sql`${t.paymentLast4} IS NULL OR (${t.paymentMethod} = 'card' AND ${t.paymentLast4} ~ '^[0-9]{4}$')`
    ),
    check("orders_email_length", length(t.email, 3, 254)),
    check(
      "orders_money_not_negative",
      sql`${t.subtotalCents} >= 0 AND ${t.taxCents} >= 0 AND ${t.deliveryCents} >= 0`
    ),
    check("orders_total_adds_up", sql`${t.totalCents} = ${t.subtotalCents} + ${t.taxCents} + ${t.deliveryCents}`),
    check("orders_ship_name_length", length(t.shipName, 1, 80)),
    check("orders_ship_line1_length", length(t.shipLine1, 1, 120)),
    check("orders_ship_city_length", length(t.shipCity, 1, 60)),
    check("orders_ship_postcode_length", length(t.shipPostcode, 1, 12)),
    check("orders_ship_phone_length", length(t.shipPhone, 1, 24)),
    check(
      "orders_shipped_at_matches_status",
      sql`(${t.shippedAt} IS NOT NULL) = (${t.status} IN ('in-transit', 'delivered'))`
    ),
    check("orders_delivered_at_matches_status", sql`(${t.deliveredAt} IS NOT NULL) = (${t.status} = 'delivered')`),
    check("orders_cancelled_at_matches_status", sql`(${t.cancelledAt} IS NOT NULL) = (${t.status} = 'cancelled')`),
    check(
      "orders_timestamps_in_order",
      sql`(${t.shippedAt} IS NULL OR ${t.shippedAt} >= ${t.placedAt})
    AND (${t.deliveredAt} IS NULL OR ${t.deliveredAt} >= ${t.shippedAt})
    AND (${t.cancelledAt} IS NULL OR ${t.cancelledAt} >= ${t.placedAt})`
    ),
    check("orders_failed_has_no_key", sql`${t.status} <> 'failed' OR ${t.idempotencyKey} IS NULL`),
    check(
      "orders_release_pending_status",
      sql`NOT ${t.stockReleasePending} OR ${t.status} IN ('failed', 'cancelled')`
    ),
    // Ascending: PostgreSQL scans them backwards for ORDER BY placed_at DESC.
    index("orders_user_placed_idx").on(t.userId, t.placedAt),
    index("orders_status_placed_idx").on(t.status, t.placedAt),
    index("orders_release_pending_idx")
      .on(t.id)
      .where(sql`${t.stockReleasePending}`),
  ]
);

/** Name, colour and price are snapshots taken at placement: catalog edits never change a past order. */
export const orderItems = pgTable(
  "order_items",
  {
    /** web-kit's OrderItem.id; the return form's value is <orderNumber>:<orderItemId>. */
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** The line's index in the cart at placement (0-based). */
    position: smallint("position").notNull(),
    productId: integer("product_id").notNull(),
    name: text("name").notNull(),
    colour: text("colour").notNull().default(""),
    qty: integer("qty").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
  },
  (t) => [
    unique("order_items_order_position_unique").on(t.orderId, t.position),
    unique("order_items_order_product_colour_unique").on(t.orderId, t.productId, t.colour),
    unique("order_items_id_order_unique").on(t.id, t.orderId),
    check("order_items_position_not_negative", sql`${t.position} >= 0`),
    check("order_items_name_length", length(t.name, 1, 200)),
    check("order_items_colour_length", sql`char_length(${t.colour}) <= 40`),
    check("order_items_qty_range", sql`${t.qty} BETWEEN 1 AND 10`),
    check("order_items_unit_price_range", sql`${t.unitPriceCents} BETWEEN 1 AND 1000000`),
  ]
);

/** One row per transition: the status the order moved to, who moved it and when. Kept forever, never updated. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: text("status", { enum: ORDER_STATUSES }).notNull(),
    actor: text("actor", { enum: EVENT_ACTORS }).notNull(),
    /** The acting shopper's or admin's Better Auth id; NULL for system. */
    actorId: text("actor_id"),
    note: text("note"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("order_events_status_check", inList(t.status, ORDER_STATUSES)),
    check("order_events_actor_check", inList(t.actor, EVENT_ACTORS)),
    check("order_events_actor_id_matches_actor", sql`(${t.actorId} IS NULL) = (${t.actor} = 'system')`),
    check("order_events_note_length", sql`${t.note} IS NULL OR char_length(${t.note}) <= 500`),
    index("order_events_order_at_idx").on(t.orderId, t.at),
  ]
);

/** One return covers one order item at its full quantity. Returns never restock. */
export const returns = pgTable(
  "returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    returnNumber: integer("return_number")
      .notNull()
      .default(sql`nextval('return_number_seq')`),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    orderItemId: uuid("order_item_id").notNull(),
    /** Copied from the order, so "my returns" needs no join for scoping. */
    userId: text("user_id").notNull(),
    qty: integer("qty").notNull(),
    reason: text("reason", { enum: RETURN_REASONS }).notNull(),
    refundMethod: text("refund_method", { enum: REFUND_METHODS }).notNull(),
    /** Fixed at request time: unit price × qty plus 8% tax, rounded. */
    refundCents: integer("refund_cents").notNull(),
    status: text("status", { enum: RETURN_STATUSES }).notNull().default("requested"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    unique("returns_return_number_unique").on(t.returnNumber),
    // The item belongs to the order.
    foreignKey({
      name: "returns_order_item_fk",
      columns: [t.orderItemId, t.orderId],
      foreignColumns: [orderItems.id, orderItems.orderId],
    }),
    check("returns_status_check", inList(t.status, RETURN_STATUSES)),
    check("returns_reason_check", inList(t.reason, RETURN_REASONS)),
    check("returns_refund_method_check", inList(t.refundMethod, REFUND_METHODS)),
    check("returns_qty_range", sql`${t.qty} BETWEEN 1 AND 10`),
    check("returns_refund_not_negative", sql`${t.refundCents} >= 0`),
    check(
      "returns_approved_at_matches_status",
      sql`(${t.approvedAt} IS NOT NULL) = (${t.status} IN ('approved', 'received', 'refunded'))`
    ),
    check("returns_rejected_at_matches_status", sql`(${t.rejectedAt} IS NOT NULL) = (${t.status} = 'rejected')`),
    check(
      "returns_received_at_matches_status",
      sql`(${t.receivedAt} IS NOT NULL) = (${t.status} IN ('received', 'refunded'))`
    ),
    check("returns_refunded_at_matches_status", sql`(${t.refundedAt} IS NOT NULL) = (${t.status} = 'refunded')`),
    check(
      "returns_timestamps_in_order",
      sql`(${t.approvedAt} IS NULL OR ${t.approvedAt} >= ${t.requestedAt})
    AND (${t.rejectedAt} IS NULL OR ${t.rejectedAt} >= ${t.requestedAt})
    AND (${t.receivedAt} IS NULL OR ${t.receivedAt} >= ${t.approvedAt})
    AND (${t.refundedAt} IS NULL OR ${t.refundedAt} >= ${t.receivedAt})`
    ),
    // One open return per item; a rejection frees the item again.
    uniqueIndex("returns_one_open_per_item")
      .on(t.orderItemId)
      .where(sql`${t.status} <> 'rejected'`),
    index("returns_user_requested_idx").on(t.userId, t.requestedAt),
    index("returns_status_requested_idx").on(t.status, t.requestedAt),
  ]
);

/** The same shape and rules as order_events. */
export const returnEvents = pgTable(
  "return_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "cascade" }),
    status: text("status", { enum: RETURN_STATUSES }).notNull(),
    actor: text("actor", { enum: EVENT_ACTORS }).notNull(),
    actorId: text("actor_id"),
    note: text("note"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("return_events_status_check", inList(t.status, RETURN_STATUSES)),
    check("return_events_actor_check", inList(t.actor, EVENT_ACTORS)),
    check("return_events_actor_id_matches_actor", sql`(${t.actorId} IS NULL) = (${t.actor} = 'system')`),
    check("return_events_note_length", sql`${t.note} IS NULL OR char_length(${t.note}) <= 500`),
    index("return_events_return_at_idx").on(t.returnId, t.at),
  ]
);

export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
  events: many(orderEvents),
  returns: many(returns),
}));

export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  returns: many(returns),
}));

export const orderEventsRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, { fields: [orderEvents.orderId], references: [orders.id] }),
}));

export const returnsRelations = relations(returns, ({ one, many }) => ({
  order: one(orders, { fields: [returns.orderId], references: [orders.id] }),
  item: one(orderItems, { fields: [returns.orderItemId], references: [orderItems.id] }),
  events: many(returnEvents),
}));

export const returnEventsRelations = relations(returnEvents, ({ one }) => ({
  return: one(returns, { fields: [returnEvents.returnId], references: [returns.id] }),
}));

export type CartItem = typeof cartItems.$inferSelect;
export type WishlistItem = typeof wishlistItems.$inferSelect;
export type Address = typeof addresses.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderEvent = typeof orderEvents.$inferSelect;
export type Return = typeof returns.$inferSelect;
export type ReturnEvent = typeof returnEvents.$inferSelect;
export type OrderWithItems = Order & { items: OrderItem[] };

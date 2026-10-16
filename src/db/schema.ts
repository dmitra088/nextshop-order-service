// Draft tables for Phase 2. They mirror web-kit's demo orders (commerce/orders, commerce/checkout), which live in a
// cookie until this service takes over. Generate migrations with `npm run db:generate` once the design settles.
import { relations, sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const ORDER_STATUSES = ["processing", "in-transit", "delivered"] as const;
export const orderStatus = pgEnum("order_status", ORDER_STATUSES);

export type Address = { name: string; line1: string; city: string; postcode: string; phone: string };

export const orders = pgTable(
  "orders",
  {
    /** The customer-facing order number, e.g. "1001". */
    id: text("id").primaryKey(),
    /** Better Auth user id. It lives in auth_db, so there's no foreign key across databases. */
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    status: orderStatus("status").notNull().default("processing"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Actual date once delivered, estimated before that. */
    deliveryDate: date("delivery_date", { mode: "string" }),
    /** USD, in cents. Tax is 8%; delivery is free for now. */
    subtotalCents: integer("subtotal_cents").notNull(),
    taxCents: integer("tax_cents").notNull(),
    deliveryCents: integer("delivery_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    shipTo: jsonb("ship_to").$type<Address>().notNull(),
    /** Display summary such as "Card ending 4242" or "UPI". No card data is ever stored. */
    payment: text("payment").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("orders_user_placed_idx").on(table.userId, table.placedAt.desc()),
    check("orders_total_adds_up", sql`${table.totalCents} = ${table.subtotalCents} + ${table.taxCents} + ${table.deliveryCents}`),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** Catalog product id. The catalog lives in another database, so name and price are snapshotted here. */
    productId: text("product_id").notNull(),
    name: text("name").notNull(),
    colour: text("colour"),
    qty: integer("qty").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
  },
  (table) => [
    index("order_items_order_idx").on(table.orderId),
    check("order_items_qty_range", sql`${table.qty} BETWEEN 1 AND 10`),
    check("order_items_price_not_negative", sql`${table.unitPriceCents} >= 0`),
  ]
);

export const ordersRelations = relations(orders, ({ many }) => ({ items: many(orderItems) }));
export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}));

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderWithItems = Order & { items: OrderItem[] };

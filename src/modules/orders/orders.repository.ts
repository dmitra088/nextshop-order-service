import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import { orderItems, orders, type OrderWithItems } from "../../db/schema.js";
import { VISIBLE_ORDER_STATUSES } from "../../db/statuses.js";
import type { ListOrdersQuery } from "./orders.schema.js";

/** Every read of orders carries this: `pending` and `failed` orders are never shown. */
export const visibleOrders = inArray(orders.status, VISIBLE_ORDER_STATUSES);

/** Data access for orders. Only this layer talks to Drizzle. */
export class OrdersRepository {
  constructor(private readonly db: Database) {}

  /** Draft of the history query (nothing calls it yet): one customer's orders with their items. */
  listForUser(userId: string, query: ListOrdersQuery): Promise<OrderWithItems[]> {
    return this.db.query.orders.findMany({
      where: and(eq(orders.userId, userId), visibleOrders, query.status ? eq(orders.status, query.status) : undefined),
      with: { items: { orderBy: [asc(orderItems.position)] } },
      orderBy: [desc(orders.placedAt), desc(orders.orderNumber)],
      limit: query.limit,
    });
  }
}

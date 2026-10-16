import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import { orders, type OrderWithItems } from "../../db/schema.js";
import type { ListOrdersQuery } from "./orders.schema.js";

/** Data access for orders. Only this layer talks to Drizzle. */
export class OrdersRepository {
  constructor(private readonly db: Database) {}

  /** Draft of the Phase 2 history query (nothing calls it yet): one customer's orders with their items. */
  listForUser(userId: string, query: ListOrdersQuery): Promise<OrderWithItems[]> {
    return this.db.query.orders.findMany({
      where: and(eq(orders.userId, userId), query.status ? eq(orders.status, query.status) : undefined),
      with: { items: true },
      orderBy: [desc(orders.placedAt)],
      limit: query.limit,
    });
  }
}

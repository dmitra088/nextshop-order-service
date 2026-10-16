import { requireUser, validate } from "@dmitra088/nextshop-service-kit";
import express, { type Router } from "express";
import type { Database } from "../../db/client.js";
import { OrdersController } from "./orders.controller.js";
import { OrdersRepository } from "./orders.repository.js";
import { listOrdersQuery } from "./orders.schema.js";
import { OrdersService } from "./orders.service.js";

export type OrdersRouterDeps = {
  db: Database;
  /** auth-service on the internal network, for requireUser. */
  authInternalUrl: string;
};

/** Mounted at /api/orders. Every route needs a signed-in customer. */
export function ordersRouter({ db, authInternalUrl }: OrdersRouterDeps): Router {
  const controller = new OrdersController(new OrdersService(new OrdersRepository(db)));
  const router = express.Router();
  router.use(requireUser({ authInternalUrl }));
  router.get("/", validate({ query: listOrdersQuery }), controller.list);
  return router;
}

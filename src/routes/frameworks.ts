import type { FastifyInstance } from "fastify";
import { listFrameworks } from "../frameworks/index.js";

export async function frameworkRoutes(app: FastifyInstance) {
  // GET /frameworks: the profiles a scan can be run against (public)
  app.get("/frameworks", async () => listFrameworks());
}

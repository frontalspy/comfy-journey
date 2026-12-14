import { type AppSettings, updateSettingsRequestSchema } from "@comfy/shared";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { validateBody } from "../core/kit/index.js";
import type { AppDatabase } from "../db/client.js";
import { userSettings } from "../db/schema.js";
import type { AppServices } from "../services.js";
import { ownerOf } from "./helpers.js";

/** An owner's stored settings, or the defaults (NSFW hidden). */
export async function readSettings(db: AppDatabase, ownerId: string): Promise<AppSettings> {
  const [row] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.ownerId, ownerId))
    .limit(1);
  return { nsfwVisible: row?.nsfwVisible ?? false };
}

export function settingsRoutes(services: AppServices): Router {
  const router = Router();
  const { db } = services;
  const read = (ownerId: string): Promise<AppSettings> => readSettings(db, ownerId);

  router.get("/settings", async (req, res) => {
    res.json(await read(ownerOf(req)));
  });

  router.put("/settings", validateBody(updateSettingsRequestSchema), async (req, res) => {
    const ownerId = ownerOf(req);
    const { nsfwVisible } = req.body as AppSettings;
    await db
      .insert(userSettings)
      .values({ ownerId, nsfwVisible })
      .onConflictDoUpdate({ target: userSettings.ownerId, set: { nsfwVisible } });
    res.json(await read(ownerId));
  });
  return router;
}

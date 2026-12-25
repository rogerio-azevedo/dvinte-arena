import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import { user } from "./auth";

export const userDiceStyle = pgTable("user_dice_style", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  style: jsonb("style").$type<DiceCustomization>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

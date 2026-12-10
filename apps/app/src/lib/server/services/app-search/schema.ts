import { z } from "zod";

const searchAppInputSchema = z.object({
  term: z.string().trim().min(1).max(120),
});

export { searchAppInputSchema };

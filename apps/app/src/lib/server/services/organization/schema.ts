import { z } from "zod";

const deleteOrganizationInputSchema = z.object({
  name: z.string().min(1).max(64),
});

export { deleteOrganizationInputSchema };

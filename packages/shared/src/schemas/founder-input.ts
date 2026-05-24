import { z } from 'zod';

export const founderInputSchema = z.object({
  productIdea: z.string().min(10).max(10_000),
  targetCustomer: z.string().min(3).max(5_000),
  marketPositioning: z.string().min(3).max(5_000),
  productGoals: z.string().min(3).max(5_000),
  constraints: z.string().max(5_000).optional().default(''),
  preferredTechStack: z.string().max(2_000).optional().default(''),
  budgetTime: z.string().max(2_000).optional().default(''),
});

export type FounderInput = z.infer<typeof founderInputSchema>;

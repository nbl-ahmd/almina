import { z } from 'zod';

/** A Google Business Profile "ask for reviews" link: the g.page short link or the writereview URL. Maps place links are refused:
 *  they open the profile, not the review form. */
export const googleReviewLinkSchema = z.url().max(500)
  .refine(value => value.startsWith('https://g.page/') || value.startsWith('https://search.google.com/local/writereview?'), 'Use the "Ask for reviews" link from Google Business Profile.');

export const reviewRequestBranchSchema = z.object({
  branchId: z.uuid(),
  url: googleReviewLinkSchema,
  /** The name Google shows for this branch when it differs from Al Mina (three branches are listed under other names). */
  googleName: z.string().trim().max(120).default(''),
}).strict();
export type ReviewRequestBranch = z.infer<typeof reviewRequestBranchSchema>;

const branches = z.array(reviewRequestBranchSchema).max(20).superRefine((value, context) => {
  if (new Set(value.map(branch => branch.branchId)).size !== value.length) context.addIssue({ code: 'custom', message: 'Each branch can have one review link.' });
});

/** What an administrator saves. `enabledAt` is never accepted from the browser: the server stamps it when the switch turns on. */
export const reviewRequestSettingsInputSchema = z.object({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  branches,
}).strict();
export type ReviewRequestSettingsInput = z.infer<typeof reviewRequestSettingsInputSchema>;

export const reviewRequestSettingsSchema = reviewRequestSettingsInputSchema.extend({
  /** Only orders dispatched after this moment are asked, so switching on never emails a backlog. */
  enabledAt: z.iso.datetime().nullable(),
  /** The pharmacy-wide Google review link (Growth → Pharmacy details), used for a branch with no link of its own. */
  fallbackUrl: z.string(),
  /** False while the email provider is not configured for marketing-class mail: nothing is sent even when enabled. */
  emailReady: z.boolean(),
}).strict();
export type ReviewRequestSettings = z.infer<typeof reviewRequestSettingsSchema>;

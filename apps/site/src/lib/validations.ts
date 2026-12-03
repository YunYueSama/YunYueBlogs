import { z } from 'zod';

export const credentialsSchema = z.object({
  username: z.string().trim().min(1).max(80),
  // bcrypt only distinguishes the first 72 UTF-8 bytes.
  password: z
    .string()
    .min(1)
    .refine((value) => new TextEncoder().encode(value).length <= 72),
});
export const newCredentialsSchema = credentialsSchema.extend({
  password: credentialsSchema.shape.password.refine(
    (value) => value.length >= 12,
    '密码至少需要 12 个字符',
  ),
});

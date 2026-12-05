import { z } from 'zod';

const secretSchema = z
  .string()
  .min(32, 'must contain at least 32 characters')
  .refine(
    (value) => !value.toLowerCase().includes('replace_with'),
    'must not use the example placeholder value',
  );

const expirySchema = z
  .string()
  .trim()
  .regex(
    /^[1-9]\d*(?:\.\d+)?\s*(?:ms|s|m|h|d|w|y)$/i,
    'must be a positive duration such as 15m or 7d',
  );

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),

    PORT: z
      .string()
      .regex(/^[1-9]\d*$/, 'must be a positive integer')
      .default('5050')
      .transform(Number)
      .refine((value: number) => value <= 65535, 'must not exceed 65535'),

    MONGODB_URI: z
      .string()
      .trim()
      .min(1, 'is required')
      .refine(
        (value) =>
          value.startsWith('mongodb://') ||
          value.startsWith('mongodb+srv://'),
        'must be a valid MongoDB connection URI',
      ),

    CLIENT_URL: z
      .string()
      .trim()
      .url('must be a valid absolute URL')
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            ['http:', 'https:'].includes(url.protocol) &&
            url.pathname === '/' &&
            !url.search &&
            !url.hash &&
            !url.username &&
            !url.password
          );
        } catch {
          return false;
        }
      }, 'must be an HTTP(S) origin without a path, query, or credentials'),

    JWT_ACCESS_SECRET: secretSchema,
    JWT_REFRESH_SECRET: secretSchema,

    JWT_ACCESS_EXPIRES_IN: expirySchema.default('15m'),
    JWT_REFRESH_EXPIRES_IN: expirySchema.default('7d'),

    DEV_BOOTSTRAP_SECRET: secretSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must be different from JWT_ACCESS_SECRET',
      });
    }

    if (
      value.NODE_ENV === 'production' &&
      !value.CLIENT_URL.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['CLIENT_URL'],
        message: 'must use HTTPS in production',
      });
    }
  });

export type AppEnvironment = z.infer<typeof environmentSchema>;

export const validateEnvironment = (
  environment: NodeJS.ProcessEnv | Record<string, string | undefined>,
): AppEnvironment => {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const field = issue.path.join('.') || 'environment';
        return `${field}: ${issue.message}`;
      })
      .join('\n');

    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  return result.data;
};

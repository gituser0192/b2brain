import "dotenv/config";
import { z } from "zod";

const durationPattern = /^\d+[smhd]$/;
export function isAllowedRestaurantImageEndpoint(value: string, nodeEnv: string) {
  try {
    const url = new URL(value);
    const originOnly = !url.username && !url.password && !url.search && !url.hash && (url.pathname === "/" || url.pathname === "");
    if (!originOnly) return false;
    if (url.protocol === "https:") return true;
    return nodeEnv === "development" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().positive().max(65535).default(5000),
    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (value) =>
          value.startsWith("postgresql://") || value.startsWith("postgres://"),
        "Must be a PostgreSQL URL",
      ),
    DIRECT_URL: z
      .string()
      .url()
      .refine(
        (value) =>
          value.startsWith("postgresql://") || value.startsWith("postgres://"),
        "Must be a PostgreSQL URL",
      )
      .optional(),
    RESTAURANT_IMAGE_BUCKET: z.string().optional().transform((value) => value?.trim() || undefined),
    RESTAURANT_IMAGE_S3_ENDPOINT: z.string().optional().transform((value) => value?.trim() || undefined).refine((value) => !value || isAllowedRestaurantImageEndpoint(value, process.env.NODE_ENV ?? "development"), "Use an HTTPS origin (loopback HTTP only in development)"),
    RESTAURANT_IMAGE_S3_REGION: z.string().optional().transform((value) => value?.trim() || undefined),
    RESTAURANT_IMAGE_S3_ACCESS_KEY_ID: z.string().optional().transform((value) => value?.trim() || undefined),
    RESTAURANT_IMAGE_S3_SECRET_ACCESS_KEY: z.string().optional().transform((value) => value?.trim() || undefined),
    FRONTEND_URL: z.string().url().default("http://localhost:3000"),
    ADDITIONAL_FRONTEND_ORIGIN: z.string().url().optional().transform((value) => value || undefined).refine(
      (value) => !value || new URL(value).origin === value,
      "Must be an exact origin without a path or trailing slash",
    ),
    TRUST_PROXY: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    EXTERNAL_CHANNELS_ENABLED: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    JSON_BODY_LIMIT: z.enum(["256kb", "512kb", "1mb"]).default("1mb"),
    API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(60_000).max(3_600_000).default(900_000),
    API_RATE_LIMIT_MAX: z.coerce.number().int().min(50).max(10_000).default(1000),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z.string().regex(durationPattern).default("15m"),
    REFRESH_TOKEN_SECRET: z.string().min(32),
    REFRESH_TOKEN_EXPIRES_IN: z.string().regex(durationPattern).default("30d"),
    COOKIE_NAME: z.string().min(1).default("b2brain_refresh"),
    COOKIE_SECURE: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
    COOKIE_DOMAIN: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    PASSWORD_HASH_COST: z.coerce.number().int().min(8).max(16).default(12),
    SUPER_ADMIN_EMAIL: z
      .string()
      .email()
      .optional()
      .transform((value) => value?.toLowerCase()),
    BRIDGE_ENCRYPTION_KEY: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    BRIDGE_ENCRYPTION_KEY_V2: z.string().optional().transform((value) => value || undefined),
    META_WHATSAPP_ENABLED: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    META_WHATSAPP_OUTBOUND_ENABLED: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    META_WHATSAPP_VERIFY_TOKEN: z
      .string()
      .min(16)
      .optional()
      .transform((value) => value || undefined),
    META_WHATSAPP_APP_SECRET: z
      .string()
      .min(16)
      .optional()
      .transform((value) => value || undefined),
    META_WHATSAPP_ACCESS_TOKEN: z
      .string()
      .min(20)
      .optional()
      .transform((value) => value || undefined),
    META_WHATSAPP_PHONE_NUMBER_ID: z
      .string()
      .trim()
      .regex(/^\d{5,32}$/)
      .optional()
      .transform((value) => value || undefined),
    META_WHATSAPP_BUSINESS_ACCOUNT_ID: z
      .string()
      .trim()
      .regex(/^\d{5,32}$/)
      .optional()
      .transform((value) => value || undefined),
    META_WHATSAPP_ALLOWED_TEST_RECIPIENTS: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((item) => item.replace(/\D/g, ""))
          .filter(Boolean),
      ),
    META_WHATSAPP_WEBHOOK_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(30000)
      .default(10000),
    META_WHATSAPP_PROVIDER_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(30000)
      .default(10000),
    META_WHATSAPP_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    META_GRAPH_API_VERSION: z.string().default("v23.0"),
    META_LEAD_ADS_ENABLED: z.string().default("false").transform((value) => value === "true"),
    META_LEAD_GRAPH_ENABLED: z.string().default("false").transform((value) => value === "true"),
    META_LEAD_VERIFY_TOKEN: z.string().min(16).optional().transform((value) => value || undefined),
    META_LEAD_APP_SECRET: z.string().min(16).optional().transform((value) => value || undefined),
    META_LEAD_GRAPH_BASE_URL: z.string().url().default("https://graph.facebook.com"),
    META_LEAD_GRAPH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
    META_LEAD_GRAPH_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    META_INSTAGRAM_DM_ENABLED: z.string().default("false").transform((value) => value === "true"),
    META_INSTAGRAM_SIGNATURE_PROVEN: z.string().default("false").transform((value) => value === "true"),
    META_INSTAGRAM_SIGNATURE_PROOF_ENABLED: z.string().default("false").transform((value) => value === "true"),
    META_INSTAGRAM_CONNECT_ENABLED: z.string().default("false").transform((value) => value === "true"),
    META_INSTAGRAM_PRIVATE_ORGANIZATION_ID: z.string().uuid().optional(),
    META_INSTAGRAM_APP_ID: z.string().regex(/^\d+$/).optional(),
    META_INSTAGRAM_REDIRECT_URI: z.string().url().optional(),
    META_INSTAGRAM_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v26.0"),
    META_INSTAGRAM_VERIFY_TOKEN: z.string().min(16).optional().transform((value) => value || undefined),
    META_INSTAGRAM_APP_SECRET: z.string().min(16).optional().transform((value) => value || undefined),
    SMTP_HOST: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_SECURE: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    SMTP_USER: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    SMTP_PASSWORD: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    RESEND_API_KEY: z.string().min(1).optional().transform((value) => value || undefined),
    RESEND_FROM: z.string().default("SATHOS <notifications@mail.sathos.in>"),
    EMAIL_FROM: z.string().default("SATHOS <no-reply@sathos.local>"),
    ENQUIRY_AI_MODE: z
      .enum(["deterministic", "hosted"])
      .default("deterministic"),
    ENQUIRY_AI_KILL_SWITCH: z
      .string()
      .default("false")
      .transform((value) => value === "true"),
    ENQUIRY_AI_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
    ENQUIRY_AI_MODEL: z
      .string()
      .min(1)
      .optional()
      .transform((value) => value || undefined),
    OPENAI_API_KEY: z
      .string()
      .min(1)
      .optional()
      .transform((value) => value || undefined),
    ENQUIRY_AI_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(60000)
      .default(12000),
    ENQUIRY_AI_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    ENQUIRY_AI_MAX_OUTPUT_TOKENS: z.coerce
      .number()
      .int()
      .min(200)
      .max(2000)
      .default(700),
    ENQUIRY_AI_DAILY_REQUEST_LIMIT: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .default(100),
    WORKSPACE_AGENT_REASONING_BACKEND: z.enum(["typescript", "python"]).default("typescript"),
    PYTHON_AGENT_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    PYTHON_AGENT_SERVICE_URL: z.string().url().optional(),
    PYTHON_AGENT_SERVICE_SECRET: z.string().min(32).optional(),
    PYTHON_AGENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(15000),
    PYTHON_AGENT_MAX_ITERATIONS: z.coerce.number().int().min(0).max(1).default(1),
    WORKSPACE_AI_PROVIDER: z.enum(["disabled", "openai"]).default("disabled"),
    WORKSPACE_AI_KILL_SWITCH: z.string().default("false").transform((value) => value === "true"),
    WORKSPACE_AI_DETERMINISTIC_ONLY: z.string().default("true").transform((value) => value === "true"),
    WORKSPACE_AI_MODEL: z.string().min(1).optional().transform((value) => value || undefined),
    WORKSPACE_AI_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
    WORKSPACE_AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(12000),
    WORKSPACE_AI_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    WORKSPACE_AI_MAX_INPUT_CHARS: z.coerce.number().int().min(1000).max(30000).default(12000),
    WORKSPACE_AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(200).max(2000).default(700),
    WORKSPACE_AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(10000000).default(100000),
    WORKSPACE_AI_MONTHLY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(100000000).default(1000000),
    WORKSPACE_AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(10000).default(100),
    WORKSPACE_AI_MAX_TOOL_ITERATIONS: z.coerce.number().int().min(0).max(5).default(1),
    WORKSPACE_AI_CIRCUIT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(20).default(3),
    WORKSPACE_AI_CIRCUIT_RESET_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
    WORKSPACE_AI_INPUT_COST_PER_MILLION_USD: z.coerce.number().min(0).default(0),
    WORKSPACE_AI_OUTPUT_COST_PER_MILLION_USD: z.coerce.number().min(0).default(0),
    PUBLIC_INFORMATION_TOOLS_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  })
  .superRefine((value, context) => {
    if (value.PYTHON_AGENT_ENABLED) {
      if (!value.PYTHON_AGENT_SERVICE_SECRET) context.addIssue({ code: "custom", path: ["PYTHON_AGENT_SERVICE_SECRET"], message: "Internal signing secret required." });
      if (!value.PYTHON_AGENT_SERVICE_URL) context.addIssue({ code: "custom", path: ["PYTHON_AGENT_SERVICE_URL"], message: "Internal service URL required." });
      else {
        const url = new URL(value.PYTHON_AGENT_SERVICE_URL);
        const local = value.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash || url.pathname !== "/")
          context.addIssue({ code: "custom", path: ["PYTHON_AGENT_SERVICE_URL"], message: "Use an HTTPS origin (loopback HTTP only in development)." });
      }
    }
    if (value.META_WHATSAPP_ENABLED) {
      if (!value.EXTERNAL_CHANNELS_ENABLED)
        context.addIssue({
          code: "custom",
          path: ["META_WHATSAPP_ENABLED"],
          message: "External channels must be enabled before Meta WhatsApp can be enabled.",
        });
      for (const key of [
        "META_WHATSAPP_VERIFY_TOKEN",
        "META_WHATSAPP_APP_SECRET",
        "META_WHATSAPP_PHONE_NUMBER_ID",
        "META_WHATSAPP_BUSINESS_ACCOUNT_ID",
      ] as const)
        if (!value[key])
          context.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when Meta WhatsApp is enabled.`,
          });
    }
    if (value.META_LEAD_ADS_ENABLED) {
      if (!value.EXTERNAL_CHANNELS_ENABLED)
        context.addIssue({ code: "custom", path: ["META_LEAD_ADS_ENABLED"], message: "External channels must be enabled before Meta Lead Ads can be enabled." });
      for (const key of ["META_LEAD_VERIFY_TOKEN", "META_LEAD_APP_SECRET"] as const)
        if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} is required when Meta Lead Ads is enabled.` });
    }
    if (value.META_INSTAGRAM_DM_ENABLED) {
      if (!value.EXTERNAL_CHANNELS_ENABLED)
        context.addIssue({ code: "custom", path: ["META_INSTAGRAM_DM_ENABLED"], message: "External channels must be enabled before Instagram DMs can be enabled." });
      for (const key of ["META_INSTAGRAM_VERIFY_TOKEN", "META_INSTAGRAM_APP_SECRET"] as const)
        if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} is required when Instagram DMs are enabled.` });
    }
    if (value.META_INSTAGRAM_CONNECT_ENABLED) {
      if (!value.META_INSTAGRAM_DM_ENABLED || !value.EXTERNAL_CHANNELS_ENABLED)
        context.addIssue({ code: "custom", path: ["META_INSTAGRAM_CONNECT_ENABLED"], message: "Instagram webhook configuration is required for private connection." });
      for (const key of ["META_INSTAGRAM_PRIVATE_ORGANIZATION_ID", "META_INSTAGRAM_APP_ID", "META_INSTAGRAM_APP_SECRET", "META_INSTAGRAM_REDIRECT_URI", "BRIDGE_ENCRYPTION_KEY_V2"] as const)
        if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} is required for private Instagram connection.` });
    }
    if (value.META_WHATSAPP_OUTBOUND_ENABLED) {
      if (!value.META_WHATSAPP_ENABLED)
        context.addIssue({
          code: "custom",
          path: ["META_WHATSAPP_OUTBOUND_ENABLED"],
          message:
            "Inbound Meta WhatsApp must be enabled before outbound delivery.",
        });
      if (!value.META_WHATSAPP_ACCESS_TOKEN)
        context.addIssue({
          code: "custom",
          path: ["META_WHATSAPP_ACCESS_TOKEN"],
          message: "Outbound Meta WhatsApp requires an access token.",
        });
      if (value.META_WHATSAPP_ALLOWED_TEST_RECIPIENTS.length === 0)
        context.addIssue({
          code: "custom",
          path: ["META_WHATSAPP_ALLOWED_TEST_RECIPIENTS"],
          message:
            "At least one explicit test recipient is required for outbound delivery.",
        });
    }
    if (value.ENQUIRY_AI_MODE === "hosted" && !value.ENQUIRY_AI_KILL_SWITCH) {
      if (!value.OPENAI_API_KEY)
        context.addIssue({
          code: "custom",
          path: ["OPENAI_API_KEY"],
          message: "Hosted enquiry AI requires an API key.",
        });
      if (!value.ENQUIRY_AI_MODEL)
        context.addIssue({
          code: "custom",
          path: ["ENQUIRY_AI_MODEL"],
          message: "Hosted enquiry AI requires a model.",
        });
    }
    if (value.WORKSPACE_AI_PROVIDER === "openai" && !value.WORKSPACE_AI_KILL_SWITCH && !value.WORKSPACE_AI_DETERMINISTIC_ONLY) {
      if (!value.OPENAI_API_KEY) context.addIssue({ code: "custom", path: ["OPENAI_API_KEY"], message: "Hosted workspace AI requires an API key." });
      if (!value.WORKSPACE_AI_MODEL) context.addIssue({ code: "custom", path: ["WORKSPACE_AI_MODEL"], message: "Hosted workspace AI requires a model." });
    }
    if (value.NODE_ENV !== "production") return;
    if (!value.DIRECT_URL)
      context.addIssue({
        code: "custom",
        path: ["DIRECT_URL"],
        message: "A direct PostgreSQL URL is required for production migrations.",
      });
    if (!value.FRONTEND_URL.startsWith("https://"))
      context.addIssue({
        code: "custom",
        path: ["FRONTEND_URL"],
        message: "Production frontend URL must use HTTPS.",
      });
    if (value.ADDITIONAL_FRONTEND_ORIGIN && !value.ADDITIONAL_FRONTEND_ORIGIN.startsWith("https://"))
      context.addIssue({
        code: "custom",
        path: ["ADDITIONAL_FRONTEND_ORIGIN"],
        message: "Production additional frontend origin must use HTTPS.",
      });
    if (!value.COOKIE_SECURE)
      context.addIssue({
        code: "custom",
        path: ["COOKIE_SECURE"],
        message: "Production cookies must be secure.",
      });
    if (value.COOKIE_SAME_SITE !== "none")
      context.addIssue({
        code: "custom",
        path: ["COOKIE_SAME_SITE"],
        message: "Cross-origin staging requires SameSite=none.",
      });
    for (const [key, url] of [
      ["DATABASE_URL", value.DATABASE_URL],
      ["DIRECT_URL", value.DIRECT_URL],
    ] as const) {
      if (url && new URL(url).searchParams.get("sslmode") !== "require")
        context.addIssue({
          code: "custom",
          path: [key],
          message: "Production database connections must require SSL.",
        });
    }
  });

const result = envSchema.safeParse(process.env);
if (!result.success) {
  const fields = Object.keys(result.error.flatten().fieldErrors).join(", ");
  throw new Error(`Invalid environment configuration. Check: ${fields}`);
}

export const env = result.data;

export function safeDatabaseIdentity() {
  const url = new URL(env.DATABASE_URL);
  return {
    host: url.hostname,
    database: url.pathname.replace(/^\//, ""),
    environment: env.NODE_ENV,
  };
}

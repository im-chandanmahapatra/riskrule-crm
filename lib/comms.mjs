import { sendSmtpMail } from "./smtp.mjs";

/* Outbound customer communication dispatch adapter (Email via Resend, direct SMTP, or webhook,
   WhatsApp via Meta Cloud API). Never fakes live transmission: when provider credentials
   are absent, returns deliveryStatus='logged_local' with an honest explanation. */

function smtpSettings(env = process.env) {
  const user = String(env.SMTP_USER || env.GMAIL_USER || "").trim();
  const pass = String(env.SMTP_PASS || env.GMAIL_APP_PASSWORD || "").trim();
  const host = String(env.SMTP_HOST || (user.endsWith("@gmail.com") ? "smtp.gmail.com" : "")).trim();
  if (!host || !user || !pass) return null;
  const port = Number(env.SMTP_PORT || 587);
  const secure = env.SMTP_SECURE === "true" || port === 465;
  const fromEmail = String(env.SMTP_FROM_EMAIL || user).trim();
  const fromName = String(env.EMAIL_FROM_NAME || "RiskRule Support").trim();
  const from = env.CRM_EMAIL_FROM || `${fromName} <${fromEmail}>`;
  return { host, port, secure, user, pass, from };
}

export function commsCapabilities(env = process.env) {
  return {
    emailConfigured: Boolean(env.RESEND_API_KEY || env.SMTP_WEBHOOK_URL || smtpSettings(env)),
    whatsappConfigured: Boolean(
      env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    geminiConfigured: Boolean(env.GEMINI_API_KEY),
    groqConfigured: Boolean(env.GROQ_API_KEY && env.OREO_AI_ENABLED !== "0"),
    oreoEnabled: env.OREO_ENABLED !== "0",
    webhookConfigured: Boolean(env.RISKRULE_WEBHOOK_SECRET),
    supabaseStorageConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY),
    companyBridgeConfigured: Boolean(
      env.RISKRULE_API_URL &&
        ((env.RISKRULE_ADMIN_EMAIL && env.RISKRULE_ADMIN_PASSWORD) ||
          env.RISKRULE_ADMIN_TOKEN),
    ),
    companyCoreDbConfigured: Boolean(env.RISKRULE_CORE_DATABASE_URL),
  };
}

/**
 * Sends a plain-text transactional email via the first configured provider
 * (Resend, direct SMTP, or SMTP webhook) without throwing on provider outage.
 */
export async function sendEmail(
  { to, subject, text, metadata = {} },
  env = process.env,
  fetchImpl = fetch,
) {
  if (env.NODE_ENV === "test" && !env.CRM_TEST_DISPATCH) {
    return { deliveryStatus: "logged_local", deliveryRef: "" };
  }
  if (!to) {
    return { deliveryStatus: "logged_local", deliveryRef: "no-recipient-email" };
  }
  if (env.RESEND_API_KEY) {
    try {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + env.RESEND_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.CRM_EMAIL_FROM || "support@riskrule.in",
          to: [to],
          subject,
          text,
        }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        return { deliveryStatus: "sent", deliveryRef: String(json.id || "resend-ok") };
      }
      return { deliveryStatus: "failed", deliveryRef: "http-" + res.status };
    } catch {
      return { deliveryStatus: "failed", deliveryRef: "network-error" };
    }
  }
  const smtp = smtpSettings(env);
  if (smtp) {
    try {
      await sendSmtpMail({ ...smtp, to, subject, text });
      return { deliveryStatus: "sent", deliveryRef: "smtp-ok" };
    } catch {
      return { deliveryStatus: "failed", deliveryRef: "smtp-error" };
    }
  }
  if (env.SMTP_WEBHOOK_URL) {
    try {
      const res = await fetchImpl(env.SMTP_WEBHOOK_URL, {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env.CRM_EMAIL_FROM || "support@riskrule.in",
          to,
          subject,
          text,
          ...metadata,
        }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        return { deliveryStatus: "sent", deliveryRef: String(json.id || "smtp-webhook-ok") };
      }
      return { deliveryStatus: "failed", deliveryRef: "http-" + res.status };
    } catch {
      return { deliveryStatus: "failed", deliveryRef: "network-error" };
    }
  }
  return { deliveryStatus: "logged_local", deliveryRef: "email-unconfigured" };
}

export async function dispatchCustomerReply(
  { channel, toEmail, toPhone, subject, body, ticketCode },
  env = process.env,
  fetchImpl = fetch,
) {
  if (env.NODE_ENV === "test" && !env.CRM_TEST_DISPATCH) {
    return { deliveryStatus: "logged_local", deliveryRef: "" };
  }
  if (channel === "Email" || (channel === "In-App Support" && toEmail)) {
    if (!toEmail) {
      return { deliveryStatus: "logged_local", deliveryRef: "no-customer-email" };
    }
    return sendEmail(
      {
        to: toEmail,
        subject: `[RiskRule ${ticketCode}] ${subject}`,
        text: body,
        metadata: { ticketCode },
      },
      env,
      fetchImpl,
    );
  }

  if (channel === "WhatsApp") {
    const digits = String(toPhone || "").replace(/\D/g, "");
    if (!digits) {
      return { deliveryStatus: "logged_local", deliveryRef: "no-customer-phone" };
    }
    if (env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) {
      try {
        const res = await fetchImpl(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`,
          {
            method: "POST",
            signal: AbortSignal.timeout(10000),
            headers: {
              Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: digits,
              type: "text",
              text: { body: `[RiskRule ${ticketCode}] ${body}` },
            }),
          },
        );
        if (res.ok) {
          const json = await res.json().catch(() => ({}));
          return {
            deliveryStatus: "sent",
            deliveryRef: String(json?.messages?.[0]?.id || "wa-ok"),
          };
        }
        return { deliveryStatus: "failed", deliveryRef: "http-" + res.status };
      } catch {
        return { deliveryStatus: "failed", deliveryRef: "network-error" };
      }
    }
    return { deliveryStatus: "logged_local", deliveryRef: "whatsapp-unconfigured" };
  }

  return { deliveryStatus: "logged_local", deliveryRef: "" };
}

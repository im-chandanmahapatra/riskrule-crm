/* Outbound customer communication dispatch adapter (Email via Resend/SMTP webhook,
   WhatsApp via Meta Cloud API). Never fakes live transmission: when provider credentials
   are absent, returns deliveryStatus='logged_local' with an honest explanation. */

export function commsCapabilities(env = process.env) {
  return {
    emailConfigured: Boolean(env.RESEND_API_KEY || env.SMTP_WEBHOOK_URL),
    whatsappConfigured: Boolean(
      env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    geminiConfigured: Boolean(env.GEMINI_API_KEY),
    webhookConfigured: Boolean(env.RISKRULE_WEBHOOK_SECRET),
  };
}

export async function dispatchCustomerReply(
  { channel, toEmail, toPhone, subject, body, ticketCode },
  env = process.env,
  fetchImpl = fetch,
) {
  if (env.NODE_ENV === "test" && !env.CRM_TEST_DISPATCH) {
    return { deliveryStatus: "logged_local", deliveryRef: "" };
  }
  if (channel === "Email") {
    if (!toEmail) {
      return { deliveryStatus: "logged_local", deliveryRef: "no-customer-email" };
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
            to: [toEmail],
            subject: `[RiskRule ${ticketCode}] ${subject}`,
            text: body,
          }),
        });
        if (res.ok) {
          const json = await res.json().catch(() => ({}));
          return {
            deliveryStatus: "sent",
            deliveryRef: String(json.id || "resend-ok"),
          };
        }
        return {
          deliveryStatus: "failed",
          deliveryRef: "http-" + res.status,
        };
      } catch {
        return { deliveryStatus: "failed", deliveryRef: "network-error" };
      }
    }
    return { deliveryStatus: "logged_local", deliveryRef: "email-unconfigured" };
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

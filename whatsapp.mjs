import {
  createHash,
  createHmac,
  timingSafeEqual,
  randomUUID,
} from "node:crypto";
import { insertLead } from "./crm.mjs";
import { fail, now, phoneKey } from "./validation.mjs";

/* The newest open lead whose phone number matches the WhatsApp sender, e.g. a website
   enquiry or walk-in who now writes on WhatsApp. Their message joins that record. */
async function openLeadForPhone(q, sender) {
  const key = phoneKey(sender);
  if (!key) return null;
  const rows = await q(
    "SELECT id,phone FROM leads WHERE stage NOT IN ('Won','Lost') ORDER BY created_at DESC",
  );
  return rows.find((l) => phoneKey(l.phone) === key) || null;
}

export function whatsAppSettings(env) {
  const values = [
    env.WHATSAPP_VERIFY_TOKEN,
    env.WHATSAPP_APP_SECRET,
    env.WHATSAPP_PHONE_NUMBER_ID,
  ];
  if (values.every((v) => !v)) return null;
  if (values.some((v) => !v))
    throw new Error(
      "Configure the WhatsApp verification token, app secret and phone number ID together.",
    );
  return { token: values[0], secret: values[1], phoneId: values[2] };
}
export function verifySubscription(url, settings) {
  const match = (value) => createHash("sha256").update(value).digest();
  if (
    url.searchParams.get("hub.mode") !== "subscribe" ||
    !timingSafeEqual(
      match(url.searchParams.get("hub.verify_token") || ""),
      match(settings.token),
    )
  )
    fail("Verification denied.", 403);
  return url.searchParams.get("hub.challenge") || "";
}
export function verifyDelivery(bytes, signature, settings) {
  const expected = createHmac("sha256", settings.secret).update(bytes).digest();
  if (
    !/^sha256=[0-9a-f]{64}$/.test(signature || "") ||
    !timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"))
  )
    fail("Invalid delivery signature.", 403);
}
export async function receiveMessages(q, payload, settings) {
  if (payload.object !== "whatsapp_business_account") return;
  for (const entry of payload.entry || [])
    for (const change of entry.changes || []) {
      const value = change.value;
      if (
        change.field !== "messages" ||
        value?.metadata?.phone_number_id !== settings.phoneId
      )
        continue;
      for (const message of value.messages || []) {
        const sender = message.from,
          id = message.id;
        if (
          typeof id !== "string" ||
          id.length > 250 ||
          !id ||
          !/^\d{6,16}$/.test(sender || "")
        )
          continue;
        if ((await q("SELECT id FROM whatsapp_messages WHERE id=?", id)).length)
          continue;
        const contact = value.contacts?.find((c) => c.wa_id === sender);
        const name =
          String(contact?.profile?.name || sender)
            .trim()
            .slice(0, 250) || sender;
        const content = String(
          message.text?.body ||
            message.button?.text ||
            message.interactive?.button_reply?.title ||
            message.interactive?.list_reply?.title ||
            message[message.type]?.caption ||
            "Received " + (message.type || "WhatsApp") + " message",
        ).slice(0, 4000);
        const [open] = await q(
          "SELECT l.id FROM whatsapp_messages w JOIN leads l ON l.id=w.lead_id WHERE w.sender=? AND l.stage NOT IN ('Won','Lost') ORDER BY w.received_at DESC LIMIT 1",
          sender,
        );
        const known = open || (await openLeadForPhone(q, sender));
        const leadId =
          known?.id ||
          (await insertLead(q, {
            name,
            phone: "+" + sender,
            source: "WhatsApp",
            sourceId: "whatsapp:" + id,
            nextAction: "Reply to WhatsApp enquiry",
          }));
        const received = now();
        await q(
          "INSERT INTO whatsapp_messages VALUES(?,?,?,?)",
          id,
          sender,
          leadId,
          received,
        );
        const time = new Date(Number(message.timestamp) * 1000);
        await q(
          "INSERT INTO activities VALUES(?,?,?,?,?,?)",
          randomUUID(),
          leadId,
          null,
          "WhatsApp received",
          content,
          message.timestamp && Number.isFinite(time.getTime())
            ? time.toISOString()
            : received,
        );
      }
    }
}

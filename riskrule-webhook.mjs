import { randomUUID } from "node:crypto";
import { now, today, fail, str, required, email } from "./validation.mjs";
import { createSupportTicketRecord, nextCustomerCode } from "./tickets.mjs";

export async function processRiskRuleEvent(q, payload) {
  const event = required(payload.event, "Event type");
  const ts = now();

  const findTrader = async (userId, mail, phone) => {
    if (userId) {
      const [byUid] = await q(
        "SELECT * FROM leads WHERE riskrule_user_id=?",
        String(userId),
      );
      if (byUid) return byUid;
    }
    if (mail) {
      const [byMail] = await q(
        "SELECT * FROM leads WHERE LOWER(email)=LOWER(?) LIMIT 1",
        mail,
      );
      if (byMail) return byMail;
    }
    if (phone) {
      const [byPhone] = await q(
        "SELECT * FROM leads WHERE phone=? LIMIT 1",
        phone,
      );
      if (byPhone) return byPhone;
    }
    return null;
  };

  switch (event) {
    case "user.signed_up": {
      const name = required(payload.name, "Trader name");
      const mail = email(payload.email || "");
      const phone = str(payload.phone, 60);
      const userId = str(payload.userId, 120) || null;
      const referralCode = str(payload.referralCode, 60).toUpperCase();
      const segment = str(payload.segment, 80);
      const existing = await findTrader(userId, mail, phone);
      if (existing) {
        await q(
          "UPDATE leads SET riskrule_user_id=COALESCE(riskrule_user_id,?),referral_code=CASE WHEN referral_code='' THEN ? ELSE referral_code END,trader_segment=CASE WHEN trader_segment='' THEN ? ELSE trader_segment END,version=version+1 WHERE id=?",
          userId,
          referralCode,
          segment,
          existing.id,
        );
        return { leadId: existing.id, upserted: "updated" };
      }
      const id = randomUUID();
      const code = await nextCustomerCode(q);
      await q(
        "INSERT INTO leads(id,name,email,phone,source,source_id,private,assignee_id,plot_id,stage,next_action,due,interest,message,created_at,customer_code,trader_segment,referral_code,riskrule_user_id,plan_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id,
        name,
        mail,
        phone,
        referralCode ? "Referral (/r/)" : "riskrule.in",
        userId ? "riskrule:" + userId : null,
        0,
        null,
        null,
        "New enquiry",
        "Welcome & broker setup",
        today(),
        segment,
        "",
        ts,
        code,
        segment,
        referralCode,
        userId,
        "Free",
      );
      return { leadId: id, upserted: "created" };
    }

    case "broker.connected": {
      const trader = await findTrader(
        str(payload.userId, 120),
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      if (!trader) fail("Trader not found for broker.connected.", 404);
      const broker = required(payload.broker, "Broker");
      await q(
        "UPDATE leads SET primary_broker=?,broker_connected=1,last_sync_at=?,version=version+1 WHERE id=?",
        broker,
        payload.connectedAt || ts,
        trader.id,
      );
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        trader.id,
        null,
        "Onboarding",
        `Connected broker: ${broker}`,
        ts,
      );
      return { leadId: trader.id, broker };
    }

    case "broker.sync_failed": {
      const trader = await findTrader(
        str(payload.userId, 120),
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      const broker = str(payload.broker, 80) || "Broker";
      const reason = str(payload.reason, 1000) || "Broker synchronization failed.";
      const ticket = await createSupportTicketRecord(
        q,
        {
          leadId: trader?.id || null,
          customerName: trader?.name || str(payload.name, 120) || "RiskRule Trader",
          customerEmail: trader?.email || email(payload.email || ""),
          customerPhone: trader?.phone || str(payload.phone, 60),
          subject: `${broker} broker synchronization failure`,
          category: "Broker Synchronization",
          priority: "High",
          channel: "In-App Support",
          broker,
          assigneeId: trader?.assigneeId || null,
          description: reason,
        },
        null,
      );
      return { ticketId: ticket.id, code: ticket.code };
    }

    case "payment.captured": {
      const trader = await findTrader(
        str(payload.userId, 120),
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      if (!trader) fail("Trader not found for payment.captured.", 404);
      const paymentId = required(payload.razorpayPaymentId, "Razorpay payment ID");
      const orderId = str(payload.razorpayOrderId, 120);
      const planCode = str(payload.planCode, 80);
      const amount = Number(payload.amountInr || 0);
      const expiresAt = str(payload.expiresAt, 20);
      const [plot] = planCode
        ? await q("SELECT * FROM plots WHERE code=?", planCode)
        : [];
      await q(
        "UPDATE leads SET stage='Won',plan_status='Active',plan_expires_at=?,plot_id=COALESCE(?,plot_id),next_action='',due='',version=version+1 WHERE id=?",
        expiresAt,
        plot?.id || null,
        trader.id,
      );
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        trader.id,
        null,
        "Note",
        `Payment captured (${paymentId}${orderId ? " · " + orderId : ""}) · ₹${amount} · ${planCode || "Plan"}`,
        ts,
      );
      return { leadId: trader.id, paymentId };
    }

    default:
      fail("Unsupported RiskRule webhook event: " + event);
  }
}

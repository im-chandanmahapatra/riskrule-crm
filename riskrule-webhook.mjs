import { randomUUID } from "node:crypto";
import { now, today, fail, str, required, email } from "./validation.mjs";
import { createSupportTicketRecord, nextCustomerCode } from "./tickets.mjs";
import { ensureCustomer } from "./customers.mjs";
import { recordCompanyTransaction } from "./company-sync.mjs";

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
    case "user.signed_up":
    case "user.registered": {
      const platformRole = String(payload.role || "USER").trim().toUpperCase();
      if (platformRole !== "USER") {
        return { skipped: true, reason: "non_customer_role", role: platformRole };
      }
      const name = required(payload.name, "Trader name");
      const mail = email(payload.email || "");
      const phone = str(payload.phone, 60);
      const userId = str(payload.userId, 120) || null;
      const referralCode = str(payload.referralCode, 60).toUpperCase();
      const segment = str(payload.segment, 80);

      const customer = await ensureCustomer(q, {
        riskruleUserId: userId || "",
        name,
        email: mail,
        phone,
      });

      const existing = await findTrader(userId, mail, phone);
      if (existing) {
        await q(
          "UPDATE leads SET riskrule_user_id=COALESCE(riskrule_user_id,?),customer_id=COALESCE(customer_id,?),customer_code=COALESCE(customer_code,?),referral_code=CASE WHEN referral_code='' THEN ? ELSE referral_code END,trader_segment=CASE WHEN trader_segment='' THEN ? ELSE trader_segment END,version=version+1 WHERE id=?",
          userId,
          customer.id,
          customer.customerCode,
          referralCode,
          segment,
          existing.id,
        );
        return { leadId: existing.id, customerId: customer.id, upserted: "updated" };
      }
      const id = randomUUID();
      const code = customer.customerCode || (await nextCustomerCode(q));
      await q(
        "INSERT INTO leads(id,name,email,phone,source,source_id,private,assignee_id,plot_id,stage,next_action,due,interest,message,created_at,customer_code,customer_id,trader_segment,referral_code,riskrule_user_id,plan_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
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
        customer.id,
        segment,
        referralCode,
        userId,
        "Free",
      );
      return { leadId: id, customerId: customer.id, upserted: "created" };
    }

    case "broker.connected": {
      const userId = str(payload.userId, 120);
      const mail = email(payload.email || "");
      const phone = str(payload.phone, 60);
      const trader = await findTrader(userId, mail, phone);
      if (!trader) fail("Trader not found for broker.connected.", 404);
      const broker = required(payload.broker, "Broker");
      const customer = await ensureCustomer(q, {
        riskruleUserId: userId || trader.riskruleUserId || "",
        customerCode: trader.customerCode || "",
        name: trader.name,
        email: mail || trader.email,
        phone: phone || trader.phone,
        broker,
      });
      await q(
        "UPDATE leads SET customer_id=COALESCE(customer_id,?),primary_broker=?,broker_connected=1,last_sync_at=?,version=version+1 WHERE id=?",
        customer.id,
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
      return { leadId: trader.id, customerId: customer.id, broker };
    }

    case "broker.disconnected": {
      const trader = await findTrader(
        str(payload.userId, 120),
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      if (!trader) fail("Trader not found for broker.disconnected.", 404);
      const broker = str(payload.broker, 80) || trader.primaryBroker || "Broker";
      await q(
        "UPDATE leads SET broker_connected=0,version=version+1 WHERE id=?",
        trader.id,
      );
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        trader.id,
        null,
        "Note",
        `Disconnected broker: ${broker}`,
        ts,
      );
      return { leadId: trader.id, broker };
    }

    case "broker.sync_failed": {
      const userId = str(payload.userId, 120);
      const trader = await findTrader(
        userId,
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      const broker = str(payload.broker, 80) || "Broker";
      const reason = str(payload.reason, 1000) || "Broker synchronization failed.";
      const ticket = await createSupportTicketRecord(
        q,
        {
          leadId: trader?.id || null,
          riskruleUserId: userId || trader?.riskruleUserId || "",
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

    case "payment.captured":
    case "subscription.activated": {
      const userId = str(payload.userId, 120);
      const mail = email(payload.email || "");
      const phone = str(payload.phone, 60);
      const trader = await findTrader(userId, mail, phone);
      if (!trader) fail(`Trader not found for ${event}.`, 404);
      const paymentId = str(payload.razorpayPaymentId || payload.subscriptionId || "", 120) ||
        `sub_${trader.id}_${today()}`;
      const orderId = str(payload.razorpayOrderId, 120);
      const planCode = str(payload.planCode || payload.planType, 80);
      const billingCycle = str(payload.billingCycle, 40);
      const amount = Math.max(0, Number(payload.amountInr || 0));
      const expiresAt = str(payload.expiresAt, 40);
      const customer = await ensureCustomer(q, {
        riskruleUserId: userId || trader.riskruleUserId || "",
        customerCode: trader.customerCode || "",
        name: trader.name,
        email: mail || trader.email,
        phone: phone || trader.phone,
      });
      const [plot] = planCode
        ? await q("SELECT * FROM plots WHERE code=?", planCode)
        : [];
      await q(
        "UPDATE leads SET customer_id=COALESCE(customer_id,?),stage='Won',plan_status='Active',plan_expires_at=?,plot_id=COALESCE(?,plot_id),next_action='',due='',version=version+1 WHERE id=?",
        customer.id,
        expiresAt,
        plot?.id || null,
        trader.id,
      );
      await recordCompanyTransaction(q, {
        externalRef: paymentId,
        source: "webhook",
        kind: "b2c_payment",
        customerId: customer.id,
        leadId: trader.id,
        riskruleUserId: userId || trader.riskruleUserId || "",
        planCode,
        billingCycle,
        amountInr: amount,
        referralCode: trader.referralCode || str(payload.referralCode, 60),
        status: "captured",
        paidOn: today(),
      });
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        trader.id,
        null,
        "Note",
        `${event === "subscription.activated" ? "Subscription activated" : "Payment captured"} (${paymentId}${orderId ? " · " + orderId : ""}) · ₹${amount} · ${planCode || "Plan"}`,
        ts,
      );
      return { leadId: trader.id, customerId: customer.id, paymentId };
    }

    case "subscription.cancelled":
    case "subscription.expired": {
      const trader = await findTrader(
        str(payload.userId, 120),
        email(payload.email || ""),
        str(payload.phone, 60),
      );
      if (!trader) fail(`Trader not found for ${event}.`, 404);
      const nextStatus = event === "subscription.expired" ? "Expired" : "Cancelled";
      const reason = str(payload.reason, 400);
      await q(
        "UPDATE leads SET plan_status=?,version=version+1 WHERE id=?",
        nextStatus,
        trader.id,
      );
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        trader.id,
        null,
        "Note",
        `Subscription ${nextStatus.toLowerCase()}${reason ? ": " + reason : ""}`,
        ts,
      );
      return { leadId: trader.id, planStatus: nextStatus };
    }

    case "org.created":
    case "org.payment_captured": {
      const orgId = required(payload.organizationId, "Organization ID");
      const orgName = str(payload.organizationName || "Organization", 160);
      const orgCode = str(payload.orgCode || "", 40);
      const amount = Math.max(0, Number(payload.amountInr || 0));
      const paymentId = str(payload.razorpayPaymentId || "", 120);
      if (event === "org.payment_captured" && paymentId) {
        await recordCompanyTransaction(q, {
          externalRef: paymentId,
          source: "webhook",
          kind: "b2b_org_payment",
          organizationId: orgId,
          planCode: str(payload.planType, 80),
          billingCycle: str(payload.billingCycle, 40),
          amountInr: amount,
          status: "captured",
          paidOn: today(),
        });
      }
      return { organizationId: orgId, orgCode, orgName, recorded: true };
    }

    default:
      fail("Unsupported RiskRule webhook event: " + event);
  }
}

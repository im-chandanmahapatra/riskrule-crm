import { randomUUID } from "node:crypto";
import { act, bootstrap } from "../../crm.mjs";

export const TEST_PASSWORD = "Fixture-Strong-Password-2026!";

export const TEST_ACCOUNTS = {
  owner: "owner@riskrule.test",
  employee: "priya@riskrule.test",
  hr: "neha.hr@riskrule.test",
  manager: "vikram.mgr@riskrule.test",
};

export async function loginAsRole(baseUrl, role = "owner") {
  const key = role && TEST_ACCOUNTS[role] ? role : "owner";
  const res = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email: TEST_ACCOUNTS[key], password: TEST_PASSWORD }),
    redirect: "manual",
  });
  if (!res.ok) {
    throw new Error(`Test login failed for ${key}: ${res.status} ${await res.text()}`);
  }
  const setCookie = res.headers.get("set-cookie") || "";
  return setCookie.split(";")[0];
}

/* Seeds an isolated in-memory test workspace for automated tests and E2E only. */
export async function seedTestWorkspace(db) {
  const ownerId = await db.tx((q) =>
    bootstrap(q, {
      name: "Workspace Owner",
      email: TEST_ACCOUNTS.owner,
      password: TEST_PASSWORD,
    }),
  );
  await db.tx(async (q) => {
    const plans = [
      ["RR-PRO-M", "RiskRule Pro Monthly", 999, "unlimited", null],
      ["RR-PRO-Y", "RiskRule Pro Annual", 8999, "unlimited", null],
      ["RR-FLOW-Y", "Flow Intelligence + Lunar AI Annual", 14999, "unlimited", null],
      ["RR-PROP-10", "Prop Firm Desk · 10 Seats", 49999, "limited", 10],
    ];
    const sampleTraders = [
      ["Aarav Mehta", "aarav.mehta@example.test", "riskrule.in", "Intraday NIFTY & BANKNIFTY options · Dhan", false],
      ["Naina Rao", "naina.rao@example.test", "Referral (/r/)", "Swing & positional equities · Angel One", false],
      ["Kabir Das", "kabir.das@example.test", "WhatsApp", "Funded prop desk evaluation · Delta Exchange & Dhan", false],
      ["Mira Kapoor", "mira.kapoor@example.test", "Direct", "High-volume options desk · Lunar AI & Flow Intelligence", true],
    ];
    for (const [i, [code, name, amount, planType, seatLimit]] of plans.entries()) {
      const plotId = randomUUID();
      await q(
        "INSERT INTO plots(id,code,name,price,plan_type,seat_limit) VALUES(?,?,?,?,?,?)",
        plotId, code, name, amount, planType, seatLimit,
      );
      const [traderName, traderEmail, source, interest, isPrivate] = sampleTraders[i];
      await act(q, ownerId, {
        action: "createLead",
        name: traderName,
        email: traderEmail,
        plotId,
        source,
        interest,
        private: isPrivate,
      });
    }

    const [a, b, cEmp, hrUser, mgrUser] = await Promise.all([
      act(q, ownerId, {
        action: "staff",
        name: "Priya Shah",
        email: TEST_ACCOUNTS.employee,
        role: "Employee",
        team: "Sales",
        password: TEST_PASSWORD,
      }),
      act(q, ownerId, {
        action: "staff",
        name: "Rahul Sen",
        email: "rahul@riskrule.test",
        role: "Employee",
        team: "Sales",
        password: TEST_PASSWORD,
      }),
      act(q, ownerId, {
        action: "staff",
        name: "Tarun Nair",
        email: "tarun@riskrule.test",
        role: "Employee",
        team: "Sales",
        password: TEST_PASSWORD,
      }),
      act(q, ownerId, {
        action: "staff",
        name: "Neha Verma",
        email: TEST_ACCOUNTS.hr,
        role: "HR",
        team: "People & Ops",
        grants: ["assign", "staff"],
        password: TEST_PASSWORD,
      }),
      act(q, ownerId, {
        action: "staff",
        name: "Vikram Nair",
        email: TEST_ACCOUNTS.manager,
        role: "Manager",
        team: "Sales",
        grants: ["approve"],
        password: TEST_PASSWORD,
      }),
    ]);

    await act(q, b.id, { action: "setAvailability", availability: "In Call" });
    await act(q, cEmp.id, { action: "setAvailability", availability: "Available" });
    await act(q, hrUser.id, { action: "setAvailability", availability: "Available" });
    await act(q, mgrUser.id, { action: "setAvailability", availability: "Busy" });

    // Create customer Chandan (matches primary support ticket workflow #001)
    const chandan = await act(q, ownerId, {
      action: "createLead",
      name: "Chandan",
      email: "chandan@trader.test",
      phone: "+91 98201 44510",
      source: "riskrule.in",
      interest: "Intraday NIFTY & BANKNIFTY options · Dhan HQ API",
      nextAction: "Resolve Dhan broker sync ticket #001",
    });

    const people = await q("SELECT * FROM leads ORDER BY name");
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const month = day.slice(0, 7);
    const { id: propertyId } = await act(q, ownerId, {
      action: "property",
      name: "Alpha NIFTY Desk · 10 Seats",
      address: "Mumbai · Dhan & Angel One sync",
      team: "Sales",
    });
    await act(q, ownerId, {
      action: "lease",
      propertyId,
      tenant: "Anita Roy",
      contact: "anita@alphadesk.test",
      start: month + "-01",
      end: Number(day.slice(0, 4)) + 1 + day.slice(4),
      rent: "24999",
    });

    for (const [i, l] of people.entries()) {
      if (l.name === "Mira Kapoor") continue;
      const targetAssignee = l.id === chandan.id ? a.id : i % 2 ? a.id : b.id;
      await act(q, ownerId, {
        action: "assign",
        leadId: l.id,
        assigneeId: targetAssignee,
        version: l.version,
      });
      await act(q, ownerId, {
        action: "activity",
        leadId: l.id,
        version: l.version + 1,
        type: l.name === "Aarav Mehta" ? "Product demo" : "Call",
        note:
          l.name === "Aarav Mehta"
            ? "Walked through NIFTY Flow Intelligence and Lunar AI review"
            : l.name === "Chandan"
              ? "Verified Pro Annual account; reported Dhan OAuth sync interruption"
              : "Discussed broker auto-sync and RiskRule annual tier",
        stage: l.name === "Aarav Mehta" ? "Demo scheduled" : "Contacted",
        nextAction:
          l.name === "Aarav Mehta"
            ? "Lunar AI & Flow walkthrough today"
            : l.name === "Chandan"
              ? "Confirm Dhan OAuth re-sync on #001"
              : "Follow up on broker onboarding",
      });
      if (l.name === "Kabir Das")
        await act(q, ownerId, { action: "reserve", leadId: l.id, plotId: l.plotId });
    }

    const aarav = people.find((p) => p.name === "Aarav Mehta");
    const naina = people.find((p) => p.name === "Naina Rao");
    const kabir = people.find((p) => p.name === "Kabir Das");

    // Seed Customer Support Tickets (#001 = Chandan / Broker Synchronization)
    const t1 = await act(q, ownerId, {
      action: "createTicket",
      leadId: chandan.id,
      customerName: "Chandan",
      customerEmail: "chandan@trader.test",
      customerPhone: "+91 98201 44510",
      subject: "Broker synchronization failing for Dhan intraday fills",
      category: "Broker Synchronization",
      priority: "High",
      status: "Open",
      channel: "In-App Support",
      broker: "Dhan",
      assigneeId: a.id,
      description:
        "The customer is experiencing an issue with the broker sync functionality. Dhan OAuth token was refreshed twice this morning, yet intraday NIFTY option fills are not appearing in the Session Risk dashboard.",
    });

    const t2 = await act(q, ownerId, {
      action: "createTicket",
      leadId: aarav?.id || null,
      customerName: "Aarav Mehta",
      customerEmail: "aarav.mehta@example.test",
      subject: "Lunar AI post-market review not generating for weekly trades",
      category: "Lunar AI & Flow",
      priority: "Medium",
      status: "In Progress",
      channel: "Email",
      broker: "Dhan",
      assigneeId: a.id,
      description:
        "Synced 7 NIFTY options trades this week, but the Lunar AI digest section still shows 'Waiting for closed trades'.",
    });
    await act(q, a.id, {
      action: "ticketMessage",
      ticketId: t2.id,
      kind: "internal_note",
      body: "Checked plan entitlement (RR-FLOW-Y active). Checking whether 2 positions are still flagged open overnight.",
    });
    await act(q, a.id, {
      action: "ticketMessage",
      ticketId: t2.id,
      kind: "reply",
      channel: "Email",
      body: "Hi Aarav, I verified your Flow + Lunar AI subscription is active. Could you confirm if any of the 7 trades are still open overnight positions? Lunar AI computes expectancy on closed entry+exit pairs.",
      nextStatus: "Waiting on Customer",
    });

    const t3 = await act(q, ownerId, {
      action: "createTicket",
      leadId: kabir?.id || null,
      customerName: "Kabir Das",
      customerEmail: "kabir.das@example.test",
      subject: "Razorpay UPI debit succeeded but Prop Desk seats still pending",
      category: "Billing & Subscriptions",
      priority: "Urgent",
      status: "Open",
      channel: "WhatsApp",
      broker: "Delta Exchange",
      assigneeId: null,
      description:
        "Paid via UPI 20 minutes ago (UTR 433819204511) for Prop Firm Desk upgrade, but seat allocation still shows pending.",
    });

    const t4 = await act(q, ownerId, {
      action: "createTicket",
      leadId: naina?.id || null,
      customerName: "Naina Rao",
      customerEmail: "naina.rao@example.test",
      subject: "Angel One CSV tradebook net P&L mismatch with contract note",
      category: "Order & Trade Import",
      priority: "Medium",
      status: "Open",
      channel: "Email",
      broker: "Angel One",
      assigneeId: a.id,
      description:
        "Imported Angel One CSV tradebook and RiskRule P&L is ₹420 higher than my broker contract note.",
    });
    await act(q, a.id, {
      action: "ticketMessage",
      ticketId: t4.id,
      kind: "reply",
      channel: "Email",
      body: "Hi Naina, RiskRule shows Gross P&L by default. Enabling 'Include STT & Brokerage' in Journal Settings aligns your numbers with your broker Net Contract Note.",
    });
    await act(q, a.id, {
      action: "updateTicket",
      id: t4.id,
      version: 2,
      status: "Resolved",
      resolutionSummary:
        "Guided customer to enable 'Include STT & Brokerage' in Journal Settings; verified exact Net P&L reconciliation.",
    });

    const t5 = await act(q, ownerId, {
      action: "createTicket",
      leadId: chandan.id,
      customerName: "Chandan",
      customerEmail: "chandan@trader.test",
      customerPhone: "+91 98201 44510",
      subject: "Session Risk daily max loss alert sound not triggering on Chrome",
      category: "Risk Rules & Alerts",
      priority: "High",
      status: "Open",
      channel: "In-App Support",
      broker: "Dhan",
      assigneeId: a.id,
      description:
        "Daily drawdown alert banner showed up, but browser push notification was blocked.",
    });
    await act(q, a.id, {
      action: "updateTicket",
      id: t5.id,
      version: 1,
      status: "Closed",
      resolutionSummary:
        "Walked customer through enabling Chrome site notifications for www.riskrule.in and verified live alert test.",
    });
    await act(q, a.id, {
      action: "recordCsat",
      ticketId: t5.id,
      score: 5,
      comment: "Fast resolution before market open!",
    });

    // Seed Chandan's historical onboarding ticket (#006) so Customer 360 displays multiple resolved + active issues
    const t6 = await act(q, ownerId, {
      action: "createTicket",
      leadId: chandan.id,
      customerName: "Chandan",
      customerEmail: "chandan@trader.test",
      customerPhone: "+91 98201 44510",
      subject: "How do I use RiskRule journal and connect historical trades?",
      category: "Product Onboarding",
      priority: "Medium",
      status: "Open",
      channel: "In-App Support",
      broker: "Dhan",
      assigneeId: a.id,
      description:
        "New Pro Annual subscriber asking how to enable automatic daily broker sync and import past 90-day NIFTY trade history.",
    });
    await act(q, a.id, {
      action: "updateTicket",
      id: t6.id,
      version: 1,
      status: "Resolved",
      resolutionSummary:
        "Shared onboarding walkthrough for Dhan OAuth sync and CSV historical import; verified first 30 trades loaded cleanly.",
    });

    // Seed 14 additional unassigned incoming leads (+ Mira Kapoor = 15 unassigned leads for HR 4/5/6 Bulk Allocation)
    const incomingEnquiries = [
      ["Rohan Deshmukh", "rohan.d@trader.test", "+91 98111 20001", "riskrule.in", "NIFTY options · Zerodha Kite"],
      ["Sneha Kulkarni", "sneha.k@trader.test", "+91 98111 20002", "Website Chatbot", "BANKNIFTY scalping · Dhan"],
      ["Vikash Tiwari", "vikash.t@trader.test", "+91 98111 20003", "Affiliate /r/TRADERPRO", "Swing equities · Angel One"],
      ["Pooja Nair", "pooja.n@trader.test", "+91 98111 20004", "WhatsApp", "Futures intraday · Fyers"],
      ["Arjun Malhotra", "arjun.m@trader.test", "+91 98111 20005", "riskrule.in", "Prop desk team inquiry · 10 seats"],
      ["Divya Menon", "divya.m@trader.test", "+91 98111 20006", "Pricing Page", "Flow Intelligence + Lunar AI"],
      ["Siddharth Joshi", "siddharth.j@trader.test", "+91 98111 20007", "WhatsApp", "Crypto derivatives · Delta Exchange"],
      ["Kavita Bansal", "kavita.b@trader.test", "+91 98111 20008", "riskrule.in", "FINNIFTY expiry options · Dhan"],
      ["Manish Chauhan", "manish.c@trader.test", "+91 98111 20009", "Affiliate /r/TRADERPRO", "Positional F&O · Upstox"],
      ["Ritu Agarwal", "ritu.a@trader.test", "+91 98111 20010", "Website Chatbot", "Risk rule lockout setup · Zerodha"],
      ["Gaurav Verma", "gaurav.v@trader.test", "+91 98111 20011", "riskrule.in", "Intraday commodities · Angel One"],
      ["Nidhi Sharma", "nidhi.s@trader.test", "+91 98111 20012", "WhatsApp", "Multi-account broker sync"],
      ["Harsh Vardhan", "harsh.v@trader.test", "+91 98111 20013", "Pricing Page", "Pro Annual plan trial inquiry"],
      ["Tanya Chatterjee", "tanya.c@trader.test", "+91 98111 20014", "riskrule.in", "Lunar AI behavioral coaching demo"],
      ["Devika Joshi", "devika.j@trader.test", "+91 98111 20015", "riskrule.in", "NIFTY weekly options · Dhan"],
    ];
    for (const [name, email, phone, source, interest] of incomingEnquiries) {
      await act(q, ownerId, {
        action: "createLead",
        name,
        email,
        phone,
        source,
        interest,
        nextAction: "Initial qualification call",
      });
    }

    // Seed Employee Requests & legitimate Attendance Logs (backdated shifts so recorded working hours are meaningful)
    const fiveHoursAgo = new Date(Date.now() - 5 * 3600000).toISOString();
    const sixHoursAgo = new Date(Date.now() - 6 * 3600000).toISOString();
    const yDayDate = new Date(Date.now() - 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const yIn = new Date(Date.now() - 86400000 - 8 * 3600000).toISOString();
    const yOut = new Date(Date.now() - 86400000).toISOString();
    for (const [idx, uid, shift, cin, cout, wDate] of [
      [1, a.id, "Market Hours (09:00-17:30 IST)", fiveHoursAgo, "", day],
      [2, b.id, "Pre-Market Support (08:00-16:30 IST)", sixHoursAgo, "", day],
      [3, cEmp.id, "Extended Desk (11:00-19:30 IST)", fiveHoursAgo, "", day],
      [4, hrUser.id, "General Ops (10:00-18:30 IST)", sixHoursAgo, "", day],
      [5, a.id, "Market Hours (09:00-17:30 IST)", yIn, yOut, yDayDate],
      [6, b.id, "Pre-Market Support (08:00-16:30 IST)", yIn, yOut, yDayDate],
    ]) {
      await q(
        "INSERT INTO attendance_logs(id,user_id,work_date,shift_name,clock_in,clock_out,status,note) VALUES(?,?,?,?,?,?,?,?)",
        `att-demo-${idx}-${day}`,
        uid,
        wDate,
        shift,
        cin,
        cout,
        "Present",
        "Shift attendance log",
      );
    }
    const req1 = await act(q, a.id, {
      action: "createRequest",
      kind: "Leave",
      leaveType: "Casual Leave",
      subject: "Half-day personal appointment next week",
      details: "Requesting 1 day casual leave; Rahul confirmed coverage for Dhan queue.",
      startDate: day,
      endDate: day,
    });
    const req2 = await act(q, a.id, {
      action: "createRequest",
      kind: "IT & Access",
      subject: "Read-only Razorpay dashboard access for billing triage",
      details: "Need read-only receipt verification access to speed up UPI billing tickets.",
    });
    await act(q, hrUser.id, {
      action: "reviewRequest",
      id: req2.id,
      version: 1,
      decision: "Approved",
      reviewNote: "Approved — read-only billing viewer role provisioned.",
    });

    // Seed HR Extended Profiles, Onboarding, Documents & Recognitions
    await act(q, hrUser.id, {
      action: "updateEmployeeProfile",
      userId: a.id,
      phone: "+91 98200 11223",
      designation: "Senior Support Specialist",
      shiftName: "Market Hours (09:00-17:30 IST)",
      joinDate: "2025-03-10",
      employmentType: "Full-time",
      managerId: mgrUser.id,
      birthday: "1996-12-18",
    });
    await act(q, hrUser.id, {
      action: "updateEmployeeProfile",
      userId: b.id,
      phone: "+91 98200 44556",
      designation: "Support Executive",
      shiftName: "Pre-Market Support (08:00-16:30 IST)",
      joinDate: "2026-01-15",
      employmentType: "Full-time",
      managerId: mgrUser.id,
      birthday: "1998-06-22",
    });
    await act(q, hrUser.id, {
      action: "seedOnboardingChecklist",
      employeeId: b.id,
      flow: "Onboarding",
    });
    await act(q, hrUser.id, {
      action: "createEmployeeDocument",
      title: "RiskRule Customer Support Handbook & SLA Policy v2.4",
      category: "Policy",
      employeeId: null,
    });
    await act(q, hrUser.id, {
      action: "createEmployeeDocument",
      title: "Priya Shah — Employment & Confidentiality Agreement",
      category: "Contract",
      employeeId: a.id,
    });
    await act(q, hrUser.id, {
      action: "createRecognition",
      recipientId: a.id,
      badgeLabel: "SLA Champion",
      message: "Maintained 100% SLA compliance on high-priority Dhan & Risk Rules tickets this week!",
    });
    await act(q, hrUser.id, {
      action: "updateEmployeeProfile",
      userId: cEmp.id,
      phone: "+91 98200 77889",
      designation: "Support Associate",
      shiftName: "Extended Desk (11:00-19:30 IST)",
      joinDate: "2026-04-01",
      employmentType: "Full-time",
      managerId: mgrUser.id,
      birthday: "1999-02-14",
    });
    await act(q, ownerId, {
      action: "saveAffiliate",
      partnerName: "NiftyPulse Academy",
      code: "TRADERPRO",
      email: "partners@niftypulse.test",
      commissionPct: 20,
      upiOrBank: "niftypulse@upi",
    });
    void req1;

    // Tasks (including ticket-linked employee task)
    await act(q, ownerId, {
      action: "task",
      title: "Verify Dhan & Angel One trade sync",
      description: "Confirm zero duplicate fills and check Session Risk P&L totals for ticket #001.",
      propertyId,
      ticketId: t1.id,
      leadId: chandan.id,
      priority: "High",
      assigneeId: a.id,
      due: day,
    });
    await act(q, a.id, {
      action: "task",
      title: "Follow up on Aarav's Lunar AI closed trades",
      description: "Check customer reply on #002 after 16:00 IST digest run.",
      ticketId: t2.id,
      leadId: aarav?.id || null,
      priority: "Medium",
      assigneeId: a.id,
      due: day,
    });
    await act(q, a.id, {
      action: "task",
      title: "Review new Q4 Escalation Matrix in Knowledge Base",
      description: "Confirm SLA windows for Urgent and High priority broker sync tickets.",
      priority: "Low",
      assigneeId: a.id,
      due: day,
    });

    await act(q, ownerId, {
      action: "target",
      assigneeId: a.id,
      month,
      metric: "Call",
      goal: 15,
    });
    await act(q, ownerId, {
      action: "target",
      assigneeId: b.id,
      month,
      metric: "Call",
      goal: 20,
    });

    // Team Channels & Direct Conversations (Employee↔Employee, Employee↔HR, Employee↔Owner)
    const supportDesk = await act(q, mgrUser.id, {
      action: "createConversation",
      kind: "group",
      name: "support-desk",
      description: "Daily customer support triage, broker status updates, and shift handoffs.",
      memberIds: [ownerId, mgrUser.id, hrUser.id, a.id, b.id],
    });
    await act(q, mgrUser.id, {
      action: "sendTeamMessage",
      conversationId: supportDesk.id,
      body: "Morning team — keep an eye on Dhan OAuth token refreshes between 09:00 and 09:45 IST. Ticket #001 (Chandan) is prioritized High.",
    });
    await act(q, b.id, {
      action: "sendTeamMessage",
      conversationId: supportDesk.id,
      body: "Copy that! I'm on a live onboarding call and will jump into the unassigned UPI billing ticket #003 right after.",
    });

    const escalations = await act(q, ownerId, {
      action: "createConversation",
      kind: "group",
      name: "broker-escalations",
      description: "Escalated broker API incidents and engineering coordination.",
      memberIds: [ownerId, mgrUser.id, a.id, b.id],
    });
    await act(q, ownerId, {
      action: "sendTeamMessage",
      conversationId: escalations.id,
      body: "If any trader hits HTTP 429 from Dhan after re-authorizing, log their Client ID in an internal note and escalate directly here.",
    });

    const dmPeer = await act(q, b.id, {
      action: "createConversation",
      kind: "direct",
      peerId: a.id,
    });
    await act(q, b.id, {
      action: "sendTeamMessage",
      conversationId: dmPeer.id,
      body: "Hey Priya, saw Chandan's ticket #001 came in for Dhan sync — let me know if you want me to cross-check his Client ID once my call wraps.",
    });

    const dmHr = await act(q, hrUser.id, {
      action: "createConversation",
      kind: "direct",
      peerId: a.id,
    });
    await act(q, hrUser.id, {
      action: "sendTeamMessage",
      conversationId: dmHr.id,
      body: "Hi Priya, welcome to the refined Support Workspace! Ping me anytime here for shift swaps, leave requests, or policy questions.",
    });

    const dmOwner = await act(q, ownerId, {
      action: "createConversation",
      kind: "direct",
      peerId: a.id,
    });
    await act(q, ownerId, {
      action: "sendTeamMessage",
      conversationId: dmOwner.id,
      body: "Thanks for keeping SLA compliance strong this week, Priya. Reach out directly if #001 needs engineering escalation.",
    });

    // Internal Announcements
    await act(q, ownerId, {
      action: "createAnnouncement",
      title: "Dhan API v2 Daily Token Refresh Advisory",
      body: "Dhan expires OAuth sessions at 06:00 IST daily. Always verify the customer re-authorized today before escalating Broker Synchronization tickets.",
      priority: "Important",
      pinned: true,
    });
    await act(q, hrUser.id, {
      action: "createAnnouncement",
      title: "Updated Support SLA & Escalation Standards",
      body: "Urgent tickets (2h SLA) and High priority tickets (4h SLA) must receive an initial customer response within 30 minutes during market hours (09:00–16:00 IST).",
      priority: "Normal",
      pinned: true,
    });
    void t3;
  });
  return ownerId;
}

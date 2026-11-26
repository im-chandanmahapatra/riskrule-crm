import { randomBytes } from "node:crypto";
import { act, bootstrap } from "../crm.mjs";

/* Seeds a throwaway workspace with fictional data. Returns the owner's id. */
export async function seedDemo(db) {
  const ownerId = await db.tx((q) =>
    bootstrap(q, {
      name: "Workspace Owner",
      email: "owner@example.test",
      password: randomBytes(32).toString("hex"),
      demo: true,
    }),
  );
  await db.tx(async (q) => {
    const [a, b] = await Promise.all(
      ["Priya Shah", "Rahul Sen"].map((name) =>
        act(q, ownerId, {
          action: "staff",
          name,
          email: name.split(" ")[0] + "@example.test",
          role: "Employee",
          team: "Sales",
          password: randomBytes(32).toString("hex"),
        }),
      ),
    );
    const people = await q("SELECT * FROM leads ORDER BY name");
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const month = day.slice(0, 7);
    const { id: propertyId } = await act(q, ownerId, {
      action: "property",
      name: "Park View · Flat 2B",
      address: "14 Garden Road",
      team: "Sales",
    });
    await act(q, ownerId, {
      action: "lease",
      propertyId,
      tenant: "Anita Roy",
      contact: "anita@example.test",
      start: month + "-01",
      end: Number(day.slice(0, 4)) + 1 + day.slice(4),
      rent: "18500",
    });
    await act(q, ownerId, {
      action: "task",
      title: "Inspect the balcony drain",
      description: "Record the condition after the maintenance visit.",
      propertyId,
      assigneeId: a.id,
      due: day,
    });
    await act(q, ownerId, {
      action: "target",
      assigneeId: b.id,
      month,
      metric: "Call",
      goal: 20,
    });
    for (const [i, l] of people.entries()) {
      if (l.name === "Mira Kapoor") continue;
      await act(q, ownerId, {
        action: "assign",
        leadId: l.id,
        assigneeId: i % 2 ? a.id : b.id,
        version: l.version,
      });
      await act(q, ownerId, {
        action: "activity",
        leadId: l.id,
        version: l.version + 1,
        type: l.name === "Aarav Mehta" ? "Site visit" : "Call",
        note: "Confirmed plot interest",
        stage: l.name === "Aarav Mehta" ? "Visit scheduled" : "Contacted",
        nextAction: l.name === "Aarav Mehta" ? "Site visit today" : "Call buyer",
      });
      if (l.name === "Kabir Das")
        await act(q, ownerId, { action: "reserve", leadId: l.id, plotId: l.plotId });
    }
  });
  return ownerId;
}

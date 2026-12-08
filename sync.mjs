import { randomUUID } from "node:crypto";

async function saveEnquiry(db, record) {
  const now = new Date().toISOString();
  return db.tx(async (query) => {
    const [plot] = await query(
      "SELECT id FROM plots WHERE external_id = ?",
      record.interest,
    );
    const rows = await query(
      `INSERT INTO leads
        (id,name,email,phone,source,source_id,private,plot_id,stage,next_action,due,interest,message,created_at)
       VALUES (?,?,?,?,'riskrule.in',?,0,?,'New enquiry','Onboard trader',?,?,?,?)
       ON CONFLICT(source_id) DO NOTHING RETURNING id`,
      randomUUID(),
      record.name,
      record.email,
      record.phone,
      "website:" + record.sourceId,
      plot?.id ?? null,
      new Date(now).toLocaleDateString("en-CA", {
        timeZone: process.env.CRM_TIMEZONE || "Asia/Kolkata",
      }),
      record.interest,
      record.message,
      now,
    );
    return rows.length === 1;
  });
}

export function createSync(db, portal) {
  let running;

  async function reconcile() {
    if (!portal) throw new Error("Portal integration is disabled");
    const errors = [];
    let imported = 0;
    let published = 0;
    try {
      const result = await portal.importEnquiries((record) =>
        saveEnquiry(db, record),
      );
      imported = result.inserted;
    } catch (error) {
      errors.push("Import failed: " + error.message);
    }
    const pending = await db.tx((query) =>
      query(
        `SELECT id,code,external_id,published_version,published_status,published_price FROM plots
       WHERE published_version IS NOT NULL
         AND (delivered_version IS NULL OR delivered_version < published_version)
       ORDER BY code`,
      ),
    );
    for (const plot of pending) {
      try {
        if (!plot.externalId) throw new Error("Missing riskrule.in plan mapping");
        const result = await portal.publishListing({
          plotId: plot.externalId,
          version: plot.publishedVersion,
          price: plot.publishedPrice,
          status: plot.publishedStatus,
        });
        if (result !== "current" && result !== "published") {
          throw new Error(
            "Remote version is newer than this approved snapshot",
          );
        }
        // A later approval or a mapping edit may have occurred while the request was in flight.
        const marked = await db.tx((query) =>
          query(
            `UPDATE plots SET delivered_version = ?
           WHERE id = ? AND published_version = ? AND external_id = ?
             AND (delivered_version IS NULL OR delivered_version < ?)
           RETURNING id`,
            plot.publishedVersion,
            plot.id,
            plot.publishedVersion,
            plot.externalId,
            plot.publishedVersion,
          ),
        );
        published += marked.length;
      } catch (error) {
        errors.push("Publish failed for " + plot.code + ": " + error.message);
      }
    }
    if (errors.length) throw new Error(errors.join("; "));
    return { imported, published };
  }

  return function sync() {
    running ??= reconcile().finally(() => {
      running = undefined;
    });
    return running;
  };
}

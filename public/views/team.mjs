import { safe as h } from "../lib/ui-model.mjs";
import { data, permission } from "../core/state.mjs";
import { badge, initials } from "../lib/format.mjs";
import { btn, empty } from "../lib/html.mjs";

export const grantLabels = {
  assign: "Assigns leads",
  staff: "Manages staff",
  approve: "Approves deals",
  publish: "Publishes plans",
};

export function team() {
  const canAdd = Boolean(permission?.staff);
  const teams = Map.groupBy(data.users, (u) => u.team || "No team");
  const header =
    '<section class="panel"><div class="section-head"><div><h2>Team &amp; Role Access</h2><p class="muted">Create Manager, HR, and Employee accounts and assign them to teams.</p></div>' +
    (canAdd ? btn("Add team member", "staff", "", true, "plus") : "") +
    "</div></section>";
  const sections = [...teams]
    .map(
      ([team, members]) =>
        '<section class="panel team-panel"><div class="section-head"><h2>' +
        h(team) +
        "</h2><small>" +
        members.length +
        " " +
        (members.length === 1 ? "member" : "members") +
        '</small></div><div class="member-grid">' +
        members
          .map((u, i) => {
            const edit =
              permission?.staff &&
              u.role !== "Owner" &&
              (permission.owner ||
                (u.role === "Employee" && !u.grants?.length));
            const grants = (u.grants || [])
              .map((g) => badge(grantLabels[g] || g))
              .join("");
            return (
              '<article class="member"><div class="member-head"><span class="initial-chip tone-' +
              (i % 6) +
              '">' +
              h(initials(u.name)) +
              "</span><div><h3>" +
              h(u.name) +
              "</h3><small>" +
              h(u.role) +
              "</small></div></div>" +
              (u.email ? "<p>" + h(u.email) + "</p>" : "") +
              (grants ? '<div class="grants">' + grants + "</div>" : "") +
              "<footer>" +
              badge(u.active ? "Active" : "Inactive") +
              (edit ? btn("Manage", "staff", u.id) : "") +
              "</footer></article>"
            );
          })
          .join("") +
        "</div></section>",
    )
    .join("");
  return (
    (canAdd ? header : "") +
    (sections || empty("Add employees to give them access.", "No team members"))
  );
}


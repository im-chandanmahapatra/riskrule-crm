import { safe as h } from "../lib/ui-model.mjs";
import { command } from "../core/api.mjs";
import { saved, showDialog, toast } from "../core/dialog.mjs";
import { dialog } from "../core/dom.mjs";
import { hooks } from "../core/hooks.mjs";
import { person } from "../core/state-selectors.mjs";
import { data, permission } from "../core/state.mjs";
import { checkField, inputField, selectField } from "../lib/html.mjs";

export function staffDialog(id) {
  const u = person(id) || { active: true, role: "Employee", grants: [] };
  const roles = permission.owner ? ["Employee", "Manager", "HR"] : ["Employee"];
  const fields =
    inputField("Full name", "name", u.name, "text", 'required maxlength="150"') +
    inputField("Email", "email", u.email, "email", "required") +
    selectField(
      "Role",
      "role",
      roles.map((r) => [r, r]),
      u.role,
    ) +
    inputField("Team", "team", u.team, "text", 'required maxlength="80"') +
    inputField(
      id ? "New password (optional)" : "Initial password",
      "password",
      "",
      "password",
      (id ? "" : "required ") + 'minlength="12" autocomplete="new-password"',
      "At least 12 characters.",
    ) +
    (id ? checkField("Active account", "active", u.active, true) : "");
  const grants = [
    ["assign", "Assign shared leads"],
    ["staff", "Manage employee accounts"],
    ["approve", "Approve reservations and sales"],
    ["publish", "Publish listings"],
  ];
  const allowed = (role, key) =>
    key === "publish" ||
    (role === "HR" && ["assign", "staff"].includes(key)) ||
    (role === "Manager" && key === "approve");
  showDialog(
    id ? "Manage employee" : "Add employee",
    '<div class="form-grid">' +
      fields +
      "</div>" +
      (permission.owner
        ? "<fieldset><legend>Delegated permissions</legend>" +
          grants
            .map(([key, label]) =>
              checkField(label, key, (u.grants || []).includes(key)),
            )
            .join("") +
          "</fieldset>"
        : ""),
    (f) => {
      if (!f.name.trim() || !f.email.trim() || !f.team.trim())
        throw new Error("Enter a name, email and team.");
      if ((!id || f.password) && f.password.length < 12)
        throw new Error("Use a password of at least 12 characters.");
      return saved(
        "staff",
        {
          id,
          name: f.name,
          email: f.email,
          role: f.role,
          team: f.team,
          active: id ? f.active === "on" : true,
          password: f.password,
          grants: permission.owner
            ? grants
                .filter(([key]) => allowed(f.role, key) && f[key] === "on")
                .map(([key]) => key)
            : u.grants,
        },
        "Employee saved.",
      );
    },
  );
  const roleSelect = dialog.querySelector("select[name=role]");
  const updateGrantControls = () => {
    for (const [key] of grants) {
      const checkbox = dialog.querySelector('[name="' + key + '"]');
      if (checkbox)
        checkbox.closest("label").hidden = !allowed(roleSelect.value, key);
    }
  };
  roleSelect.addEventListener("change", updateGrantControls);
  updateGrantControls();
}

export function accountDialog() {
  const u = data.me;
  showDialog(
    "Account settings",
    '<p class="subtitle">' +
      h(u.name) +
      " · " +
      h(u.email || "") +
      " · " +
      h(u.role) +
      "</p><h3>Change password</h3>" +
      inputField("Current password", "current", "", "password", 'required autocomplete="current-password"') +
      inputField(
        "New password",
        "password",
        "",
        "password",
        'required minlength="12" maxlength="256" autocomplete="new-password"',
        "At least 12 characters. You will sign in again afterwards.",
      ) +
      inputField("Confirm new password", "confirm", "", "password", 'required autocomplete="new-password"'),
    async (f) => {
      if (f.password.length < 12)
        throw new Error("Use a new password of at least 12 characters.");
      if (f.password !== f.confirm)
        throw new Error("The new passwords do not match.");
      await command("changePassword", { current: f.current, password: f.password });
      dialog.close();
      hooks.signedOut();
      toast("Password changed. Sign in with your new password.");
    },
    "Change password",
  );
}


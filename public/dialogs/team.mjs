import { safe as h } from "../lib/ui-model.mjs";
import { command } from "../core/api.mjs";
import { saved, showDialog, toast } from "../core/dialog.mjs";
import { dialog } from "../core/dom.mjs";
import { hooks } from "../core/hooks.mjs";
import { person } from "../core/state-selectors.mjs";
import { data, permission } from "../core/state.mjs";
import { btn, checkField, inputField, selectField } from "../lib/html.mjs";
import { badge, moment } from "../lib/format.mjs";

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
    ["approve", "Approve deals and upgrades"],
    ["publish", "Publish plans to riskrule.in"],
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
  const sessions = data.activeSessions || [];
  const sessionsHtml = sessions.length
    ? `<div class="session-list">${sessions
        .map(
          (s) =>
            `<div class="settings-row"><div><strong>${h(s.userAgent.slice(0, 48))}${s.current ? " (Current)" : ""}</strong><small>Started ${h(moment(s.createdAt))}</small></div>${s.current ? badge("Active") : btn("Revoke", "revokeSession", s.id, "danger")}</div>`,
        )
        .join("")}${sessions.length > 1 ? btn("Sign out all other devices", "revokeOtherSessions", "", "ghost") : ""}</div>`
    : '<p class="muted">Active session info unavailable.</p>';
  showDialog(
    "Account security & settings",
    '<p class="subtitle">' +
      h(u.name) +
      " · " +
      h(u.email || "") +
      " · " +
      h(u.role) +
      '</p><div class="settings-row"><div><strong>Two-Factor Authentication (TOTP)</strong><small>' +
      (u.totpEnabled
        ? "Protected with 6-digit authenticator app codes."
        : "Add Google Authenticator / Authy for extra account security.") +
      "</small></div>" +
      (u.totpEnabled
        ? btn("Disable 2FA", "disableTotpDialog", "", "danger")
        : btn("Enable 2FA", "setupTotpDialog", "", false, "shield")) +
      "</div><h3>Active sessions</h3>" +
      sessionsHtml +
      "<h3>Change password</h3>" +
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

export async function setupTotpDialog() {
  const res = await command("setupTotp", {});
  showDialog(
    "Enable Two-Factor Authentication",
    `<p class="muted">Add this secret key to Google Authenticator or Authy, save your 6 single-use recovery codes, then enter the 6-digit code below.</p>
     <div class="draft-reply-box"><strong>Secret Key</strong><p class="mono-code">${h(res.secret)}</p></div>
     <div class="draft-reply-box"><strong>Recovery Codes (save securely)</strong><p class="mono-code">${h((res.recoveryCodes || []).join("  ·  "))}</p></div>` +
      inputField("6-digit verification code", "code", "", "text", 'required maxlength="10" placeholder="123456"'),
    (f) => saved("enableTotp", { code: f.code }, "Two-factor authentication enabled."),
    "Verify & Enable 2FA",
  );
}

export function disableTotpDialog() {
  showDialog(
    "Disable Two-Factor Authentication",
    inputField("Confirm current password", "password", "", "password", "required"),
    (f) => saved("disableTotp", { password: f.password }, "Two-factor authentication disabled."),
    "Disable 2FA",
    { confirm: "alert", danger: true },
  );
}


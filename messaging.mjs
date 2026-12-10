import { randomUUID } from "node:crypto";
import { now, fail, requireAccess, str, required } from "./validation.mjs";

export const AVAILABILITY_STATUSES = ["Available", "Busy", "In Call", "Away"];

export async function messagingState(q, me, users, { cache = null } = {}) {
  const userById = new Map(users.map((u) => [u.id, u]));
  const teamDirectory = users
    .filter((u) => u.active)
    .map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      team: u.team,
      availability: u.availability || "Available",
      shiftName: u.shiftName || "Market Hours (09:00-17:30 IST)",
      designation: u.designation || u.role,
      active: u.active,
    }));

  const memberships = await q(
    "SELECT * FROM conversation_members WHERE user_id=?",
    me.id,
  );
  const myConvIds = new Set(memberships.map((m) => m.conversationId));
  const lastReadByConv = new Map(
    memberships.map((m) => [m.conversationId, m.lastReadAt || ""]),
  );

  const convIdList = [...myConvIds];
  const useInFilter = convIdList.length > 0 && convIdList.length <= 200;
  const ph = useInFilter ? convIdList.map(() => "?").join(",") : "";

  const loadAnnouncements = async () =>
    (await q("SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC LIMIT 30")).map(
      (a) => ({ ...a, pinned: Boolean(a.pinned) }),
    );

  const [rawConvs, allMembers, rawTeamMsgs, chatAttachments, announcements] =
    await Promise.all([
      myConvIds.size
        ? useInFilter
          ? q(`SELECT * FROM conversations WHERE id IN (${ph}) ORDER BY updated_at DESC`, ...convIdList)
          : q("SELECT * FROM conversations ORDER BY updated_at DESC").then((rows) =>
              rows.filter((c) => myConvIds.has(c.id)),
            )
        : Promise.resolve([]),
      myConvIds.size
        ? useInFilter
          ? q(`SELECT * FROM conversation_members WHERE conversation_id IN (${ph})`, ...convIdList)
          : q("SELECT * FROM conversation_members").then((rows) =>
              rows.filter((m) => myConvIds.has(m.conversationId)),
            )
        : Promise.resolve([]),
      myConvIds.size
        ? useInFilter
          ? q(`SELECT * FROM team_messages WHERE conversation_id IN (${ph}) ORDER BY created_at ASC`, ...convIdList)
          : q("SELECT * FROM team_messages ORDER BY created_at ASC").then((rows) =>
              rows.filter((m) => myConvIds.has(m.conversationId)),
            )
        : Promise.resolve([]),
      myConvIds.size
        ? useInFilter
          ? q(`SELECT * FROM attachments WHERE owner_kind='message' AND owner_id IN (${ph}) ORDER BY created_at DESC`, ...convIdList)
          : q("SELECT * FROM attachments WHERE owner_kind='message' ORDER BY created_at DESC").then((rows) =>
              rows.filter((a) => myConvIds.has(a.ownerId)),
            )
        : Promise.resolve([]),
      cache ? cache.getReference("announcements:top", loadAnnouncements) : loadAnnouncements(),
    ]);

  const membersByConv = new Map();
  for (const m of allMembers) {
    const list = membersByConv.get(m.conversationId) || [];
    const person = userById.get(m.userId);
    if (person) {
      list.push({
        id: person.id,
        name: person.name,
        role: person.role,
        team: person.team,
        availability: person.availability || "Available",
      });
    }
    membersByConv.set(m.conversationId, list);
  }

  const msgsByConv = new Map();
  for (const m of rawTeamMsgs) {
    const list = msgsByConv.get(m.conversationId) || [];
    list.push(m);
    msgsByConv.set(m.conversationId, list);
  }

  const conversations = rawConvs.map((c) => {
    const members = membersByConv.get(c.id) || [];
    const msgs = msgsByConv.get(c.id) || [];
    const lastRead = lastReadByConv.get(c.id) || "";
    const unreadCount = msgs.filter(
      (m) => m.senderId !== me.id && m.createdAt > lastRead,
    ).length;
    const other =
      c.kind === "direct" ? members.find((m) => m.id !== me.id) : null;
    const last = msgs.at(-1) || null;
    return {
      ...c,
      displayName: c.kind === "direct" ? other?.name || "Direct Message" : c.name,
      peerId: other?.id || null,
      peerRole: other?.role || "",
      peerTeam: other?.team || "",
      peerAvailability: other?.availability || "Available",
      members,
      unreadCount,
      lastMessage: last
        ? {
            body: last.body,
            senderName: last.senderName,
            createdAt: last.createdAt,
          }
        : null,
    };
  });

  return {
    conversations,
    teamMessages: rawTeamMsgs,
    chatAttachments,
    teamDirectory,
    announcements,
  };
}

export async function changeMessaging(q, me, users, x, log) {
  const userById = new Map(users.map((u) => [u.id, u]));

  switch (x.action) {
    case "createConversation": {
      const kind = x.kind === "group" ? "group" : "direct";
      const ts = now();
      if (kind === "direct") {
        const peer = userById.get(x.peerId);
        if (!peer || !peer.active || peer.id === me.id)
          fail("Select an active colleague to message.");
        const existing = await q(
          `SELECT c.id FROM conversations c
           JOIN conversation_members m1 ON m1.conversation_id=c.id AND m1.user_id=?
           JOIN conversation_members m2 ON m2.conversation_id=c.id AND m2.user_id=?
           WHERE c.kind='direct' LIMIT 1`,
          me.id,
          peer.id,
        );
        if (existing.length) return { id: existing[0].id };
        const id = randomUUID();
        await q(
          "INSERT INTO conversations(id,kind,name,description,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
          id,
          "direct",
          "",
          "",
          me.id,
          ts,
          ts,
        );
        await q(
          "INSERT INTO conversation_members(conversation_id,user_id,last_read_at) VALUES(?,?,?)",
          id,
          me.id,
          "",
        );
        await q(
          "INSERT INTO conversation_members(conversation_id,user_id,last_read_at) VALUES(?,?,?)",
          id,
          peer.id,
          "",
        );
        return { id };
      } else {
        const name = required(x.name, "Channel name");
        const description = str(x.description, 250);
        const requestedIds = Array.isArray(x.memberIds) ? x.memberIds : [];
        const memberIds = new Set([me.id]);
        for (const uid of requestedIds) {
          const u = userById.get(uid);
          if (u?.active) memberIds.add(u.id);
        }
        if (memberIds.size < 2)
          fail("Select at least one team member for the group conversation.");
        const id = randomUUID();
        await q(
          "INSERT INTO conversations(id,kind,name,description,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
          id,
          "group",
          name,
          description,
          me.id,
          ts,
          ts,
        );
        for (const uid of memberIds) {
          await q(
            "INSERT INTO conversation_members(conversation_id,user_id,last_read_at) VALUES(?,?,?)",
            id,
            uid,
            "",
          );
        }
        await log(q, me, "Created team channel", name);
        return { id };
      }
    }

    case "sendTeamMessage": {
      const convId = required(x.conversationId, "Conversation");
      const body = required(x.body, "Message");
      const [member] = await q(
        "SELECT * FROM conversation_members WHERE conversation_id=? AND user_id=?",
        convId,
        me.id,
      );
      if (!member) fail("You are not a member of this conversation.", 403);
      const [latestMsg] = await q(
        "SELECT created_at FROM team_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 1",
        convId,
      );
      const [latestRead] = await q(
        "SELECT last_read_at FROM conversation_members WHERE conversation_id=? ORDER BY last_read_at DESC LIMIT 1",
        convId,
      );
      let ts = now();
      const floor = [latestMsg?.createdAt || "", latestRead?.lastReadAt || ""]
        .sort()
        .at(-1);
      if (floor && ts <= floor) {
        const parsed = Date.parse(floor);
        if (Number.isFinite(parsed)) ts = new Date(parsed + 1).toISOString();
      }
      const id = randomUUID();
      await q(
        "INSERT INTO team_messages(id,conversation_id,sender_id,sender_name,sender_role,body,created_at) VALUES(?,?,?,?,?,?,?)",
        id,
        convId,
        me.id,
        me.name,
        me.role,
        body,
        ts,
      );
      await q(
        "UPDATE conversations SET updated_at=? WHERE id=?",
        ts,
        convId,
      );
      await q(
        "UPDATE conversation_members SET last_read_at=? WHERE conversation_id=? AND user_id=?",
        ts,
        convId,
        me.id,
      );
      return { id };
    }

    case "markConversationRead": {
      const convId = required(x.conversationId, "Conversation");
      const [member] = await q(
        "SELECT * FROM conversation_members WHERE conversation_id=? AND user_id=?",
        convId,
        me.id,
      );
      if (!member) fail("Conversation unavailable.", 404);
      await q(
        "UPDATE conversation_members SET last_read_at=? WHERE conversation_id=? AND user_id=?",
        now(),
        convId,
        me.id,
      );
      return {};
    }

    case "createAnnouncement": {
      requireAccess(["Owner", "Manager", "HR"].includes(me.role));
      const title = required(x.title, "Announcement title");
      const body = required(x.body, "Announcement message");
      const priority = ["Normal", "Important", "Urgent"].includes(x.priority)
        ? x.priority
        : "Normal";
      const pinned = x.pinned ? 1 : 0;
      const id = randomUUID();
      await q(
        "INSERT INTO announcements(id,title,body,priority,pinned,author_id,author_name,author_role,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        title,
        body,
        priority,
        pinned,
        me.id,
        me.name,
        me.role,
        now(),
      );
      await log(q, me, "Posted announcement", title, "", priority);
      return { id };
    }

    case "deleteAnnouncement": {
      requireAccess(["Owner", "HR"].includes(me.role));
      const id = required(x.id, "Announcement");
      await q("DELETE FROM announcements WHERE id=?", id);
      await log(q, me, "Deleted announcement", id);
      return {};
    }

    case "setAvailability": {
      const status = required(x.availability, "Availability status");
      if (!AVAILABILITY_STATUSES.includes(status))
        fail("Choose a valid availability status.");
      await q("UPDATE staff SET availability=? WHERE id=?", status, me.id);
      return { availability: status };
    }

    default:
      fail("Unknown messaging action.");
  }
}

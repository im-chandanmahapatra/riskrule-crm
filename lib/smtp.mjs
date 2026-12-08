import net from "node:net";
import tls from "node:tls";

function readResponse(socket, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("SMTP response timed out."));
    }, timeoutMs);
    const onData = (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      // Multi-line SMTP responses have '-' at index 3; final line has ' ' at index 3.
      for (let i = lines.length - 2; i >= 0; i--) {
        const line = lines[i];
        if (/^\d{3} /.test(line)) {
          cleanup();
          const code = Number(line.slice(0, 3));
          return resolve({ code, text: buffer.trim() });
        }
      }
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("data", onData);
      socket.off("error", onError);
    };
    socket.on("data", onData);
    socket.on("error", onError);
  });
}

async function command(socket, cmd, expectedCodes, timeoutMs) {
  if (cmd !== null) socket.write(cmd + "\r\n");
  const res = await readResponse(socket, timeoutMs);
  if (!expectedCodes.includes(res.code)) {
    throw new Error(`SMTP unexpected status ${res.code}`);
  }
  return res;
}

function sanitizeHeader(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

function extractEmailAddress(from) {
  const match = String(from || "").match(/<([^>]+)>/);
  return sanitizeHeader(match ? match[1] : from);
}

function dotStuff(body) {
  return String(body || "")
    .replace(/\r?\n/g, "\r\n")
    .replace(/^\./gm, "..");
}

/**
 * Minimal RFC 5321/3207 SMTP sender over STARTTLS (587) or implicit TLS (465) with zero dependencies.
 */
export async function sendSmtpMail({
  host,
  port = 587,
  secure = false,
  user,
  pass,
  from,
  to,
  subject,
  text,
  timeoutMs = 10000,
  rejectUnauthorized = true,
}) {
  if (!host || !user || !pass || !to) {
    throw new Error("Incomplete SMTP configuration.");
  }
  const numericPort = Number(port) || (secure ? 465 : 587);
  const useImplicitTls = Boolean(secure) || numericPort === 465;

  let socket = useImplicitTls
    ? tls.connect({ host, port: numericPort, servername: host, rejectUnauthorized })
    : net.connect({ host, port: numericPort });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("SMTP connect timed out.")), timeoutMs);
      const event = useImplicitTls ? "secureConnect" : "connect";
      socket.once(event, () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    await command(socket, null, [220], timeoutMs);
    await command(socket, "EHLO crm.riskrule.in", [250], timeoutMs);

    if (!useImplicitTls) {
      await command(socket, "STARTTLS", [220], timeoutMs);
      socket = await new Promise((resolve, reject) => {
        const tlsSock = tls.connect(
          { socket, servername: host, rejectUnauthorized },
          () => resolve(tlsSock),
        );
        tlsSock.once("error", reject);
      });
      await command(socket, "EHLO crm.riskrule.in", [250], timeoutMs);
    }

    await command(socket, "AUTH LOGIN", [334], timeoutMs);
    await command(socket, Buffer.from(user, "utf8").toString("base64"), [334], timeoutMs);
    await command(socket, Buffer.from(pass, "utf8").toString("base64"), [235], timeoutMs);

    const envelopeFrom = extractEmailAddress(from || user);
    const envelopeTo = sanitizeHeader(to);
    await command(socket, `MAIL FROM:<${envelopeFrom}>`, [250], timeoutMs);
    await command(socket, `RCPT TO:<${envelopeTo}>`, [250, 251], timeoutMs);
    await command(socket, "DATA", [354], timeoutMs);

    const msg = [
      `From: ${sanitizeHeader(from || user)}`,
      `To: ${envelopeTo}`,
      `Subject: ${sanitizeHeader(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      ``,
      dotStuff(text),
      `.`,
    ].join("\r\n");

    const dataRes = await command(socket, msg, [250], timeoutMs);
    await command(socket, "QUIT", [221], timeoutMs).catch(() => {});
    return { ok: true, response: dataRes.text };
  } finally {
    socket.destroy();
  }
}

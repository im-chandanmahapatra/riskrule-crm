/* Structured JSON logging. Never pass request bodies, cookies or personal data to a logger. */
const levels = { debug: 10, info: 20, warn: 30, error: 40 };
export function createLogger({ level = "info", write = (line) => console.log(line) } = {}) {
  const min = levels[level] ?? levels.info;
  const emit = (name) => (message, fields = {}) => {
    if (levels[name] < min) return;
    write(JSON.stringify({ time: new Date().toISOString(), level: name, message, ...fields }));
  };
  return { debug: emit("debug"), info: emit("info"), warn: emit("warn"), error: emit("error") };
}
export const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

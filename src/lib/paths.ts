import path from "path";

export const DATA_DIR = path.join(process.cwd(), "data");
export const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
export const PASSWORD_FILE = path.join(DATA_DIR, "password.json");
export const SESSIONS_FILE = path.join(DATA_DIR, "sessions.json");
export const THROTTLES_FILE = path.join(DATA_DIR, "throttles.json");

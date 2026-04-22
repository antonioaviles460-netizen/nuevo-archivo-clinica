import { sha256 } from "./utils.js";

const KEY = "alianza_users_v1";
const SECTION_IDS = new Set(["ops", "pac", "fin", "usr", "rep", "log", "cfg"]);
const CAP_KEYS = new Set([
    "ops_edit",
    "ops_upload_pdf",
    "ops_delete",
    "pac_edit",
    "pac_view_historial",
    "pac_delete",
    "fin_view",
    "usr_manage",
    "rep_view",
    "log_view",
    "cfg_manage"
]);

const ROLES = Object.freeze({
    CEO: "ceo",
    GERENTE: "gerente",
    SUPERVISOR: "supervisor",
    RECEPCIONISTA: "recepcionista",
    INVITADO: "invitado"
});

function safeParse(raw, fallback) {
    try {
        const v = JSON.parse(raw);
        return v ?? fallback;
    } catch {
        return fallback;
    }
}

function loadAll() {
    const raw = localStorage.getItem(KEY);
    const arr = safeParse(raw, []);
    return Array.isArray(arr) ? arr : [];
}

function saveAll(arr) {
    localStorage.setItem(KEY, JSON.stringify(arr));
}

function normalizeUsername(username) {
    return (username || "").toString().trim().toLowerCase();
}

function normalizeEstado(estado) {
    const e = (estado || "").toString().trim().toLowerCase();
    return e === "inactivo" ? "inactivo" : "activo";
}

function normalizeSections(sections, role) {
    if (!sections) return null;
    const arr = Array.isArray(sections)
        ? sections
        : String(sections).split(",").map(s => s.trim()).filter(Boolean);

    const normalized = arr.map(s => s.toLowerCase()).filter(s => SECTION_IDS.has(s));
    return Array.from(new Set(normalized));
}

function normalizeCaps(caps) {
    if (!caps) return null;
    const out = {};
    if (typeof caps === "string") {
        const parts = caps.split(",").map(s => s.trim()).filter(Boolean);
        for (const p of parts) {
            const [kRaw, vRaw] = p.split("=").map(s => (s || "").trim());
            const k = (kRaw || "").toLowerCase();
            if (!CAP_KEYS.has(k)) continue;
            const v = (vRaw || "").toLowerCase();
            out[k] = v === "1" || v === "true" || v === "si" || v === "sí" || v === "on";
        }
        return Object.keys(out).length ? out : null;
    }

    if (typeof caps === "object") {
        for (const [k, v] of Object.entries(caps)) {
            const kk = (k || "").toString().toLowerCase();
            if (!CAP_KEYS.has(kk)) continue;
            out[kk] = Boolean(v);
        }
        return Object.keys(out).length ? out : null;
    }

    return null;
}

function buildSeedUser({ username, nombre, rol, password, estado = "activo" }) {
    return {
        username: normalizeUsername(username),
        nombre: String(nombre || username),
        rol,
        estado: normalizeEstado(estado),
        sections: null,
        caps: null,
        password,
        created_at: new Date().toISOString()
    };
}

export async function ensureSeedUsers() {
    const existing = loadAll();
    const existingSet = new Set(existing.map(u => u.username));

    const seed = [
        buildSeedUser({ username: "antonio_ceo", nombre: "Antonio (CEO)", rol: ROLES.CEO, password: "admin123" }),
        buildSeedUser({ username: "gerente_01", nombre: "Gerente", rol: ROLES.GERENTE, password: "gerente2026" }),
        buildSeedUser({ username: "supervisor_01", nombre: "Supervisor", rol: ROLES.SUPERVISOR, password: "super2026" }),
        buildSeedUser({ username: "recepcion_01", nombre: "Recepción", rol: ROLES.RECEPCIONISTA, password: "recep2026" }),
        buildSeedUser({ username: "invitado_01", nombre: "Invitado", rol: ROLES.INVITADO, password: "invitado2026", estado: "activo" })
    ];

    const next = existing.slice();
    for (const u of seed) {
        if (existingSet.has(u.username)) continue;
        const hash = await sha256(u.password);
        next.push({
            username: u.username,
            nombre: u.nombre,
            rol: u.rol,
            estado: u.estado,
            sections: u.sections,
            caps: u.caps,
            hash,
            created_at: u.created_at
        });
    }

    saveAll(next);
}

export function listUsers() {
    return loadAll().slice().sort((a, b) => a.username.localeCompare(b.username));
}

export function getUser(username) {
    const u = normalizeUsername(username);
    return loadAll().find(x => x.username === u) || null;
}

export async function upsertUser(user) {
    const u = {
        ...user,
        username: normalizeUsername(user?.username),
        nombre: String(user?.nombre || user?.username || ""),
        rol: (user?.rol || ROLES.INVITADO).toString(),
        estado: normalizeEstado(user?.estado)
    };

    if (!u.username) throw new Error("username requerido");

    const all = loadAll();
    const idx = all.findIndex(x => x.username === u.username);

    const next = { ...(idx >= 0 ? all[idx] : {}), ...u };

    if (user?.password) {
        next.hash = await sha256(String(user.password));
        delete next.password;
    }

    if (user && Object.prototype.hasOwnProperty.call(user, "sections")) {
        next.sections = normalizeSections(user.sections, next.rol);
    }
    if (user && Object.prototype.hasOwnProperty.call(user, "caps")) {
        next.caps = normalizeCaps(user.caps);
    }

    if (idx >= 0) all[idx] = next;
    else all.push(next);

    saveAll(all);
    return next;
}

export function deleteUser(username) {
    const u = normalizeUsername(username);
    const all = loadAll();
    const next = all.filter(x => x.username !== u);
    saveAll(next);
}

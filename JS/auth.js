import { sha256 } from './utils.js';
import { registrarAuditoria } from './audit.js';
import { ensureSeedUsers, getUser } from "./user-store.js";

export const ROLES = Object.freeze({
    CEO: "ceo",
    GERENTE: "gerente",
    SUPERVISOR: "supervisor",
    RECEPCIONISTA: "recepcionista",
    INVITADO: "invitado"
});

const SECTION_ORDER = Object.freeze(["ops", "pac", "fin", "usr", "rep", "log", "cfg"]);

const ROLE_POLICIES = Object.freeze({
    [ROLES.CEO]: {
        sections: ["ops", "pac", "fin", "usr", "rep", "log", "cfg"],
        caps: {
            ops_edit: true,
            ops_upload_pdf: true,
            ops_delete: true,
            pac_edit: true,
            pac_view_historial: true,
            pac_delete: true,
            fin_view: true,
            usr_manage: true,
            rep_view: true,
            log_view: true,
            cfg_manage: true
        }
    },
    [ROLES.GERENTE]: {
        sections: ["ops", "pac", "fin", "rep", "log", "cfg"],
        caps: {
            ops_edit: true,
            ops_upload_pdf: true,
            ops_delete: false,
            pac_edit: true,
            pac_view_historial: true,
            pac_delete: false,
            fin_view: true,
            usr_manage: false,
            rep_view: true,
            log_view: true,
            cfg_manage: true
        }
    },
    [ROLES.SUPERVISOR]: {
        sections: ["ops", "pac", "rep", "log"],
        caps: {
            ops_edit: true,
            ops_upload_pdf: true,
            ops_delete: false,
            pac_edit: false,
            pac_view_historial: true,
            pac_delete: false,
            fin_view: false,
            usr_manage: false,
            rep_view: true,
            log_view: true,
            cfg_manage: false
        }
    },
    [ROLES.RECEPCIONISTA]: {
        sections: ["ops", "pac"],
        caps: {
            ops_edit: true,
            ops_upload_pdf: true,
            ops_delete: false,
            pac_edit: true,
            pac_view_historial: true,
            pac_delete: false,
            fin_view: false,
            usr_manage: false,
            rep_view: false,
            log_view: false,
            cfg_manage: false
        }
    },
    [ROLES.INVITADO]: {
        sections: ["ops", "pac"],
        caps: {
            ops_edit: false,
            ops_upload_pdf: false,
            ops_delete: false,
            pac_edit: false,
            pac_view_historial: false,
            pac_delete: false,
            fin_view: false,
            usr_manage: false,
            rep_view: false,
            log_view: false,
            cfg_manage: false
        }
    }
});

const CREDS = {
    "antonio_ceo": {
        // SHA-256 para "admin123" (ejemplo)
        hash: "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9",
        nombre: "Antonio (CEO)",
        rol: ROLES.CEO
    },
    "recepcion": {
        // SHA-256 para "recep2024" (ejemplo)
        hash: "a3f1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1",
        nombre: "Recepción",
        rol: ROLES.RECEPCIONISTA
    }
};

export let currentUser = "";
export let currentUserRole = "";

export function getBasePolicy(role) {
    const r = (role || "").toString().trim();
    return ROLE_POLICIES[r] || {
        sections: ["ops"],
        caps: {}
    };
}

export function getPolicy(role = currentUserRole) {
    try {
        const sectionsRaw = sessionStorage.getItem("policy_sections");
        const capsRaw = sessionStorage.getItem("policy_caps");
        if (sectionsRaw || capsRaw) {
            const sections = sectionsRaw ? JSON.parse(sectionsRaw) : null;
            const caps = capsRaw ? JSON.parse(capsRaw) : null;
            return {
                sections: Array.isArray(sections) ? sections : (getBasePolicy(role).sections || ["ops"]),
                caps: (caps && typeof caps === "object") ? caps : (getBasePolicy(role).caps || {})
            };
        }
    } catch {
        // ignore
    }

    const r = (role || "").toString().trim();
    return ROLE_POLICIES[r] || {
        sections: ["ops"],
        caps: {
            ops_edit: false,
            ops_upload_pdf: false,
            ops_delete: false,
            pac_edit: false,
            pac_view_historial: false,
            pac_delete: false,
            fin_view: false,
            usr_manage: false,
            rep_view: false,
            log_view: false,
            cfg_manage: false
        }
    };
}

export function canAccessSection(section, role = currentUserRole) {
    const s = (section || "").toString().trim();
    if (!s) return false;
    return getPolicy(role).sections.includes(s);
}

export function getDefaultSection(role = currentUserRole) {
    const allowed = new Set(getPolicy(role).sections);
    return SECTION_ORDER.find(s => allowed.has(s)) || "ops";
}

export function getCapabilities(role = currentUserRole) {
    return getPolicy(role).caps;
}

/**
 * Autentica al usuario comparando el hash de la contraseña ingresada.
 */
export async function autenticar(username, password) {
    await ensureSeedUsers();

    const uname = username.trim().toLowerCase();
    const stored = getUser(uname);
    const cred = stored || CREDS[uname];
    
    if (!cred) {
        throw new Error("Usuario no registrado");
    }

    if (stored && String(stored.estado || "").toLowerCase() !== "activo") {
        throw new Error("Usuario inactivo");
    }

    const hashIngresado = await sha256(String(password ?? "").trim());
    
    // VALIDACIÓN REAL: Comparamos el hash generado con el guardado
    if (hashIngresado !== cred.hash) {
        throw new Error("Contraseña incorrecta");
    }

    // Si el hash coincide, asignamos la sesión
    currentUser = cred.nombre;
    currentUserRole = cred.rol;

    try {
        sessionStorage.setItem("currentUser", currentUser);
        sessionStorage.setItem("currentUserRole", currentUserRole);
        if (stored) {
            sessionStorage.setItem("policy_sections", JSON.stringify(stored.sections ?? null));
            sessionStorage.setItem("policy_caps", JSON.stringify(stored.caps ?? null));
        } else {
            sessionStorage.removeItem("policy_sections");
            sessionStorage.removeItem("policy_caps");
        }
    } catch {
        // noop
    }

    // Registrar en la bitácora de Alianza Médica (no bloqueante)
    registrarAuditoria("LOGIN", `Acceso exitoso - Rol: ${currentUserRole}`, currentUser, currentUserRole);
    
    return true;
}

/**
 * Limpia la sesión y audita la salida.
 */
export async function cerrarSesion() {
    // No bloqueamos el cierre de sesión por red/auditoría
    registrarAuditoria("LOGOUT", `Sesión finalizada por ${currentUser}`, currentUser, currentUserRole);
    currentUser = "";
    currentUserRole = "";
    try {
        sessionStorage.removeItem("currentUser");
        sessionStorage.removeItem("currentUserRole");
        sessionStorage.removeItem("policy_sections");
        sessionStorage.removeItem("policy_caps");
    } catch {
        // noop
    }
}

export function isCEO() { 
    return currentUserRole === "ceo"; 
}

export function isGerente() {
    return currentUserRole === ROLES.GERENTE;
}

export function isSupervisor() {
    return currentUserRole === ROLES.SUPERVISOR;
}

export function isRecepcionista() {
    return currentUserRole === ROLES.RECEPCIONISTA;
}

export function isInvitado() {
    return currentUserRole === ROLES.INVITADO;
}

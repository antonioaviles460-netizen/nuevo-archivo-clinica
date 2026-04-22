import { db } from './firebase-config.js';
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const LOCAL_KEY = "alianza_auditoria_local_v1";
const LOCAL_MAX = 200;
const FIRESTORE_TIMEOUT_MS = 2500;

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))
    ]);
}

function getSesion() {
    try {
        return {
            usuario: sessionStorage.getItem("currentUser") || "",
            rol: sessionStorage.getItem("currentUserRole") || ""
        };
    } catch {
        return { usuario: "", rol: "" };
    }
}

function pushLocal(entry) {
    try {
        const raw = localStorage.getItem(LOCAL_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        arr.unshift(entry);
        localStorage.setItem(LOCAL_KEY, JSON.stringify(arr.slice(0, LOCAL_MAX)));
    } catch {
        // noop
    }
}

export function leerAuditoriaLocal() {
    try {
        const raw = localStorage.getItem(LOCAL_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch {
        return [];
    }
}

/**
 * Registra un evento de auditoría en Firestore (y fallback a localStorage si falla).
 */
export async function registrarAuditoria(accion, detalles, usuario = null, rol = null) {
    const ses = getSesion();
    const u = (usuario || ses.usuario || "Desconocido").toString();
    const r = (rol || ses.rol || "").toString();

    const entry = {
        usuario: u,
        rol: r,
        accion: (accion || "").toString(),
        detalles: (detalles || "").toString(),
        fecha_hora: new Date().toISOString()
    };

    try {
        await withTimeout(addDoc(collection(db, "auditoria"), {
            usuario: u,
            rol: r,
            accion: entry.accion,
            detalles: entry.detalles,
            fecha_hora: serverTimestamp()
        }), FIRESTORE_TIMEOUT_MS);
    } catch (err) {
        console.warn("Auditoría (fallback local):", err);
        pushLocal(entry);
    }
}

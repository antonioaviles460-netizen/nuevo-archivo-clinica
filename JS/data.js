import { db, storage } from './firebase-config.js';
import { collection, getDocs, getDoc, addDoc, updateDoc, deleteDoc, doc, query, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";
import { currentUser, isCEO } from './auth.js';
import { mostrarToast, formatFecha, PRECIOS_MAP } from './utils.js';
import { registrarAuditoria, leerAuditoriaLocal } from './audit.js';
import { ensureSeedUsers, listUsers, upsertUser, deleteUser, getUser } from "./user-store.js";

export let datosOriginales = [];
export let datosFiltrados = [];
export let currentSection = "ops";
export let isLoading = false;

const FIRESTORE_TIMEOUT_MS = 4500;

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Tiempo de espera agotado")), ms))
    ]);
}

export function filtrarDatos(term = "", status = "") {
    const t = (term || "").toString().toLowerCase().trim();
    const s = (status || "").toString().toLowerCase().trim();

    datosFiltrados = datosOriginales.filter(item => {
        const matchSearch = !t || Object.values(item).some(v => String(v).toLowerCase().includes(t));
        const matchStatus = !s || String(item.estado || "").toLowerCase() === s;
        return matchSearch && matchStatus;
    });

    return datosFiltrados;
}

export async function cargarDatos(section) {
    currentSection = section;
    isLoading = true;
    try {
        switch (section) {
            case "ops": await cargarOperaciones(); break;
            case "pac": await cargarPacientes(); break;
            case "fin": await cargarFinanzas(); break;
            case "usr": await cargarUsuarios(); break;
            case "rep": await cargarReportes(); break;
            case "log": await cargarAuditoria(); break;
            case "cfg": await cargarConfiguracion(); break;
            default: datosOriginales = []; datosFiltrados = []; break;
        }
    } catch (err) {
        console.error(err);
        mostrarToast("Error al cargar datos: " + err.message, "error");
        datosOriginales = [];
        datosFiltrados = [];
    } finally {
        isLoading = false;
    }
}

async function cargarOperaciones() {
    const q = query(collection(db, "consultas"), orderBy("created_at", "desc"));
    const snapshot = await withTimeout(getDocs(q), FIRESTORE_TIMEOUT_MS);
    datosOriginales = snapshot.docs.map(d => ({
        id: d.id,
        paciente: d.data().paciente || "—",
        fecha: formatFecha(d.data().created_at),
        estado: d.data().estatus || "Pendiente",
        estudio: d.data().estudio || "—"
    }));
    datosFiltrados = [...datosOriginales];
}

async function cargarPacientes() {
    const snapshot = await withTimeout(getDocs(collection(db, "consultas")), FIRESTORE_TIMEOUT_MS);
    const map = new Map();
    snapshot.docs.forEach(d => {
        const c = d.data();
        if (!map.has(c.paciente)) {
            map.set(c.paciente, {
                id: d.id,
                nombre: c.paciente || "—",
                email: c.email || "No registrado",
                telefono: c.telefono || "No registrado",
                estado: c.estatus || "Activo"
            });
        }
    });
    datosOriginales = Array.from(map.values());
    datosFiltrados = [...datosOriginales];
}

async function cargarFinanzas() {
    const q = query(collection(db, "consultas"), orderBy("created_at", "desc"));
    const snapshot = await withTimeout(getDocs(q), FIRESTORE_TIMEOUT_MS);
    datosOriginales = snapshot.docs.map(d => ({
        id: d.id,
        concepto: d.data().estudio || "—",
        monto: PRECIOS_MAP[d.data().estudio] || 0,
        fecha: formatFecha(d.data().created_at),
        tipo: "ingreso"
    }));
    datosFiltrados = [...datosOriginales];
}

async function cargarUsuarios() {
    await ensureSeedUsers();
    const users = listUsers();
    datosOriginales = users.map(u => ({
        id: u.username,
        nombre: u.nombre || "—",
        rol: u.rol || "—",
        secciones: Array.isArray(u.sections) && u.sections.length ? u.sections.join(", ") : "Por rol",
        email: u.email || "—",
        estado: u.estado || "inactivo"
    }));
    datosFiltrados = [...datosOriginales];
}

async function cargarReportes() {
    const snapshot = await withTimeout(getDocs(collection(db, "consultas")), FIRESTORE_TIMEOUT_MS);
    const map = new Map();
    snapshot.docs.forEach(d => {
        const c = d.data();
        if (!map.has(c.estudio)) {
            map.set(c.estudio, {
                id: d.id,
                titulo: `Reporte — ${c.estudio}`,
                fecha: new Date().toLocaleDateString("es-MX"),
                tipo: "estudio",
                estado: "completado"
            });
        }
    });
    datosOriginales = Array.from(map.values());
    datosFiltrados = [...datosOriginales];
}

async function cargarAuditoria() {
    try {
        const q = query(collection(db, "auditoria"), orderBy("fecha_hora", "desc"), limit(100));
        const snapshot = await withTimeout(getDocs(q), FIRESTORE_TIMEOUT_MS);
        datosOriginales = snapshot.docs.map(d => ({
            id: d.id,
            usuario: d.data().usuario || "—",
            accion: d.data().accion || "—",
            detalles: d.data().detalles || "—",
            fecha: formatFecha(d.data().fecha_hora)
        }));
    } catch (err) {
        const local = leerAuditoriaLocal();
        datosOriginales = local.map((e, idx) => ({
            id: String(idx + 1),
            usuario: e.usuario || "—",
            accion: e.accion || "—",
            detalles: e.detalles || "—",
            fecha: formatFecha(e.fecha_hora)
        }));
    }
    datosFiltrados = [...datosOriginales];
}

async function cargarConfiguracion() {
    let config = {
        "Nombre Clínica": "Alianza Médica",
        "Teléfono": "+52 656 123 456",
        "Email": "info@alianza.com",
        "Dirección": "Av. 9, Ciudad",
        "Horario": "08:00 — 18:00"
    };
    try {
        const snap = await withTimeout(getDoc(doc(db, "configuracion", "general")), FIRESTORE_TIMEOUT_MS);
        if (snap.exists()) config = { ...config, ...snap.data() };
    } catch (e) {}
    datosOriginales = Object.entries(config).map(([k, v]) => ({ clave: k, valor: v }));
    datosFiltrados = [...datosOriginales];
}

export async function actualizarDocumento(coleccion, id, datos, mensajeOk) {
    try {
        if (coleccion === "usuarios") {
            if (!isCEO()) throw new Error("Solo el CEO puede administrar usuarios");
            await ensureSeedUsers();

            const current = getUser(id);
            if (current?.rol === "ceo") {
                if (typeof datos?.rol === "string" && datos.rol.toLowerCase() !== "ceo") {
                    throw new Error("No se puede cambiar el rol de un CEO");
                }
                if (typeof datos?.estado === "string" && datos.estado.toLowerCase() === "inactivo") {
                    throw new Error("No se puede desactivar un CEO");
                }
            }

            const patch = { ...datos };
            if (patch.password) {
                await upsertUser({ username: id, password: patch.password });
                delete patch.password;
            }
            await upsertUser({ username: id, ...patch });
        } else {
            await updateDoc(doc(db, coleccion, id), datos);
        }
        mostrarToast(mensajeOk, "success");
        await registrarAuditoria("UPDATE", `${currentUser} actualizó ${coleccion}/${id}`, currentUser);
        await cargarDatos(currentSection);
    } catch (err) {
        mostrarToast("Error al actualizar: " + err.message, "error");
    }
}

export async function eliminarDocumento(coleccion, id, mensajeOk) {
    try {
        if (coleccion === "usuarios") {
            if (!isCEO()) throw new Error("Solo el CEO puede administrar usuarios");
            await ensureSeedUsers();
            const current = getUser(id);
            if (current?.rol === "ceo") throw new Error("No se puede eliminar un CEO");
            deleteUser(id);
        } else {
            await deleteDoc(doc(db, coleccion, id));
        }
        mostrarToast(mensajeOk, "success");
        await registrarAuditoria("DELETE", `${currentUser} eliminó ${coleccion}/${id}`, currentUser);
        await cargarDatos(currentSection);
    } catch (err) {
        mostrarToast("Error al eliminar: " + err.message, "error");
    }
}

export async function subirPDF(idCita, file) {
    if (!file || file.type !== "application/pdf") throw new Error("PDF requerido");
    const filename = `resultados/${idCita}_${Date.now()}.pdf`;
    const storageRef = ref(storage, filename);
    await uploadBytes(storageRef, file);
    const url = await getDownloadURL(storageRef);
    await updateDoc(doc(db, "consultas", idCita), {
        enlace_pdf: url,
        estatus: "Resultado Listo"
    });
    await registrarAuditoria("SUBIDA_PDF", `${currentUser} subió resultado para cita ${idCita}`, currentUser);
    return url;
}

export async function sha256(str) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export function formatFecha(ts) {
    if (!ts) return "—";
    try {
        // Manejo robusto para Timestamp de Firebase o String/Date estándar
        const d = (ts && typeof ts.toDate === "function") ? ts.toDate() : new Date(ts);
        if (isNaN(d.getTime())) return "—"; // Fecha inválida
        return d.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return "—"; }
}

/**
 * Formatea números a moneda mexicana (MXN)
 */
export function formatCurrency(amount) {
    return new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN'
    }).format(amount || 0);
}

export function mostrarToast(mensaje, tipo = "info") {
    // Intentamos usar la función global definida en ui.js
    if (typeof window.mostrarToast === "function") {
        window.mostrarToast(mensaje, tipo);
    } else {
        console.log(`%c[${tipo.toUpperCase()}] ${mensaje}`, "color: blue; font-weight: bold;");
    }
}

export function labelCol(col) {
    const labels = {
        id: "ID", paciente: "Paciente", fecha: "Fecha", estudio: "Estudio",
        estado: "Estado", acciones: "Acciones", nombre: "Nombre",
        email: "Email", telefono: "Teléfono", concepto: "Concepto",
        monto: "Monto", tipo: "Tipo", rol: "Rol", titulo: "Título",
        usuario: "Usuario", accion: "Acción", detalles: "Detalles",
        clave: "Parámetro", valor: "Valor", fecha_hora: "Fecha/Hora",
        secciones: "Secciones"
    };
    return labels[col] || col;
}

export function badgeEstado(estado) {
    const span = document.createElement("span");
    const e = (estado || "").toLowerCase();
    span.textContent = e.charAt(0).toUpperCase() + e.slice(1);
    span.className = "badge rounded-pill";
    
    const colores = {
        "pendiente": "bg-warning text-dark", 
        "completado": "bg-success",
        "resultado listo": "bg-success", 
        "activo": "bg-success",
        "cancelado": "bg-danger", 
        "inactivo": "bg-secondary",
        "pago pendiente": "bg-info text-dark"
    };
    
    span.classList.add(colores[e] || "bg-secondary");
    return span;
}

export const PRECIOS_MAP = {
    "FibroSCAN": 2500, 
    "Espirometría": 1300, 
    "Densitometría ósea": 1400,
    "Electrocardiograma": 450, 
    "Panorámica dental": 300, 
    "Ultrasonido Promo": 500
};

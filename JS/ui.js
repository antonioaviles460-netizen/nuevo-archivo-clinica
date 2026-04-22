import { datosOriginales, datosFiltrados, currentSection, isLoading, cargarDatos, filtrarDatos, actualizarDocumento, eliminarDocumento, subirPDF } from './data.js';
import { currentUser, canAccessSection, getBasePolicy, getDefaultSection, getCapabilities, isCEO, isGerente } from './auth.js';
import { mostrarToast, labelCol, badgeEstado, formatFecha, PRECIOS_MAP } from './utils.js';
import { ensureSeedUsers, getUser } from "./user-store.js";

let idCitaActual = null;
let modalSubir = null;
let modalPermisos = null;
let usuarioPermisosActual = null;
let modoPermisos = "edit"; // edit | create
let _debounceTimer = null;
let _caps = null;

function debounce(fn, ms = 250) {
    return (...args) => {
        if (_debounceTimer) clearTimeout(_debounceTimer);
        _debounceTimer = setTimeout(() => fn(...args), ms);
    };
}

function aplicarJerarquiaEnMenu() {
    document.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
        const section = btn.dataset.section;
        const allowed = canAccessSection(section);
        btn.classList.toggle("d-none", !allowed);
    });

    const anyAdminVisible = ["fin", "usr", "rep", "log", "cfg"].some(s => canAccessSection(s));
    const lblAdmin = document.getElementById("lbl-admin");
    if (lblAdmin) lblAdmin.style.display = anyAdminVisible ? "block" : "none";
}

function toggleCreateUserButton(sectionOverride = null) {
    const btn = document.getElementById("createUserBtn");
    if (!btn) return;
    const s = (sectionOverride || currentSection || "").toString();
    btn.classList.toggle("d-none", !(s === "usr" && isCEO()));
}

function setDisabled(selector, disabled) {
    document.querySelectorAll(selector).forEach(el => {
        el.disabled = Boolean(disabled);
    });
}

export function initUI() {
    actualizarBadgeUsuario();
    _caps = getCapabilities();
    aplicarJerarquiaEnMenu();
    toggleCreateUserButton();

    document.getElementById("logoutBtn")?.addEventListener("click", () => window.cerrarSesion?.());
    document.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
        btn.addEventListener('click', () => {
            const section = btn.dataset.section;
            cambiarSeccion(section, btn);
        });
    });
    document.getElementById("filterBtn")?.addEventListener("click", () => aplicarFiltros());
    document.getElementById("filterStatus")?.addEventListener("change", () => aplicarFiltros());

    const searchEl = document.getElementById("searchInput");
    const aplicarDebounced = debounce(() => aplicarFiltros(), 250);
    searchEl?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") aplicarFiltros();
    });
    searchEl?.addEventListener("input", aplicarDebounced);

    document.getElementById("exportCsvBtn")?.addEventListener("click", () => exportarCSV());
    document.getElementById("exportPdfBtn")?.addEventListener("click", () => exportarPDF());
    document.getElementById("confirmarSubidaBtn")?.addEventListener("click", () => confirmarSubida());
    document.getElementById("guardarPermisosBtn")?.addEventListener("click", () => guardarPermisosUsuario());
    document.getElementById("createUserBtn")?.addEventListener("click", () => abrirCrearUsuario());

    document.getElementById("perm-sections-byrole")?.addEventListener("change", (e) => {
        const checked = Boolean(e?.target?.checked);
        setDisabled("#perm-sections input[type=checkbox]", checked);
    });
    document.getElementById("perm-caps-byrole")?.addEventListener("change", (e) => {
        const checked = Boolean(e?.target?.checked);
        setDisabled("#perm-caps input[type=checkbox]", checked);
    });

    const modalEl = document.getElementById("modalSubir");
    if (modalEl) modalSubir = new bootstrap.Modal(modalEl);
    const modalPermEl = document.getElementById("modalPermisos");
    if (modalPermEl) modalPermisos = new bootstrap.Modal(modalPermEl);
}

export async function cambiarSeccion(section, sourceBtn = null) {
    if (!canAccessSection(section)) {
        mostrarToast("Acceso denegado a esa sección", "warning");
        try {
            const fallback = getDefaultSection();
            history.replaceState(null, "", `#${fallback}`);
            if (fallback && fallback !== currentSection && canAccessSection(fallback)) {
                await cambiarSeccion(fallback);
            }
        } catch {}
        return;
    }

    const titulos = {
        ops: "Gestión de Operaciones", pac: "Gestión de Pacientes", fin: "Panel Financiero",
        usr: "Gestión de Usuarios", rep: "Reportes y Análisis", log: "Auditoría del Sistema",
        cfg: "Configuración"
    };
    document.getElementById("section-title").innerText = titulos[section] || "Panel";
    toggleCreateUserButton(section);

    // Marcar botón activo según la sección
    document.querySelectorAll('.nav-btn[data-section]').forEach(b => b.classList.remove("active"));
    const btn = sourceBtn || document.querySelector(`.nav-btn[data-section="${section}"]`);
    btn?.classList.add("active");

    // En móvil: cerrar sidebar al seleccionar
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebar-overlay")?.classList.remove("active");
    document.body.style.overflow = "";

    // Llevar al usuario al inicio del contenido
    window.scrollTo({ top: 0, behavior: "smooth" });

    // Estado "cargando" inmediato para que no se vea en blanco si Firebase tarda
    try {
        if (location.hash !== `#${section}`) history.replaceState(null, "", `#${section}`);
    } catch {}
    renderizarTabla({ loading: true });

    await cargarDatos(section);
    renderizarTabla();
}

export function renderizarTabla(opts = {}) {
    const thead = document.getElementById("t-head");
    const tbody = document.getElementById("t-body");
    if (!thead || !tbody) return;

    const columnas = obtenerColumnas();
    thead.innerHTML = "";
    tbody.innerHTML = "";

    const headerRow = document.createElement("tr");
    columnas.forEach(col => {
        const th = document.createElement("th");
        th.textContent = labelCol(col);
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);

    const loading = Boolean(opts.loading || isLoading);
    if (loading) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = Math.max(1, columnas.length);
        td.textContent = "Cargando datos…";
        td.className = "text-center text-muted py-4";
        tr.appendChild(td);
        tbody.appendChild(tr);
        actualizarResumenTabla(0, 0, true);
        return;
    }

    if (!datosFiltrados.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = Math.max(1, columnas.length);
        td.textContent = "Sin registros.";
        td.className = "text-center text-muted py-4";
        tr.appendChild(td);
        tbody.appendChild(tr);
        actualizarResumenTabla(0, (datosOriginales || []).length, false);
        return;
    }

    datosFiltrados.forEach(item => {
        const tr = document.createElement("tr");
        columnas.forEach(col => {
            const td = document.createElement("td");
            if (col === "acciones") {
                crearBotonesAccion(item).forEach(btn => td.appendChild(btn));
            } else if (col === "monto") {
                td.textContent = `$${Number(item[col] || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;
            } else if (col === "estado") {
                td.appendChild(badgeEstado(item[col]));
            } else {
                td.textContent = item[col] != null ? String(item[col]) : "—";
            }
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });

    actualizarResumenTabla((datosFiltrados || []).length, (datosOriginales || []).length, false);
}

function obtenerColumnas() {
    const map = {
        ops: ["id", "paciente", "fecha", "estudio", "estado", "acciones"],
        pac: ["id", "nombre", "email", "telefono", "estado", "acciones"],
        fin: ["id", "concepto", "monto", "fecha", "tipo", "acciones"],
        usr: ["id", "nombre", "rol", "secciones", "estado", "acciones"],
        rep: ["id", "titulo", "fecha", "tipo", "estado", "acciones"],
        log: ["id", "usuario", "accion", "detalles", "fecha", "acciones"],
        cfg: ["clave", "valor", "acciones"]
    };
    return map[currentSection] || [];
}

function actualizarResumenTabla(visible, total, loading) {
    const header = document.querySelector(".data-card-header");
    if (!header) return;

    let el = document.getElementById("records-count");
    if (!el) {
        el = document.createElement("span");
        el.id = "records-count";
        el.className = "text-muted small ms-2";
        const title = header.querySelector("h5");
        if (title && title.parentElement === header) {
            title.appendChild(el);
        } else {
            header.appendChild(el);
        }
    }

    if (loading) {
        el.textContent = " • Cargando…";
        return;
    }

    if (!total && !visible) {
        el.textContent = "";
        return;
    }

    el.textContent = ` • Mostrando ${visible} de ${total}`;
}

function crearBotonesAccion(item) {
    const defs = {
        ops: [
            { icon: "bi-pencil", cls: "btn-info", title: "Editar", cap: "ops_edit", fn: () => editarOperacion(item.id) },
            { icon: "bi-upload", cls: "btn-warning", title: "Subir PDF", cap: "ops_upload_pdf", fn: () => abrirModalSubir(item.id, item.paciente) },
            { icon: "bi-trash", cls: "btn-danger", title: "Eliminar", cap: "ops_delete", fn: () => eliminarOperacion(item.id) }
        ],
        pac: [
            { icon: "bi-pencil", cls: "btn-info", title: "Editar", cap: "pac_edit", fn: () => editarPaciente(item.id) },
            { icon: "bi-journal-text", cls: "btn-primary", title: "Historial", cap: "pac_view_historial", fn: () => verHistorial(item.id) },
            { icon: "bi-trash", cls: "btn-danger", title: "Eliminar", cap: "pac_delete", fn: () => eliminarPaciente(item.id) }
        ],
        usr: [
            { icon: "bi-shield-lock", cls: "btn-primary", title: "Permisos", cap: "usr_manage", fn: () => abrirPermisosUsuario(item.id) },
            { icon: "bi-key", cls: "btn-warning", title: "Contraseña", cap: "usr_manage", fn: () => resetearPassword(item.id) },
            { icon: "bi-person-x", cls: "btn-danger", title: "Desactivar", cap: "usr_manage", fn: () => desactivarUsuario(item.id) }
        ],
        cfg: [
            { icon: "bi-pencil", cls: "btn-info", title: "Editar", cap: "cfg_manage", fn: () => editarConfiguracion(item.clave, item.valor) }
        ]
    };
    const acciones = defs[currentSection] || [{ icon: "bi-eye", cls: "btn-secondary", title: "Ver", fn: () => verDetalles(item.id) }];
    const allowedAcciones = acciones.filter(a => !a.cap || (_caps && _caps[a.cap]));
    if (!allowedAcciones.length) {
        return [
            {
                icon: "bi-eye",
                cls: "btn-secondary",
                title: "Ver",
                fn: () => verDetalles(item.id)
            }
        ].map(a => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `btn btn-sm ${a.cls} me-1`;
            btn.title = a.title;
            btn.innerHTML = `<i class="bi ${a.icon}"></i>`;
            btn.addEventListener("click", a.fn);
            return btn;
        });
    }

    return allowedAcciones.map(a => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `btn btn-sm ${a.cls} me-1`;
        btn.title = a.title;
        btn.innerHTML = `<i class="bi ${a.icon}"></i>`;
        btn.addEventListener("click", a.fn);
        return btn;
    });
}

export async function cargarMetricasCEO() {
    if (!(isCEO() || isGerente())) return;
    try {
        const { db } = await import('./firebase-config.js');
        const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
        const snapshot = await getDocs(collection(db, "consultas"));
        const consultas = snapshot.docs.map(d => d.data());
        const ingresos = consultas.reduce((s, c) => s + (PRECIOS_MAP[c.estudio] || 0), 0);
        const completadas = consultas.filter(c => c.estatus === "Resultado Listo").length;
        const pacientes = new Set(consultas.map(c => c.paciente)).size;
        const pendientes = consultas.filter(c => c.estatus === "Pendiente").length;
        document.getElementById("m-ingresos").innerText = `$${ingresos.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;
        document.getElementById("m-citas").innerText = completadas;
        document.getElementById("m-pacientes").innerText = pacientes;
        document.getElementById("m-pendientes").innerText = pendientes;
        document.getElementById("ceo-metrics").classList.remove("d-none");
    } catch (err) {
        console.error(err);
    }
}

export function aplicarFiltros() {
    const term = (document.getElementById("searchInput")?.value || "").toLowerCase();
    const status = (document.getElementById("filterStatus")?.value || "").toLowerCase();
    filtrarDatos(term, status);
    renderizarTabla();
}

function exportarCSV() {
    const cols = (obtenerColumnas() || []).filter(c => c !== "acciones");
    if (!cols.length) return mostrarToast("No hay columnas para exportar", "warning");
    if (isLoading) return mostrarToast("Espera a que termine la carga", "info");

    const esc = (v) => {
        const s = String(v ?? "");
        if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
        return s;
    };

    const header = cols.map(labelCol).map(esc).join(",");
    const rows = (datosFiltrados || []).map(item => cols.map(c => esc(item?.[c])).join(","));
    const bom = "\uFEFF"; // Excel-friendly UTF-8
    const csv = bom + [header, ...rows].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `alianza_${currentSection}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function exportarPDF() {
    const cols = (obtenerColumnas() || []).filter(c => c !== "acciones");
    if (!cols.length) return mostrarToast("No hay columnas para exportar", "warning");
    if (isLoading) return mostrarToast("Espera a que termine la carga", "info");

    const title = document.getElementById("section-title")?.innerText || "Reporte";
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;" }[c]));

    const head = cols.map(c => `<th>${esc(labelCol(c))}</th>`).join("");
    const body = (datosFiltrados || []).map(item => {
        const tds = cols.map(c => `<td>${esc(item?.[c])}</td>`).join("");
        return `<tr>${tds}</tr>`;
    }).join("");

    const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;padding:24px;color:#0f172a}
h1{font-size:18px;margin:0 0 16px}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #e2e8f0;padding:8px;vertical-align:top}
th{background:#0b2b61;color:#fff;text-transform:uppercase;letter-spacing:.06em;font-size:11px}
@media print{body{padding:0}}
</style></head><body>
<h1>${esc(title)} — ${esc(new Date().toLocaleString("es-MX"))}</h1>
<table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}">Sin registros</td></tr>`}</tbody></table>
<script>window.onload=()=>{window.print();}</script>
</body></html>`;

    const w = window.open("", "_blank", "noopener,noreferrer");
    if (!w) return mostrarToast("Permite ventanas emergentes para exportar PDF", "warning");
    w.document.open();
    w.document.write(html);
    w.document.close();
}

function abrirModalSubir(id, paciente) {
    idCitaActual = id;
    document.getElementById("modal-paciente").innerText = paciente || "—";
    if (modalSubir) modalSubir.show();
}

async function confirmarSubida() {
    const fileInput = document.getElementById("fileInput");
    const file = fileInput?.files[0];
    if (!file) return mostrarToast("Selecciona un PDF", "warning");
    try {
        await subirPDF(idCitaActual, file);
        mostrarToast("PDF subido correctamente", "success");
        modalSubir.hide();
        cargarDatos(currentSection).then(() => renderizarTabla());
        cargarMetricasCEO();
    } catch (err) {
        mostrarToast(err.message, "error");
    }
}

// Funciones CRUD específicas
async function editarOperacion(id) {
    const nuevoEstado = prompt("Nuevo estado (Pendiente / Completado / Cancelado):");
    if (!nuevoEstado) return;
    await actualizarDocumento("consultas", id, { estatus: nuevoEstado }, "Estado actualizado");
}

async function eliminarOperacion(id) {
    if (!confirm("¿Eliminar esta operación?")) return;
    await eliminarDocumento("consultas", id, "Operación eliminada");
}

async function editarPaciente(id) {
    const nuevoNombre = prompt("Nuevo nombre del paciente:");
    if (!nuevoNombre) return;
    await actualizarDocumento("consultas", id, { paciente: nuevoNombre }, "Paciente actualizado");
}

async function eliminarPaciente(id) {
    if (!confirm("¿Eliminar este paciente? Se borrarán todas sus citas.")) return;
    await eliminarDocumento("consultas", id, "Paciente eliminado");
}

async function verHistorial(id) {
    const { db } = await import('./firebase-config.js');
    const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    const snap = await getDoc(doc(db, "consultas", id));
    if (!snap.exists()) return mostrarToast("Registro no encontrado", "error");
    const c = snap.data();
    alert(`📋 Historial\nEstudio: ${c.estudio}\nFecha: ${c.created_at?.toDate?.().toLocaleDateString() || "—"}\nEstado: ${c.estatus}`);
}

async function editarUsuario(id) {
    const nuevoRol = prompt("Nuevo rol (ceo / gerente / supervisor / recepcionista / invitado):");
    if (!nuevoRol) return;

    const nuevoEstado = prompt("Estado (activo / inactivo):", "activo");
    if (!nuevoEstado) return;

    const secciones = prompt("Secciones permitidas (coma). Ej: ops,pac,fin. Vacío = por rol.", "");

    const baseCaps = getBasePolicy(nuevoRol.trim().toLowerCase())?.caps || {};
    const keys = Object.keys(baseCaps);
    const ejemplo = keys.slice(0, 5).join(",");
    const capsRaw = prompt(
        `Permisos por acción (opcional).\n` +
        `Formato: clave=1 o clave=0, separado por comas.\n` +
        `Ej: ops_delete=1,pac_edit=0\n` +
        `Claves típicas: ${ejemplo}${keys.length > 5 ? ",..." : ""}\n` +
        `Vacío = por rol.`,
        ""
    );

    const payload = { rol: nuevoRol.trim().toLowerCase(), estado: nuevoEstado.trim().toLowerCase() };
    if (secciones != null && secciones.trim() !== "") payload.sections = secciones;
    if (capsRaw != null && capsRaw.trim() !== "") payload.caps = capsRaw;
    await actualizarDocumento("usuarios", id, payload, "Usuario actualizado");
}

async function abrirPermisosUsuario(id) {
    if (!modalPermisos) return mostrarToast("Modal de permisos no disponible", "error");
    await ensureSeedUsers();

    const u = getUser(id);
    if (!u) return mostrarToast("Usuario no encontrado", "error");
    modoPermisos = "edit";
    usuarioPermisosActual = u.username;

    document.getElementById("perm-username").value = u.username;
    document.getElementById("perm-nombre").value = u.nombre || "";
    document.getElementById("perm-rol").value = (u.rol || "invitado").toString();
    document.getElementById("perm-estado").value = (u.estado || "activo").toString();
    document.getElementById("perm-password").value = "";
    document.getElementById("perm-username").disabled = true;

    // Sections override (vacío = por rol)
    const secInputs = document.querySelectorAll("#perm-sections input[type=checkbox]");
    secInputs.forEach(i => (i.checked = false));
    const sectionsByRole = !Array.isArray(u.sections);
    const sectionsByRoleEl = document.getElementById("perm-sections-byrole");
    if (sectionsByRoleEl) sectionsByRoleEl.checked = sectionsByRole;
    setDisabled("#perm-sections input[type=checkbox]", sectionsByRole);
    if (Array.isArray(u.sections)) {
        secInputs.forEach(i => {
            if (u.sections.includes(i.value)) i.checked = true;
        });
    }

    // Caps override (vacío = por rol)
    const baseCaps = getBasePolicy(u.rol).caps || {};
    const capInputs = document.querySelectorAll("#perm-caps input[type=checkbox]");
    const capsByRole = !(u.caps && typeof u.caps === "object");
    const capsByRoleEl = document.getElementById("perm-caps-byrole");
    if (capsByRoleEl) capsByRoleEl.checked = capsByRole;
    setDisabled("#perm-caps input[type=checkbox]", capsByRole);
    capInputs.forEach(i => {
        const key = i.id.replace("cap-", "");
        if (!capsByRole && u.caps && typeof u.caps === "object" && key in u.caps) i.checked = Boolean(u.caps[key]);
        else i.checked = Boolean(baseCaps[key]);
    });

    // Si es CEO, deshabilitar cambios peligrosos
    const isCeoUser = (u.rol || "").toString() === "ceo";
    document.getElementById("perm-rol").disabled = isCeoUser;
    document.getElementById("perm-estado").disabled = isCeoUser;
    document.getElementById("perm-sections-byrole").disabled = isCeoUser;
    document.getElementById("perm-caps-byrole").disabled = isCeoUser;
    if (isCeoUser) {
        setDisabled("#perm-sections input[type=checkbox]", true);
        setDisabled("#perm-caps input[type=checkbox]", true);
    }

    modalPermisos.show();
}

async function abrirCrearUsuario() {
    if (!isCEO()) return mostrarToast("Solo el CEO puede crear usuarios", "warning");
    if (!modalPermisos) return mostrarToast("Modal de permisos no disponible", "error");
    await ensureSeedUsers();

    modoPermisos = "create";
    usuarioPermisosActual = null;

    document.getElementById("perm-username").value = "";
    document.getElementById("perm-nombre").value = "";
    document.getElementById("perm-rol").value = "invitado";
    document.getElementById("perm-estado").value = "activo";
    document.getElementById("perm-password").value = "";
    document.getElementById("perm-username").disabled = false;

    const sectionsByRoleEl = document.getElementById("perm-sections-byrole");
    if (sectionsByRoleEl) sectionsByRoleEl.checked = true;
    setDisabled("#perm-sections input[type=checkbox]", true);
    document.querySelectorAll("#perm-sections input[type=checkbox]").forEach(i => (i.checked = false));

    const capsByRoleEl = document.getElementById("perm-caps-byrole");
    if (capsByRoleEl) capsByRoleEl.checked = true;
    setDisabled("#perm-caps input[type=checkbox]", true);
    document.querySelectorAll("#perm-caps input[type=checkbox]").forEach(i => (i.checked = false));

    modalPermisos.show();
}

async function guardarPermisosUsuario() {
    const isCreate = modoPermisos === "create";
    const id = isCreate
        ? (document.getElementById("perm-username").value || "").trim().toLowerCase()
        : usuarioPermisosActual;

    if (!id) return mostrarToast("Usuario requerido", "warning");

    const nombre = document.getElementById("perm-nombre").value || "";
    const rol = document.getElementById("perm-rol").value;
    const estado = document.getElementById("perm-estado").value;
    const password = document.getElementById("perm-password").value || "";

    const sectionsByRole = Boolean(document.getElementById("perm-sections-byrole")?.checked);
    const sections = sectionsByRole
        ? null
        : Array.from(document.querySelectorAll("#perm-sections input[type=checkbox]"))
            .filter(i => i.checked)
            .map(i => i.value);

    const capsByRole = Boolean(document.getElementById("perm-caps-byrole")?.checked);
    const caps = capsByRole
        ? null
        : (() => {
            const obj = {};
            document.querySelectorAll("#perm-caps input[type=checkbox]").forEach(i => {
                const key = i.id.replace("cap-", "");
                obj[key] = Boolean(i.checked);
            });
            return obj;
        })();

    const payload = { nombre, rol, estado, sections, caps };

    if (password) {
        if (String(password).length < 6) return mostrarToast("Contraseña muy corta", "warning");
        payload.password = password;
    } else if (isCreate) {
        return mostrarToast("Contraseña requerida para crear usuario", "warning");
    }

    await actualizarDocumento("usuarios", id, payload, isCreate ? "Usuario creado" : "Permisos actualizados");
    modalPermisos?.hide();
    usuarioPermisosActual = null;
    modoPermisos = "edit";
}

async function resetearPassword(id) {
    const pwd = prompt("Nueva contraseña (mínimo 6 caracteres):");
    if (!pwd) return;
    if (String(pwd).length < 6) return mostrarToast("Contraseña muy corta", "warning");
    await actualizarDocumento("usuarios", id, { password: pwd }, "Contraseña actualizada");
}

async function desactivarUsuario(id) {
    if (!confirm("¿Desactivar este usuario?")) return;
    await actualizarDocumento("usuarios", id, { estado: "inactivo" }, "Usuario desactivado");
}

async function editarConfiguracion(clave, valorActual) {
    const nuevoValor = prompt(`Nuevo valor para "${clave}":`, valorActual);
    if (!nuevoValor || nuevoValor === valorActual) return;
    const { db } = await import('./firebase-config.js');
    const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    await updateDoc(doc(db, "configuracion", "general"), { [clave]: nuevoValor });
    mostrarToast("Configuración actualizada", "success");
    cargarDatos("cfg").then(() => renderizarTabla());
}

function verDetalles(id) {
    const item = datosOriginales.find(i => i.id === id);
    if (!item) return;
    alert(JSON.stringify(item, null, 2));
}

function actualizarBadgeUsuario() {
    const badge = document.getElementById("user-badge");
    if (badge) badge.innerHTML = `<i class="bi bi-person-circle me-1"></i>${currentUser}`;
}

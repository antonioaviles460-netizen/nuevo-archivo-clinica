import { autenticar, cerrarSesion, currentUser, canAccessSection, getDefaultSection, isCEO, isGerente } from './auth.js';
import { initUI, cambiarSeccion, cargarMetricasCEO } from './ui.js';

// Centralizamos la lógica de entrada al sistema
async function inicializarApp() {
    document.getElementById("login-error").style.display = "none";
    document.getElementById("login-screen").style.display = "none";
    document.getElementById("app").style.display = "flex";
    document.getElementById("app").classList.add("visible");
    
    // Métricas (solo ejecutivos) y solo si la sección finanzas existe para el rol
    const showMetrics = (isCEO() || isGerente()) && canAccessSection("fin");
    if (showMetrics) {
        document.getElementById("ceo-metrics")?.classList.remove("d-none");
        await cargarMetricasCEO();
    } else {
        document.getElementById("ceo-metrics")?.classList.add("d-none");
    }

    // Identidad del usuario
    const userBadge = document.getElementById("user-badge");
    const userBadgeMobile = document.getElementById("user-badge-mobile");
    if (userBadge) userBadge.innerHTML = `<i class="bi bi-person-circle me-1"></i>${currentUser}`;
    if (userBadgeMobile) userBadgeMobile.innerText = currentUser;
    
    initUI();

    const requested = (location.hash || "").replace("#", "").trim();
    const fallback = getDefaultSection();
    const initialSection = requested && canAccessSection(requested) ? requested : fallback;
    await cambiarSeccion(initialSection);
}

// Exponer funciones al entorno global (window)
window.autenticar = async () => {
    const user = document.getElementById("user").value;
    const pass = document.getElementById("pass").value;
    
    // Bloquear botón para evitar múltiples clics
    const loginBtn = document.querySelector(".btn-login");
    loginBtn.disabled = true;

    try {
        await autenticar(user, pass);
        await inicializarApp();
    } catch (err) {
        console.error(err);
        const errorEl = document.getElementById("login-error");
        errorEl.style.display = "block";
        errorEl.innerText = err?.message || "Error al iniciar sesión. Revisa tu conexión o configuración.";
    } finally {
        loginBtn.disabled = false;
    }
};

window.cerrarSesion = async () => {
    if (!confirm("¿Estás seguro de que deseas salir del Master Panel?")) return;
    try {
        await cerrarSesion();
    } finally {
        window.location.reload(); // Es más seguro recargar para limpiar memoria/estados
    }
};

window.setSeccion = (section) => cambiarSeccion(section);

let _handlingHash = false;
window.addEventListener("hashchange", () => {
    if (_handlingHash) return;
    const section = (location.hash || "#ops").replace("#", "") || "ops";
    _handlingHash = true;
    Promise.resolve(window.setSeccion?.(section)).finally(() => {
        _handlingHash = false;
    });
});

// Lazy loading para funciones pesadas de UI
window.aplicarFiltros = async () => {
    const { aplicarFiltros } = await import('./ui.js');
    aplicarFiltros();
};

document.getElementById("login-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    window.autenticar?.();
});

// --- Manejo del Sidebar (Optimizado) ---
const elements = {
    mobileBtn: document.getElementById("mobile-menu-btn"),
    closeBtn: document.getElementById("closeSidebarBtn"),
    overlay: document.getElementById("sidebar-overlay"),
    sidebar: document.getElementById("sidebar")
};

const toggleSidebar = (isOpen) => {
    elements.sidebar?.classList.toggle("open", isOpen);
    elements.overlay?.classList.toggle("active", isOpen);
    document.body.style.overflow = isOpen ? "hidden" : "";
};

elements.mobileBtn?.addEventListener("click", () => toggleSidebar(true));
elements.closeBtn?.addEventListener("click", () => toggleSidebar(false));
elements.overlay?.addEventListener("click", () => toggleSidebar(false));

console.log("✅ Master Panel: Módulo principal listo");

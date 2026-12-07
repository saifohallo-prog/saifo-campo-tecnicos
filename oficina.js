// ============================================================================
// OFICINA — ingreso con usuario y contraseña + panel de seguimiento.
// Usa las funciones de app.js ($app, $titulo, escHtml, toast, ...) al ejecutarse.
// La contraseña la valida el Apps Script; aquí nunca se guarda, solo un token
// temporal (12 horas) que el servidor firma.
// ============================================================================

const LS_OFICINA = "saifo_oficina_sesion_v1";

const HOJAS_OFICINA = [
  { key: "INSTALACIONES", titulo: "Instalaciones", icono: "🔌", kpi: "Instalaciones" },
  { key: "RETIROS_BAJAS", titulo: "Retiros / bajas", icono: "🧰", kpi: "Retiros / bajas" },
  { key: "SOPORTE", titulo: "Soporte", icono: "🛠️", kpi: "Soportes" },
  { key: "RECORRIDOS_VENTA", titulo: "Recorridos", icono: "🚶", kpi: "Recorridos" }
];

// Qué mostrar en cada tarjeta (título, subtítulo y etiquetas) según la hoja.
const TARJETAS_OFICINA = {
  INSTALACIONES: { titulo: ["N° de contrato", "Nombre del cliente"], chips: ["Código NAP", "Puerto usado", "Plan contratado"] },
  RETIROS_BAJAS: { titulo: ["N° de contrato", "Tipo"], chips: ["Motivo de baja", "Código NAP", "Equipos retirados"] },
  SOPORTE: { titulo: ["N° de contrato", "Tipo de falla reportada"], chips: ["Causa encontrada", "Resuelto en sitio", "Código NAP"] },
  RECORRIDOS_VENTA: { titulo: ["Nombre del prospecto / referido", "Dirección / sector"], chips: ["Resultado", "Celular", "Próximo contacto"] }
};

const oficina = { sesion: null, datos: null, tab: "resumen", periodo: "7", tecnico: "", buscar: "", mostrar: 60 };

// ---------------------------------------------------------------- Sesión

function leerSesionOficina() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_OFICINA) || "null");
    if (s && s.token && s.exp > Date.now()) return s;
  } catch (e) {}
  return null;
}

function guardarSesionOficina(r) {
  oficina.sesion = { token: r.token, usuario: r.usuario, nombre: r.nombre, exp: r.exp };
  try { localStorage.setItem(LS_OFICINA, JSON.stringify(oficina.sesion)); } catch (e) {}
}

function cerrarSesionOficina() {
  oficina.sesion = null;
  oficina.datos = null;
  try { localStorage.removeItem(LS_OFICINA); } catch (e) {}
}

async function llamarOficina(body) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" }, // sin preflight, igual que los registros
    body: JSON.stringify(body)
  });
  return res.json();
}

// ---------------------------------------------------------------- Navegación

function irAOficina() {
  $btnAtras.hidden = false;
  $titulo.textContent = "🏢 Oficina";
  $app.classList.add("wide");
  formularioSucio = false;
  oficina.sesion = leerSesionOficina();
  if (oficina.sesion) cargarPanelOficina(); else renderLoginOficina();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- Login

function renderLoginOficina(aviso) {
  $app.innerHTML = `
    <div class="of-login">
      <div class="form-header"><span class="icono">🏢</span><h2>Ingreso a Oficina</h2></div>
      <p class="mini of-intro">Solo para el personal de oficina. Aquí se ve y se da seguimiento a lo que registran los técnicos en campo.</p>
      <form id="formLogin">
        <div class="campo">
          <label for="ofUsuario">Usuario</label>
          <input id="ofUsuario" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false">
        </div>
        <div class="campo">
          <label for="ofClave">Contraseña</label>
          <input id="ofClave" name="password" type="password" autocomplete="current-password">
        </div>
        <p class="of-error" id="ofError" ${aviso ? "" : "hidden"}>${aviso ? escHtml(aviso) : ""}</p>
        <button type="submit" class="btn-enviar of-entrar" id="btnEntrar">Entrar</button>
      </form>
    </div>`;

  const $u = document.getElementById("ofUsuario");
  const $c = document.getElementById("ofClave");
  const $err = document.getElementById("ofError");
  const $btn = document.getElementById("btnEntrar");
  const error = msg => { $err.textContent = msg; $err.hidden = false; };
  setTimeout(() => $u.focus(), 50);

  document.getElementById("formLogin").addEventListener("submit", async e => {
    e.preventDefault();
    const usuario = $u.value.trim();
    const clave = $c.value;
    if (!usuario || !clave) { error("Escribe tu usuario y tu contraseña."); return; }
    if (!navigator.onLine) { error("Sin conexión. Para entrar a Oficina necesitas internet."); return; }
    $btn.disabled = true;
    $btn.textContent = "Verificando...";
    $err.hidden = true;
    try {
      const r = await llamarOficina({ accion: "login", usuario: usuario, clave: clave });
      if (r && r.ok) {
        guardarSesionOficina(r);
        cargarPanelOficina();
        return;
      }
      error((r && r.error) || "Usuario o contraseña incorrectos.");
    } catch (err) {
      error("No se pudo conectar con el servidor. Revisa tu internet e intenta de nuevo.");
    }
    $c.value = "";
    $btn.disabled = false;
    $btn.textContent = "Entrar";
  });
}

// ---------------------------------------------------------------- Carga de datos

async function cargarPanelOficina(silencioso) {
  if (!silencioso) $app.innerHTML = `<p class="of-cargando">Cargando los datos de la hoja de cálculo…</p>`;
  try {
    const r = await llamarOficina({ accion: "oficina_datos", token: oficina.sesion.token });
    if (r && r.ok) {
      oficina.datos = prepararDatosOficina(r);
      renderPanelOficina();
      return;
    }
    if (r && r.sesion) {
      cerrarSesionOficina();
      renderLoginOficina("Tu sesión terminó. Ingresa de nuevo.");
      return;
    }
    errorPanelOficina((r && r.error) || "No se pudieron leer los datos.");
  } catch (e) {
    errorPanelOficina("No se pudo conectar con el servidor. Revisa tu internet.");
  }
}

function errorPanelOficina(msg) {
  $app.innerHTML = `
    <div class="of-login">
      <p class="of-error">${escHtml(msg)}</p>
      <button class="btn-enviar" id="ofReintentar">Reintentar</button>
      <button class="of-salir-link" id="ofSalirErr">Cerrar sesión</button>
    </div>`;
  document.getElementById("ofReintentar").addEventListener("click", () => cargarPanelOficina());
  document.getElementById("ofSalirErr").addEventListener("click", () => { cerrarSesionOficina(); renderLoginOficina(); });
}

function aObjetos(h) {
  const headers = (h && h.headers) || [];
  return ((h && h.rows) || []).map(fila => {
    const o = {};
    headers.forEach((k, i) => { if (k) o[k] = fila[i] == null ? "" : String(fila[i]); });
    return o;
  });
}

function prepararDatosOficina(r) {
  const hojas = {};
  const totales = {};
  HOJAS_OFICINA.forEach(h => {
    hojas[h.key] = aObjetos(r.hojas && r.hojas[h.key]);
    totales[h.key] = (r.hojas && r.hojas[h.key] && r.hojas[h.key].total) || 0;
  });
  return {
    hoy: r.hoy,
    ahora: r.ahora,
    nombre: r.nombre,
    sheetUrl: /^https:\/\/docs\.google\.com\/spreadsheets\//.test(r.sheetUrl || "") ? r.sheetUrl : "",
    gids: r.gids || {},
    hojas: hojas,
    totales: totales,
    materiales: aObjetos(r.materiales),
    totalMateriales: (r.materiales && r.materiales.total) || 0
  };
}

// ---------------------------------------------------------------- Utilidades de datos

function sumarDias(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1, d + n));
  return f.toISOString().slice(0, 10);
}

function tecnicoDe(reg) {
  return reg["Técnico"] || reg["Vendedor / técnico"] || reg["Técnico "] || "";
}

function dentroDelPeriodo(fecha) {
  if (oficina.periodo === "todo") return true;
  if (!fecha) return false;
  const desde = sumarDias(oficina.datos.hoy, -(Number(oficina.periodo) - 1));
  return fecha >= desde && fecha <= oficina.datos.hoy;
}

function filtrar(lista) {
  return lista.filter(r => dentroDelPeriodo(r["Fecha"]) && (!oficina.tecnico || tecnicoDe(r) === oficina.tecnico));
}

function coincideBusqueda(reg) {
  const q = oficina.buscar.trim().toLowerCase();
  if (!q) return true;
  return Object.keys(reg).some(k => String(reg[k]).toLowerCase().indexOf(q) !== -1);
}

function listaTecnicos() {
  const set = new Set();
  HOJAS_OFICINA.forEach(h => oficina.datos.hojas[h.key].forEach(r => { const t = tecnicoDe(r); if (t) set.add(t); }));
  oficina.datos.materiales.forEach(r => { if (r["Técnico"]) set.add(r["Técnico"]); });
  return Array.from(set).sort();
}

function formatoFecha(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + "/" + m[2] + "/" + m[1] : (iso || "");
}

function valorHtml(k, v) {
  const s = String(v);
  if (/^https:\/\/(drive|docs)\.google\.com\//.test(s)) {
    return `<a href="${escHtml(s)}" target="_blank" rel="noopener">Ver foto</a>`;
  }
  if (/GPS/.test(k) && /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(s)) {
    return `<a href="https://www.google.com/maps?q=${encodeURIComponent(s.replace(/\s+/g, ""))}" target="_blank" rel="noopener">${escHtml(s)} (ver mapa)</a>`;
  }
  if (k === "Celular" && /^[0-9+\s-]{7,}$/.test(s)) {
    return `<a href="tel:${escHtml(s.replace(/[^0-9+]/g, ""))}">${escHtml(s)}</a>`;
  }
  return escHtml(s);
}

function numero(n) {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

// ---------------------------------------------------------------- Panel

function renderPanelOficina() {
  const d = oficina.datos;
  const tecnicos = listaTecnicos();
  if (oficina.tecnico && tecnicos.indexOf(oficina.tecnico) === -1) oficina.tecnico = "";

  $app.innerHTML = `
    <div class="of-top">
      <div class="of-saludo">
        <strong>Hola, ${escHtml(d.nombre || oficina.sesion.usuario)}</strong>
        <span class="mini">Datos al ${escHtml(formatoFecha(d.hoy))} ${escHtml(d.ahora || "")}</span>
      </div>
      <div class="of-acciones">
        ${d.sheetUrl ? `<a class="btn-hoja" href="${escHtml(d.sheetUrl)}" target="_blank" rel="noopener">📊 Abrir hoja de cálculo</a>` : ""}
        <button class="btn-sec" id="ofActualizar">↻ Actualizar</button>
        <button class="btn-sec" id="ofSalir">Salir</button>
      </div>
    </div>

    <div class="of-filtros">
      <label>Período
        <select id="ofPeriodo">
          <option value="1">Hoy</option>
          <option value="7">Últimos 7 días</option>
          <option value="30">Últimos 30 días</option>
          <option value="todo">Todo lo cargado</option>
        </select>
      </label>
      <label>Técnico
        <select id="ofTecnico">
          <option value="">Todos</option>
          ${tecnicos.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join("")}
        </select>
      </label>
      <label class="of-buscar">Buscar
        <input type="text" id="ofBuscar" placeholder="Contrato, cliente, NAP, celular...">
      </label>
    </div>

    <div class="of-kpis" id="ofKpis"></div>
    <div class="of-tabs" id="ofTabs"></div>
    <div id="ofContenido"></div>
  `;

  document.getElementById("ofPeriodo").value = oficina.periodo;
  document.getElementById("ofTecnico").value = oficina.tecnico;
  document.getElementById("ofBuscar").value = oficina.buscar;

  document.getElementById("ofPeriodo").addEventListener("change", e => { oficina.periodo = e.target.value; oficina.mostrar = 60; pintarContenidoOficina(); });
  document.getElementById("ofTecnico").addEventListener("change", e => { oficina.tecnico = e.target.value; oficina.mostrar = 60; pintarContenidoOficina(); });
  document.getElementById("ofBuscar").addEventListener("input", e => { oficina.buscar = e.target.value; oficina.mostrar = 60; pintarContenidoOficina(); });
  document.getElementById("ofActualizar").addEventListener("click", () => cargarPanelOficina());
  document.getElementById("ofSalir").addEventListener("click", () => { cerrarSesionOficina(); irAHome(); });

  pintarContenidoOficina();
}

function pintarContenidoOficina() {
  pintarKpis();
  pintarTabs();
  const $c = document.getElementById("ofContenido");
  if (oficina.tab === "resumen") $c.innerHTML = vistaResumen();
  else if (oficina.tab === "MATERIALES") $c.innerHTML = vistaMateriales();
  else $c.innerHTML = vistaHoja(oficina.tab);
  enlazarContenido();
}

function pintarKpis() {
  const d = oficina.datos;
  const inst = filtrar(d.hojas.INSTALACIONES).length;
  const ret = filtrar(d.hojas.RETIROS_BAJAS).length;
  const sop = filtrar(d.hojas.SOPORTE);
  const sinResolver = sop.filter(r => r["Resuelto en sitio"] === "No").length;
  const rec = filtrar(d.hojas.RECORRIDOS_VENTA);
  const interes = rec.filter(r => /seguimiento/i.test(r["Resultado"] || "")).length;
  const ventas = rec.filter(r => /^Venta/i.test(r["Resultado"] || "")).length;
  const tile = (n, t, sub, color) => `<div class="of-kpi ${color}"><span class="n">${n}</span><span class="t">${escHtml(t)}</span>${sub ? `<span class="s">${escHtml(sub)}</span>` : ""}</div>`;
  document.getElementById("ofKpis").innerHTML =
    tile(inst, "Instalaciones", "", "naranja") +
    tile(ret, "Retiros / bajas", "", "rojo") +
    tile(sop.length, "Soportes", sinResolver ? sinResolver + " sin resolver en sitio" : "todos resueltos", "ambar") +
    tile(rec.length, "Recorridos", ventas + (ventas === 1 ? " venta" : " ventas") + " · " + interes + " por seguir", "gris");
}

function pintarTabs() {
  const tabs = [{ key: "resumen", titulo: "Resumen", icono: "📋" }]
    .concat(HOJAS_OFICINA.map(h => ({ key: h.key, titulo: h.titulo, icono: h.icono })))
    .concat([{ key: "MATERIALES", titulo: "Materiales", icono: "📦" }]);
  const $t = document.getElementById("ofTabs");
  $t.innerHTML = tabs.map(t => `<button class="of-tab${oficina.tab === t.key ? " activa" : ""}" data-tab="${t.key}">${t.icono} ${escHtml(t.titulo)}</button>`).join("");
  $t.querySelectorAll(".of-tab").forEach(b => b.addEventListener("click", () => {
    oficina.tab = b.dataset.tab;
    oficina.mostrar = 60;
    pintarContenidoOficina();
  }));
}

function enlazarContenido() {
  const $c = document.getElementById("ofContenido");
  const mas = $c.querySelector("[data-mas]");
  if (mas) mas.addEventListener("click", () => { oficina.mostrar += 60; pintarContenidoOficina(); });
  const csvAgr = $c.querySelector("[data-csv='agregado']");
  if (csvAgr) csvAgr.addEventListener("click", () => descargarCsvMateriales(false));
  const csvDet = $c.querySelector("[data-csv='detalle']");
  if (csvDet) csvDet.addEventListener("click", () => descargarCsvMateriales(true));
}

// ---------------------------------------------------------------- Vista: Resumen

function consumoMateriales(lista) {
  const mapa = {};
  lista.forEach(r => {
    const k = r["Material"] || "(sin nombre)";
    const c = parseFloat(String(r["Cantidad"]).replace(",", ".")) || 0;
    mapa[k] = mapa[k] || { material: k, unidad: r["Unidad"] || "", total: 0, veces: 0 };
    mapa[k].total += c;
    mapa[k].veces += 1;
  });
  return Object.values(mapa).sort((a, b) => b.veces - a.veces || b.total - a.total);
}

function materialesFiltrados() {
  return oficina.datos.materiales.filter(r => dentroDelPeriodo(r["Fecha"]) && (!oficina.tecnico || r["Técnico"] === oficina.tecnico));
}

function vistaResumen() {
  const d = oficina.datos;

  // --- por técnico
  const porTec = {};
  HOJAS_OFICINA.forEach(h => {
    filtrar(d.hojas[h.key]).forEach(r => {
      const t = tecnicoDe(r) || "(sin técnico)";
      porTec[t] = porTec[t] || {};
      porTec[t][h.key] = (porTec[t][h.key] || 0) + 1;
    });
  });
  const nombres = Object.keys(porTec).sort();
  const tablaTec = nombres.length ? `
    <div class="of-tabla-wrap"><table class="of-tabla">
      <thead><tr><th>Técnico</th>${HOJAS_OFICINA.map(h => `<th>${escHtml(h.kpi)}</th>`).join("")}</tr></thead>
      <tbody>${nombres.map(t => `<tr><td>${escHtml(t)}</td>${HOJAS_OFICINA.map(h => `<td>${porTec[t][h.key] || 0}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div>` : `<p class="of-vacio">Sin registros en este período.</p>`;

  // --- seguimientos de ventas (próximo contacto vencido o dentro de 3 días)
  const limite = sumarDias(d.hoy, 3);
  const seguim = d.hojas.RECORRIDOS_VENTA
    .filter(r => /seguimiento/i.test(r["Resultado"] || "") && r["Próximo contacto"] && r["Próximo contacto"] <= limite && (!oficina.tecnico || tecnicoDe(r) === oficina.tecnico))
    .sort((a, b) => a["Próximo contacto"] < b["Próximo contacto"] ? -1 : 1)
    .slice(0, 15);
  const htmlSeguim = seguim.length ? seguim.map(r => {
    const vencido = r["Próximo contacto"] < d.hoy;
    return `<div class="of-item ${vencido ? "vencido" : ""}">
      <div><strong>${escHtml(r["Nombre del prospecto / referido"] || "(sin nombre)")}</strong>
        <span class="mini"> · ${escHtml(r["Dirección / sector"] || "")}</span></div>
      <div class="mini">${valorHtml("Celular", r["Celular"] || "")} · ${escHtml(r["Plan de interés"] || "sin plan")} · atiende ${escHtml(tecnicoDe(r))}</div>
      <div class="mini"><span class="chip ${vencido ? "rojo" : "ambar"}">${vencido ? "Vencido" : "Próximo"}: ${escHtml(formatoFecha(r["Próximo contacto"]))}</span></div>
    </div>`;
  }).join("") : `<p class="of-vacio">No hay seguimientos vencidos ni para los próximos 3 días.</p>`;

  // --- soportes sin resolver (últimos 30 días)
  const desde30 = sumarDias(d.hoy, -29);
  const sinRes = d.hojas.SOPORTE
    .filter(r => r["Resuelto en sitio"] === "No" && r["Fecha"] >= desde30 && (!oficina.tecnico || tecnicoDe(r) === oficina.tecnico))
    .slice(0, 10);
  const htmlSop = sinRes.length ? sinRes.map(r => `
    <div class="of-item">
      <div><strong>${escHtml(r["N° de contrato"] || "")}</strong> <span class="mini">· ${escHtml(formatoFecha(r["Fecha"]))} · ${escHtml(tecnicoDe(r))}</span></div>
      <div class="mini">${escHtml(r["Causa encontrada"] || r["Tipo de falla reportada"] || "")} · NAP ${escHtml(r["Código NAP"] || "—")}</div>
    </div>`).join("") : `<p class="of-vacio">Ningún soporte quedó sin resolver en los últimos 30 días.</p>`;

  // --- materiales más usados
  const cons = consumoMateriales(materialesFiltrados()).slice(0, 8);
  const maxVeces = cons.length ? cons[0].veces : 1;
  const htmlMat = cons.length ? cons.map(c => `
    <div class="of-barra"><span class="nom">${escHtml(c.material)}</span>
      <span class="bar"><i style="width:${Math.max(6, Math.round(c.veces / maxVeces * 100))}%"></i></span>
      <span class="val">${numero(c.total)} ${escHtml(c.unidad)}</span></div>`).join("")
    : `<p class="of-vacio">Aún no hay materiales registrados en este período.</p>`;

  return `
    <div class="of-grid">
      <section class="of-bloque"><h3>Por técnico</h3>${tablaTec}</section>
      <section class="of-bloque"><h3>Ventas por seguir</h3>${htmlSeguim}
        <p class="mini of-nota">Se listan los recorridos marcados “seguimiento” con fecha de próximo contacto vencida o en 3 días.</p></section>
      <section class="of-bloque"><h3>Soportes sin resolver</h3>${htmlSop}</section>
      <section class="of-bloque"><h3>Materiales más usados</h3>${htmlMat}</section>
    </div>`;
}

// ---------------------------------------------------------------- Vista: hoja (tarjetas)

function vistaHoja(key) {
  const d = oficina.datos;
  const def = HOJAS_OFICINA.find(h => h.key === key);
  const cfg = TARJETAS_OFICINA[key];
  const todos = filtrar(d.hojas[key]).filter(coincideBusqueda);
  const visibles = todos.slice(0, oficina.mostrar);
  const total = d.totales[key];
  const nota = total > d.hojas[key].length
    ? `<p class="mini of-nota">La hoja tiene ${total} registros; aquí se cargan los ${d.hojas[key].length} más recientes. Para el historial completo usa “Abrir hoja de cálculo”.</p>` : "";
  const gid = d.gids[key];
  const enlace = d.sheetUrl && gid != null
    ? `<a class="btn-sec of-enlace" href="${escHtml(d.sheetUrl.replace(/#.*$/, ""))}#gid=${encodeURIComponent(gid)}" target="_blank" rel="noopener">Abrir esta pestaña en la hoja ↗</a>` : "";

  const tarjetas = visibles.map(r => {
    const titulo = cfg.titulo.map(k => r[k]).filter(Boolean).join(" · ") || "(sin datos)";
    const chips = cfg.chips.map(k => r[k] ? `<span class="chip ${chipColor(k, r[k])}">${escHtml(r[k])}</span>` : "").join("");
    const detalle = Object.keys(r).filter(k => r[k] !== "").map(k => `<dt>${escHtml(k)}</dt><dd>${valorHtml(k, r[k])}</dd>`).join("");
    return `<article class="of-card">
      <div class="of-card-top"><strong>${escHtml(titulo)}</strong>
        <span class="mini">${escHtml(formatoFecha(r["Fecha"]))} ${escHtml(r["Hora"] || r["Hora de atención"] || "")}</span></div>
      <div class="mini">${escHtml(tecnicoDe(r))}</div>
      <div class="of-chips">${chips}</div>
      ${r["Materiales usados"] ? `<div class="mini of-mats">📦 ${escHtml(r["Materiales usados"])}</div>` : ""}
      <details><summary>Ver todos los datos</summary><dl class="of-dl">${detalle}</dl></details>
    </article>`;
  }).join("");

  return `
    <div class="of-cab-lista"><h3>${def.icono} ${escHtml(def.titulo)} <span class="mini">(${todos.length} en el filtro)</span></h3>${enlace}</div>
    ${nota}
    <div class="of-cards">${tarjetas || `<p class="of-vacio">Sin registros con estos filtros.</p>`}</div>
    ${todos.length > visibles.length ? `<button class="btn-sec of-mas" data-mas>Ver más (${todos.length - visibles.length} restantes)</button>` : ""}`;
}

function chipColor(k, v) {
  if (k === "Resuelto en sitio") return v === "No" ? "rojo" : "verde";
  if (k === "Resultado") return /^Venta/i.test(v) ? "verde" : (/seguimiento/i.test(v) ? "ambar" : "");
  return "";
}

// ---------------------------------------------------------------- Vista: materiales

function vistaMateriales() {
  const d = oficina.datos;
  const lista = materialesFiltrados();
  const cons = consumoMateriales(lista.filter(coincideBusqueda));
  const gid = d.gids.MATERIALES_USADOS;
  const enlace = d.sheetUrl && gid != null
    ? `<a class="btn-sec of-enlace" href="${escHtml(d.sheetUrl.replace(/#.*$/, ""))}#gid=${encodeURIComponent(gid)}" target="_blank" rel="noopener">Abrir pestaña MATERIALES_USADOS ↗</a>` : "";

  const tabla = cons.length ? `
    <div class="of-tabla-wrap"><table class="of-tabla">
      <thead><tr><th>Material</th><th>Total usado</th><th>Veces</th></tr></thead>
      <tbody>${cons.map(c => `<tr><td>${escHtml(c.material)}</td><td><strong>${numero(c.total)}</strong> ${escHtml(c.unidad)}</td><td>${c.veces}</td></tr>`).join("")}</tbody>
    </table></div>` : `<p class="of-vacio">Sin materiales registrados con estos filtros.</p>`;

  const detalle = lista.filter(coincideBusqueda).slice(0, oficina.mostrar);
  const filas = detalle.length ? `
    <div class="of-tabla-wrap"><table class="of-tabla of-chica">
      <thead><tr><th>Fecha</th><th>Tipo</th><th>Contrato</th><th>Técnico</th><th>Material</th><th>Cant.</th></tr></thead>
      <tbody>${detalle.map(r => `<tr>
        <td>${escHtml(formatoFecha(r["Fecha"]))}</td><td>${escHtml(r["Tipo de registro"] || "")}</td>
        <td>${escHtml(r["N° de contrato"] || "")}</td><td>${escHtml(r["Técnico"] || "")}</td>
        <td>${escHtml(r["Material"] || "")}</td><td>${escHtml(r["Cantidad"] || "")} ${escHtml(r["Unidad"] || "")}</td></tr>`).join("")}</tbody>
    </table></div>` : "";
  const totalFiltro = lista.filter(coincideBusqueda).length;
  const nota = d.totalMateriales > d.materiales.length
    ? `<p class="mini of-nota">La pestaña tiene ${d.totalMateriales} líneas; aquí se cargan las ${d.materiales.length} más recientes.</p>` : "";

  return `
    <div class="of-cab-lista"><h3>📦 Materiales usados (descarga de inventario)</h3>${enlace}</div>
    <p class="mini of-nota">Suma de lo que registraron los técnicos en Instalación y Soporte, según el período y técnico elegidos arriba.</p>
    ${nota}
    <section class="of-bloque">${tabla}
      <div class="of-botones-csv">
        <button class="btn-sec" data-csv="agregado">⬇ Descargar totales (CSV)</button>
        <button class="btn-sec" data-csv="detalle">⬇ Descargar detalle (CSV)</button>
      </div>
    </section>
    <h3 class="of-sub">Detalle por registro <span class="mini">(${totalFiltro})</span></h3>
    ${filas}
    ${totalFiltro > detalle.length ? `<button class="btn-sec of-mas" data-mas>Ver más (${totalFiltro - detalle.length} restantes)</button>` : ""}`;
}

// ---------------------------------------------------------------- CSV

function celdaCsv(v) {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; // evita fórmulas al abrir en Excel
  return '"' + s.replace(/"/g, '""') + '"';
}

function descargarCsvMateriales(detalle) {
  const lista = materialesFiltrados().filter(coincideBusqueda);
  let filas;
  if (detalle) {
    filas = [["Fecha", "Hora", "Tipo de registro", "Técnico", "N° de contrato", "Material", "Cantidad", "Unidad"]]
      .concat(lista.map(r => [r["Fecha"], r["Hora"], r["Tipo de registro"], r["Técnico"], r["N° de contrato"], r["Material"], r["Cantidad"], r["Unidad"]]));
  } else {
    filas = [["Material", "Unidad", "Cantidad total", "Veces usado"]]
      .concat(consumoMateriales(lista).map(c => [c.material, c.unidad, numero(c.total).replace(",", "."), c.veces]));
  }
  const csv = "\ufeff" + filas.map(f => f.map(celdaCsv).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "materiales_" + (detalle ? "detalle_" : "totales_") + oficina.datos.hoy + ".csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

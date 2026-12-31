// Control Total — Taller Carrillo · interfaz (tablet central)
let token = localStorage.getItem('taller_token') || '';
let yo = null;
let negocioNombre = 'Taller Carrillo';
async function cargarNegocio() {
  try {
    const r = await fetch('/api/publico').then((x) => x.json());
    if (r.negocio) negocioNombre = r.negocio;
  } catch (e) {}
  document.title = negocioNombre + ' · Control Total';
  const l = $('negocio-login'); if (l) l.textContent = negocioNombre.toUpperCase();
  const h = $('marca-negocio'); if (h) h.textContent = negocioNombre.toUpperCase();
}
// Si AHORA es fuera del horario de acceso, el movimiento es EMERGENCIA:
// pide el motivo (obligatorio). Devuelve {} o {emergencia_motivo} o null
// si la persona cancela.
async function motivoEmergenciaSiAplica() {
  try {
    const cfg = await api('/api/config/horario-acceso');
    if (cfg.en_ventana_ahora) return {};
    const m = prompt(`⏰ Fuera del horario de acceso (${cfg.inicio}–${cfg.fin}).\nEste movimiento se registra como EMERGENCIA.\nEscribe el motivo (obligatorio):`);
    if (m === null || !m.trim()) { toast('Movimiento cancelado: la emergencia necesita motivo.'); return null; }
    return { emergencia_motivo: m.trim() };
  } catch (e) { return {}; }
}
const chipEmergencia = (motivo, autorizo) => `<span class="chip rojo">EMERGENCIA</span> <span class="nota">motivo: ${esc(motivo || '—')} · autorizó/registró: ${esc(autorizo || '—')}</span>`;
const $ = (id) => document.getElementById(id);
const fmt = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaHora = (iso) => iso ? new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const ESTADOS = { recepcion: 'Recepción', diagnostico: 'Diagnóstico', cotizacion: 'Cotización', autorizacion: 'Autorización', reparacion: 'Reparación', listo: 'Listo', entregado: 'Entregado', cancelada: 'Cancelada' };

async function api(ruta, metodo = 'GET', body = null) {
  const r = await fetch(ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : null,
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || 'Error ' + r.status);
  return datos;
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('oculto');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('oculto'), 3400);
}
function falla(e) { toast(e.message); }

// ------------------------------- acceso ------------------------------------
async function arranque() {
  cargarNegocio();
  try {
    const est = await api('/api/auth/estado');
    // Acceso abierto (sin login): se entra directo como «Acceso libre».
    if (est.acceso_abierto) { yo = est.usuario || { username: 'Acceso libre', rol: 'admin', acceso_libre: true }; entrar(); return; }
    if (!est.hayUsuarios) { $('form-setup').classList.remove('oculto'); return; }
    if (est.autenticado) { yo = est.usuario; entrar(); return; }
    $('form-login').classList.remove('oculto');
  } catch (e) { $('acceso-error').textContent = e.message; }
}
async function hacerSetup() {
  try {
    const r = await api('/api/auth/setup', 'POST', { username: $('setup-usuario').value, password: $('setup-password').value });
    toast('Administrador creado. Ahora entra con tu usuario.');
    $('form-setup').classList.add('oculto'); $('form-login').classList.remove('oculto');
    $('login-usuario').value = r.username;
  } catch (e) { $('acceso-error').textContent = e.message; }
}
async function hacerLogin() {
  try {
    const r = await api('/api/auth/login', 'POST', { username: $('login-usuario').value, password: $('login-password').value });
    token = r.token; localStorage.setItem('taller_token', token);
    yo = { username: r.username, rol: r.rol }; entrar();
  } catch (e) { $('acceso-error').textContent = e.message; }
}
async function cerrarSesion() {
  try { await api('/api/auth/logout', 'POST', {}); } catch (e) {}
  token = ''; localStorage.removeItem('taller_token'); location.reload();
}
function entrar() {
  cargarNegocio();
  $('vista-acceso').classList.add('oculto');
  $('vista-app').classList.remove('oculto');
  if (yo.acceso_libre) {
    $('usuario-actual').textContent = 'Acceso libre (sin login)';
    $('btn-salir').classList.add('oculto');
  } else {
    $('usuario-actual').textContent = yo.username + (yo.rol === 'admin' ? ' (admin)' : '');
    $('btn-salir').classList.remove('oculto');
  }
  irA('tablero');
}

// ------------------ tablas con scroll propio (móvil) ------------------------
// Cada tabla queda envuelta en .tabla-scroll: si es más ancha que la pantalla,
// scrollea en horizontal dentro de su contenedor y nunca rompe la página.
function envolverTablas(raiz) {
  (raiz || document).querySelectorAll('table').forEach((t) => {
    if (!t.parentElement || t.parentElement.classList.contains('tabla-scroll')) return;
    const div = document.createElement('div');
    div.className = 'tabla-scroll';
    t.parentElement.insertBefore(div, t);
    div.appendChild(t);
  });
}
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    if (n.tagName === 'TABLE') envolverTablas(n.parentElement);
    else if (n.querySelector && n.querySelector('table')) envolverTablas(n);
  }
}).observe(document.body, { childList: true, subtree: true });

// ------------------------------- navegación ---------------------------------
let vistaActual = 'tablero';
function irA(vista) {
  vistaActual = vista;
  document.querySelectorAll('#menu button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
  // El módulo se despliega en el panel, justo debajo de la rejilla de íconos:
  // se regresa al inicio para que el contenido quede visible sin ir al fondo.
  window.scrollTo(0, 0);
  const vistas = {
    tablero: vistaTablero, pendientes: vistaPendientes, ordenes: vistaOrdenes, cotizaciones: vistaCotizaciones,
    cotrefacciones: vistaCotRefacciones, clientes: vistaClientes, modelos: vistaModelos, inventario: vistaInventario,
    precios: vistaPrecios, estaciones: vistaEstaciones,
    dinero: vistaDinero, cobros: vistaCobros, conciliacion: vistaConciliacion, bitacora: vistaBitacora,
    cierre: vistaCierre, camaras: vistaCamaras, reportes: vistaReportes, usuarios: vistaUsuarios,
  };
  (vistas[vista] || vistaTablero)().catch(falla);
}
document.querySelectorAll('#menu button').forEach((b) => b.addEventListener('click', () => irA(b.dataset.vista)));

function chipEstado(e) {
  const cls = e === 'entregado' ? 'verde' : e === 'cancelada' ? 'rojo' : e === 'listo' ? 'naranja' : '';
  return `<span class="chip ${cls}">${ESTADOS[e] || e}</span>`;
}
function chipSemaforo(s) {
  if (s === 'vencido') return '<span class="chip rojo"><span class="punto p-rojo"></span>Vencido</span>';
  if (s === 'por_vencer') return '<span class="chip amarillo"><span class="punto p-amarillo"></span>Por vencer</span>';
  if (s === 'saldada') return '<span class="chip verde"><span class="punto p-verde"></span>Saldada</span>';
  return '<span class="chip verde"><span class="punto p-verde"></span>Al corriente</span>';
}
async function fotoImg(fotoId) { return '/api/fotos/' + fotoId; }
// Las fotos van con token: se cargan como blob.
async function cargarFotos(contenedor) {
  contenedor.querySelectorAll('img[data-foto]').forEach(async (img) => {
    try {
      const r = await fetch('/api/fotos/' + img.dataset.foto, { headers: { Authorization: 'Bearer ' + token } });
      if (r.ok) img.src = URL.createObjectURL(await r.blob());
    } catch (e) {}
  });
}

// ------------------------------- tablero ------------------------------------
async function vistaTablero() {
  const t = await api('/api/tablero');
  $('contenido').innerHTML = `
    <h2>Tablero · ${esc(t.fecha)}</h2>
    <div class="tarjetas">
      <div class="tarjeta naranja"><div class="titulo">Carros en el taller ahora</div><div class="cifra">${t.en_taller_total}</div></div>
      <div class="tarjeta"><div class="titulo">Entraron hoy</div><div class="cifra">${t.entraron_hoy}</div></div>
      <div class="tarjeta"><div class="titulo">Salieron hoy</div><div class="cifra">${t.salieron_hoy}</div></div>
      <div class="tarjeta"><div class="titulo">Estancia promedio</div><div class="cifra">${t.estancia_promedio_horas} h</div></div>
      <div class="tarjeta verde"><div class="titulo">Ingresos del mes</div><div class="cifra">${fmt(t.ingresos_mes)}</div></div>
      <div class="tarjeta roja"><div class="titulo">Egresos del mes</div><div class="cifra">${fmt(t.egresos_mes)}</div></div>
      <div class="tarjeta amarilla"><div class="titulo">Total por cobrar</div><div class="cifra">${fmt(t.total_por_cobrar)}</div>
        <div class="nota"><span class="punto p-rojo"></span>${t.pagos_vencidos} vencidos · <span class="punto p-amarillo"></span>${t.pagos_por_vencer} por vencer</div></div>
      <div class="tarjeta"><div class="titulo">Refacciones bajo mínimo</div><div class="cifra">${t.inventario_bajo_minimo}</div></div>
    </div>
    <div class="panel"><h3>Órdenes por estado</h3>
      <div class="tarjetas">${Object.keys(ESTADOS).map((e) => `
        <div class="tarjeta"><div class="titulo">${ESTADOS[e]}</div><div class="cifra">${t.ordenes_por_estado[e] || 0}</div></div>`).join('')}
      </div>
    </div>
    <div class="panel"><h3>Ocupación por estación</h3>
      ${t.estaciones && t.estaciones.length ? `<div class="tarjetas">${t.estaciones.map((e) => `
        <div class="tarjeta ${e.ocupada ? 'naranja' : 'verde'}">
          <div class="titulo">${esc(e.nombre)}</div>
          ${e.camara && e.camara.url_snapshot ? `<img class="cam-estacion" data-camurl="${esc(e.camara.url_snapshot)}" alt="" onerror="this.remove()">` : ''}
          ${e.ocupada ? `<div><b>${esc(e.orden_actual.vehiculo_texto)}</b></div><div class="nota">Orden ${esc(e.orden_actual.folio)} · ${ESTADOS[e.orden_actual.estado] || e.orden_actual.estado}${e.orden_actual.mecanico_nombre ? ' · ' + esc(e.orden_actual.mecanico_nombre) : ''}</div>`
            : '<div class="cifra" style="font-size:1.2em">Libre</div>'}
        </div>`).join('')}</div>` : '<p class="nota">Sin estaciones registradas. Créalos en la vista «Estaciones».</p>'}
    </div>
    <div class="panel"><h3>Carros en el taller (bitácora abierta)</h3>
      ${t.en_taller.length ? `<table><tr><th>Vehículo</th><th>Cliente</th><th>Orden</th><th>Entró</th><th>Recibió</th></tr>
        ${t.en_taller.map((b) => `<tr><td>${esc(b.vehiculo_texto)}</td><td>${esc(b.cliente_nombre)}</td><td>${esc(b.orden_folio || '—')}</td><td>${fechaHora(b.entrada_at)}</td><td>${esc(b.recibe || '')}</td></tr>`).join('')}</table>`
      : '<p class="nota">No hay carros dentro ahora.</p>'}
    </div>`;
  document.querySelectorAll('img.cam-estacion').forEach((img) => {
    const u = img.dataset.camurl; if (!u) { img.remove(); return; }
    img.src = u + (u.includes('?') ? '&' : '?') + '_t=' + Date.now();
  });
}

// --------------------------- pagos pendientes --------------------------------
async function vistaPendientes() {
  const p = await api('/api/pagos-pendientes');
  $('contenido').innerHTML = `
    <h2><span class="punto p-rojo"></span>Pagos pendientes</h2>
    <div class="tarjetas">
      <div class="tarjeta roja"><div class="titulo">Total pendiente de cobro</div><div class="cifra">${fmt(p.total_pendiente)}</div></div>
      <div class="tarjeta roja"><div class="titulo">Vencidos</div><div class="cifra">${p.vencidos}</div></div>
      <div class="tarjeta amarilla"><div class="titulo">Por vencer (≤3 días)</div><div class="cifra">${p.por_vencer}</div></div>
      <div class="tarjeta verde"><div class="titulo">Al corriente</div><div class="cifra">${p.al_corriente}</div></div>
    </div>
    <div class="panel"><table>
      <tr><th></th><th>Cliente</th><th>Orden</th><th class="derecha">Total</th><th class="derecha">Pagado</th><th class="derecha">Saldo</th><th>Compromiso</th><th>Atraso</th><th></th></tr>
      ${p.cuentas.map((c) => `<tr>
        <td>${chipSemaforo(c.semaforo)}</td><td>${esc(c.cliente_nombre)}</td><td>${esc(c.orden_folio || ('Cuenta #' + c.id))}</td>
        <td class="derecha monto">${fmt(c.total)}</td><td class="derecha">${fmt(c.pagado)}</td><td class="derecha monto">${fmt(c.saldo)}</td>
        <td>${esc(c.fecha_compromiso || '—')}</td><td>${c.dias_atraso ? c.dias_atraso + ' día(s)' : '—'}</td>
        <td><button class="btn btn-chico btn-naranja" onclick="abonarCuenta(${c.id})">Abonar</button></td></tr>`).join('')}
      </table>${p.cuentas.length ? '' : '<p class="nota">Nada pendiente de cobro. </p>'}</div>`;
}
async function abonarCuenta(cuentaId) {
  const monto = prompt('Monto del abono ($):'); if (!monto) return;
  const metodo = prompt('Método: efectivo, tarjeta o transferencia', 'efectivo'); if (metodo === null) return;
  try {
    const r = await api(`/api/cuentas/${cuentaId}/abonos`, 'POST', { monto: parseFloat(monto), metodo });
    toast('Abono registrado. Saldo: ' + fmt(r.cuenta.saldo));
    irA(vistaActual);
  } catch (e) { falla(e); }
}

// ------------------------------- órdenes ------------------------------------
let cacheClientes = [], cacheVehiculos = [], cacheMecanicos = [], cacheInventario = [], cachePrecios = [], cacheEspecialidades = [], cacheEstaciones = [];
async function cargarCatalogos() {
  [cacheClientes, cacheVehiculos, cacheMecanicos, cacheInventario, cachePrecios, cacheEspecialidades, cacheEstaciones] = await Promise.all([
    api('/api/clientes'), api('/api/vehiculos'), api('/api/mecanicos'), api('/api/inventario'),
    api('/api/precios'), api('/api/especialidades'), api('/api/estaciones'),
  ]);
}
// Select «desde la lista de precios»: al elegir, llena descripción, precio,
// tipo y categoría del renglón.
const optsPrecios = () => cachePrecios.filter((p) => p.activo).map((p) => `<option value="${p.id}" data-desc="${esc(p.descripcion)}" data-precio="${p.precio}" data-tipo="${p.tipo}" data-cat="${esc(p.categoria || '')}">${p.tipo === 'refaccion' ? 'Refacción' : 'Mano de obra'} ${esc(p.descripcion)}${p.categoria ? ' · ' + esc(p.categoria) : ''} · ${fmt(p.precio)}</option>`).join('');
function aplicarPrecioLista(selId, campos) {
  const sel = $(selId); if (!sel || !sel.value) return;
  const op = sel.options[sel.selectedIndex];
  if (campos.desc) $(campos.desc).value = op.dataset.desc || '';
  if (campos.precio) $(campos.precio).value = op.dataset.precio || '';
  if (campos.tipo) $(campos.tipo).value = op.dataset.tipo || 'mano_obra';
  if (campos.cat) $(campos.cat).value = op.dataset.cat || '';
}
const optsEspecialidades = (sel = '') => cacheEspecialidades.map((e) => `<option value="${esc(e.nombre)}" ${e.nombre === sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('');
const opts = (arr, val, txt, sel = '') => arr.map((x) => `<option value="${x[val]}" ${String(x[val]) === String(sel) ? 'selected' : ''}>${esc(x[txt])}</option>`).join('');

async function vistaOrdenes() {
  await cargarCatalogos();
  const ordenes = await api('/api/ordenes');
  $('contenido').innerHTML = `
    <h2>Órdenes de trabajo</h2>
    <details class="formulario"><summary>+ Nueva orden (recepción)</summary>
      <div class="fila">
        <label>Cliente<select id="o-cliente" onchange="vehiculosDeCliente()">${opts(cacheClientes, 'id', 'nombre')}</select></label>
        <label>Vehículo<select id="o-vehiculo"></select></label>
        <label>Mecánico<select id="o-mecanico"><option value="">— sin asignar —</option>${cacheMecanicos.filter((m) => m.activo).map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></label>
      </div>
      <div class="fila">
        <label>Km de entrada<input id="o-km" type="number" min="0"></label>
        <label>Nivel de gasolina<input id="o-gas" placeholder="Ej. 1/2 tanque"></label>
        <label>Fecha compromiso<input id="o-compromiso" type="date"></label>
      </div>
      <label>Falla reportada<textarea id="o-falla" placeholder="Lo que dice el cliente…"></textarea></label>
      <button class="btn btn-naranja grande" onclick="crearOrden()">Recibir vehículo y crear orden</button>
    </details>
    <div class="panel"><table>
      <tr><th>Folio</th><th>Cliente</th><th>Vehículo</th><th>Mecánico</th><th>Estado</th><th>Hechos</th><th class="derecha">Total</th><th></th></tr>
      ${ordenes.map((o) => `<tr>
        <td><b>${esc(o.folio)}</b></td><td>${esc(o.cliente_nombre)}</td><td>${esc(o.vehiculo_texto)}</td>
        <td>${esc(o.mecanico_nombre || '—')}</td><td>${chipEstado(o.estado)}</td>
        <td>${o.avance.total ? `${o.avance.hechos}/${o.avance.total} hechos` : 'sin renglones'}</td>
        <td class="derecha monto">${fmt(o.total)}</td>
        <td><button class="btn btn-chico" onclick="abrirOrden(${o.id})">Abrir</button></td></tr>`).join('')}
    </table>${ordenes.length ? '' : '<p class="nota">Todavía no hay órdenes.</p>'}</div>`;
  vehiculosDeCliente();
}
function vehiculosDeCliente() {
  const cid = $('o-cliente') ? $('o-cliente').value : '';
  const lista = cacheVehiculos.filter((v) => String(v.cliente_id) === String(cid));
  $('o-vehiculo').innerHTML = lista.map((v) => `<option value="${v.id}">${esc(`${v.marca || ''} ${v.modelo || ''} ${v.anio || ''} · ${v.placas || 'sin placas'}`)}</option>`).join('');
}
async function crearOrden() {
  try {
    const body = {
      cliente_id: Number($('o-cliente').value), vehiculo_id: Number($('o-vehiculo').value),
      mecanico_id: $('o-mecanico').value ? Number($('o-mecanico').value) : null,
      km_entrada: $('o-km').value, nivel_gasolina: $('o-gas').value,
      fecha_compromiso: $('o-compromiso').value || null, falla_reportada: $('o-falla').value,
    };
    if (!body.vehiculo_id) { toast('Ese cliente no tiene vehículos registrados; regístralo primero en Clientes.'); return; }
    const em = await motivoEmergenciaSiAplica(); if (!em) return;
    Object.assign(body, em);
    const o = await api('/api/ordenes', 'POST', body);
    toast('Orden ' + o.folio + ' creada y entrada registrada en bitácora.');
    abrirOrden(o.id);
  } catch (e) { falla(e); }
}
async function abrirOrden(id) {
  await cargarCatalogos();
  const o = await api('/api/ordenes/' + id);
  const pct = o.avance.total ? Math.round((o.avance.hechos / o.avance.total) * 100) : 0;
  $('contenido').innerHTML = `
    <button class="btn btn-chico" onclick="irA('ordenes')">← Volver a órdenes</button>
    <h2>${esc(o.folio)} · ${esc(o.cliente_nombre)} · ${esc(o.vehiculo_texto)}</h2>
    <div class="panel">
      <div class="fila">
        <div><div class="titulo nota">Estado</div>${chipEstado(o.estado)}</div>
        <div><div class="titulo nota">Total de la orden</div><div class="cifra" style="font-size:1.6em">${fmt(o.total)}</div></div>
        <div><div class="titulo nota">Avance: hechos ${o.avance.hechos}/${o.avance.total} · no hechos ${o.avance.no_hechos} · sin marcar ${o.avance.sin_marcar}</div>
          <div class="progreso"><div style="width:${pct}%"></div></div></div>
      </div>
      <p><b>Falla reportada:</b> ${esc(o.falla_reportada || '—')}</p>
      <p><b>Diagnóstico:</b> ${esc(o.diagnostico || '—')}</p>
      <div class="fila">
        <label>Mecánico asignado<select id="od-mecanico"><option value="">— sin asignar —</option>${(o.mecanicos && o.mecanicos.length ? o.mecanicos : cacheMecanicos).map((m) => `<option value="${m.id}" ${o.mecanico_id === m.id ? 'selected' : ''}>${m.sugerido ? '(especialista) ' : ''}${esc(m.nombre)}${m.especialidad ? ' · ' + esc(m.especialidad) : ''}</option>`).join('')}</select></label>
        <label>Diagnóstico<input id="od-diagnostico" value="${esc(o.diagnostico || '')}"></label>
        <label>Fecha compromiso<input id="od-compromiso" type="date" value="${esc(o.fecha_compromiso || '')}"></label>
        <span class="no-crece"><button class="btn" onclick="guardarOrden(${o.id})">Guardar cambios</button></span>
      </div>
      ${o.tipo_predominante ? `<p class="nota">Tipo de trabajo predominante: <b>${esc(o.tipo_predominante)}</b> — los mecánicos de esa especialidad van primero.</p>` : ''}
      <div class="fila">
        <label>Estación asignada<select id="od-estacion"><option value="">— sin estación —</option>${cacheEstaciones.filter((e) => e.activa).map((e) => `<option value="${e.id}" ${o.estacion_id === e.id ? 'selected' : ''}>${esc(e.nombre)}${e.ocupada && e.orden_actual && e.orden_actual.orden_id !== o.id ? ' (ocupada por ' + esc(e.orden_actual.folio) + ')' : ''}</option>`).join('')}</select></label>
        <span class="no-crece"><button class="btn" onclick="cambiarEstacion(${o.id})">Cambiar estación</button></span>
        <span class="no-crece"><button class="btn btn-naranja" onclick="vistaDesglose('orden', ${o.id})">Desglose de trabajo</button></span>
      </div>
      ${o.camara_estacion ? `<div class="camara"><img data-camurl="${esc(o.camara_estacion.url_snapshot)}" class="cam-estacion" alt="" onerror="this.parentElement.remove()"><div class="pie"><span>Cámara de la estación: ${esc(o.camara_estacion.nombre)} (foto desde la tablet, red local)</span></div></div>` : ''}
      ${o.movimientos_estacion && o.movimientos_estacion.length ? `<p class="nota">Movimientos de estación: ${o.movimientos_estacion.map((m) => `${m.tipo === 'liberada' ? 'liberó' : m.tipo} ${esc(m.estacion_nombre || '')} · ${fechaHora(m.created_at)} · ${esc(m.usuario || '')}`).join(' · ')}</p>` : ''}
      <h3>Cambiar estado</h3>
      <div class="acciones">${Object.keys(ESTADOS).filter((e) => e !== o.estado).map((e) => `<button class="btn btn-chico ${e === 'entregado' ? 'btn-verde' : ''} ${e === 'cancelada' ? 'btn-rojo' : ''}" onclick="cambiarEstado(${o.id}, '${e}')">${ESTADOS[e]}</button>`).join('')}</div>
      ${o.estado !== 'entregado' && o.estado !== 'cancelada' ? '<p class="nota">Para pasar a «Listo» o «Entregado» todos los renglones deben estar marcados HECHO o NO HECHO.</p>' : ''}
    </div>
    <div class="panel"><h3>Renglones · ¿se hizo el trabajo?</h3>
      <table><tr><th>Tipo</th><th>Descripción</th><th class="derecha">Cant.</th><th class="derecha">Precio</th><th class="derecha">Importe</th><th>¿Hecho?</th><th></th></tr>
      ${o.renglones.map((r) => `<tr>
        <td>${r.tipo === 'refaccion' ? 'Refacción' : 'Mano de obra'}${r.categoria ? `<div class="nota">${esc(r.categoria)}</div>` : ''}</td><td>${esc(r.descripcion)}</td>
        <td class="derecha">${r.cantidad}</td><td class="derecha">${fmt(r.precio_unitario)}</td>
        <td class="derecha monto">${fmt(r.cantidad * r.precio_unitario)}</td>
        <td>${r.hecho === 1 ? `<span class="chip verde">HECHO</span><div class="nota">${esc(r.hecho_por || '')}${r.hecho_nota ? ' · ' + esc(r.hecho_nota) : ''}</div>`
          : r.hecho === 0 ? `<span class="chip rojo">NO HECHO</span><div class="nota">${esc(r.hecho_por || '')}${r.hecho_nota ? ' · ' + esc(r.hecho_nota) : ''}</div>`
          : '<span class="chip amarillo">Sin marcar</span>'}</td>
        <td><div class="acciones">
          <button class="btn btn-chico btn-verde" onclick="marcarHecho(${o.id}, ${r.id}, true)">Hecho</button>
          <button class="btn btn-chico btn-rojo" onclick="marcarHecho(${o.id}, ${r.id}, false)">No hecho</button>
          <button class="btn btn-chico" onclick="quitarRenglon(${o.id}, ${r.id})">Quitar</button></div></td></tr>`).join('')}
      </table>
      <div class="fila">
        <label>Desde la lista de precios<select id="r-lista" onchange="aplicarPrecioLista('r-lista', {desc:'r-desc', precio:'r-precio', tipo:'r-tipo', cat:'r-cat'})"><option value="">— elegir de la lista —</option>${optsPrecios()}</select></label>
        <label>Tipo<select id="r-tipo"><option value="mano_obra">Mano de obra</option><option value="refaccion">Refacción</option></select></label>
        <label>Tipo de trabajo / categoría<select id="r-cat"><option value="">— sin categoría —</option>${optsEspecialidades()}</select></label>
      </div>
      <div class="fila">
        <label>Descripción<input id="r-desc" placeholder="Ej. Cambio de balatas"></label>
        <label>Desde inventario<select id="r-inv"><option value="">— renglón libre —</option>${cacheInventario.map((i) => `<option value="${i.id}">${esc(i.nombre)} (hay ${i.existencia}) · ${fmt(i.precio)}</option>`).join('')}</select></label>
        <label>Cantidad<input id="r-cant" type="number" value="1" min="0.01" step="any"></label>
        <label>Precio unitario<input id="r-precio" type="number" min="0" step="any" placeholder="0.00"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="agregarRenglon(${o.id})">Agregar</button></span>
      </div>
    </div>
    <div class="panel"><h3>Fotos de recepción</h3>
      <div class="fotos" id="fotos-orden">${o.fotos.map((f) => `<img data-foto="${f.id}">`).join('')}</div>
      <label>Subir foto<input id="o-foto" type="file" accept="image/*" capture="environment"></label>
      <button class="btn" onclick="subirFotoOrden(${o.id})">Guardar foto</button>
    </div>
    <div class="panel"><h3>Pagos de esta orden</h3>
      ${o.pagos.length ? `<table><tr><th>Fecha</th><th>Concepto</th><th>Método</th><th class="derecha">Monto</th></tr>${o.pagos.map((p) => `<tr><td>${esc(p.fecha)}</td><td>${esc(p.concepto || '')}</td><td>${esc(p.metodo)}</td><td class="derecha">${fmt(p.monto)}</td></tr>`).join('')}</table>` : '<p class="nota">Sin pagos todavía.</p>'}
      ${o.cuenta ? `<p>Cuenta por cobrar: total ${fmt(o.cuenta.total)} · pagado ${fmt(o.cuenta.pagado)} · <b>saldo ${fmt(o.cuenta.saldo)}</b> ${chipSemaforo(o.cuenta.semaforo)}
        <button class="btn btn-chico btn-naranja" onclick="abonarCuenta(${o.cuenta.id}).then(()=>abrirOrden(${o.id}))">Abonar</button></p>` : ''}
      <div class="fila">
        <label>Anticipo $<input id="o-anticipo" type="number" min="0" step="any"></label>
        <label>Método<select id="o-anticipo-metodo"><option>efectivo</option><option>tarjeta</option><option>transferencia</option></select></label>
        <span class="no-crece"><button class="btn" onclick="registrarAnticipo(${o.id})">Registrar anticipo</button></span>
      </div>
      ${o.bitacora.length ? `<h3>Bitácora de este vehículo en esta orden</h3>${o.bitacora.map((b) => `<p>Entrada: ${fechaHora(b.entrada_at)} (recibió ${esc(b.recibe || '')}, km ${b.km_entrada ?? '—'}, gasolina ${esc(b.nivel_gasolina || '—')}) ${b.entrada_emergencia ? chipEmergencia(b.entrada_motivo, b.entrada_autorizo) : ''} ${b.salida_at ? `· Salida: ${fechaHora(b.salida_at)} (entregó ${esc(b.entrega || '')}) ${b.salida_emergencia ? chipEmergencia(b.salida_motivo, b.salida_autorizo) : ''}<br><b>Retiro:</b> ${esc(b.salida_explicacion || '—')} · autorizó: ${esc(b.salida_autorizo || '—')}${b.satisfaccion ? `<br>Satisfacción: ${esc(b.satisfaccion)}${b.satisfaccion_nota ? ' · ' + esc(b.satisfaccion_nota) : ''}${b.satisfaccion_omitida ? ' · foto omitida por admin: ' + esc(b.satisfaccion_motivo || '') : ''}` : ''}` : '· <b>Sigue dentro</b>'}</p>`).join('')}` : ''}
    </div>`;
  cargarFotos($('contenido'));
  document.querySelectorAll('img.cam-estacion').forEach((img) => { const u = img.dataset.camurl; if (u) img.src = u + (u.includes('?') ? '&' : '?') + '_t=' + Date.now(); });
}
async function cambiarEstacion(ordenId) {
  try {
    const v = $('od-estacion').value;
    await api(`/api/ordenes/${ordenId}/estacion`, 'POST', { estacion_id: v ? Number(v) : null });
    toast('Estación actualizada.'); abrirOrden(ordenId);
  } catch (e) { falla(e); }
}
async function guardarOrden(id) {
  try {
    await api('/api/ordenes/' + id, 'PUT', {
      mecanico_id: $('od-mecanico').value ? Number($('od-mecanico').value) : null,
      diagnostico: $('od-diagnostico').value, fecha_compromiso: $('od-compromiso').value || null,
    });
    toast('Orden guardada.'); abrirOrden(id);
  } catch (e) { falla(e); }
}
// Panel de LIBERACIÓN: para cerrar la salida/entrega se necesita la
// imagen de satisfacción (foto del cliente recibiendo su carro) o que un
// admin la omita con motivo. Devuelve el body listo para la API o null.
let liberacionResolver = null;
async function pedirLiberacion(titulo) {
  const cfg = await api('/api/config/horario-acceso').catch(() => null);
  const fuera = cfg && !cfg.en_ventana_ahora;
  return new Promise((resolve) => {
    liberacionResolver = resolve;
    let div = $('modal-liberacion');
    if (!div) { div = document.createElement('div'); div.id = 'modal-liberacion'; document.body.appendChild(div); }
    div.innerHTML = `<div class="modal-fondo"><div class="modal">
      <h3>${esc(titulo || 'Liberación del vehículo')}</h3>
      <p class="nota">La liberación exige la <b>imagen de satisfacción</b>: la foto del cliente recibiendo su carro.</p>
      <label>Foto de satisfacción (cámara de la tablet)<input id="lib-foto" type="file" accept="image/*" capture="environment"></label>
      <div class="fila">
        <label>Satisfacción del cliente<select id="lib-sat"><option value="satisfecho">Satisfecho</option><option value="normal">Normal</option><option value="inconforme">Inconforme</option></select></label>
        <label>Km de salida<input id="lib-km" type="number" min="0"></label>
      </div>
      <label>Nota (opcional)<input id="lib-nota" placeholder="Ej. el cliente revisó el carro y firmó de conformidad"></label>
      <label>Conformidad (texto, opcional)<input id="lib-conf"></label>
      <div class="aviso aviso-amarillo"><b>Retiro del vehículo:</b> toda salida exige explicación, aunque solo haya entrado a revisión.</div>
      <label>Explicación del retiro (OBLIGATORIA)<input id="lib-explicacion" placeholder="Ej. Trabajo terminado y entregado / Solo entró a revisión, se va sin reparación / El cliente no autorizó el trabajo"></label>
      <label>¿Quién autorizó el retiro?<input id="lib-autorizo" placeholder="Nombre (por defecto, tu usuario)"></label>
      ${yo && yo.rol === 'admin' ? `<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="lib-omitir" style="width:auto;min-height:0"> Soy admin y omito la foto</label>
      <label>Motivo de la omisión<input id="lib-motivo-omision" placeholder="Ej. el cliente no quiso foto"></label>` : ''}
      ${fuera ? `<div class="aviso aviso-rojo">⏰ Fuera del horario de acceso (${esc(cfg.inicio)}–${esc(cfg.fin)}): esta salida es una <b>EMERGENCIA</b>.</div>
      <label>Motivo de la emergencia (obligatorio)<input id="lib-emergencia" placeholder="Texto corto"></label>` : ''}
      <div class="acciones">
        <button class="btn btn-verde grande" onclick="confirmarLiberacion()">Liberar vehículo</button>
        <button class="btn grande" onclick="cancelarLiberacion()">Cancelar</button>
      </div>
    </div></div>`;
  });
}
async function confirmarLiberacion() {
  const f = $('lib-foto') && $('lib-foto').files[0];
  if (!$('lib-explicacion').value.trim()) { toast('La explicación del retiro es obligatoria, siempre.'); return; }
  const body = {
    satisfaccion: $('lib-sat').value, satisfaccion_nota: $('lib-nota').value,
    km_salida: $('lib-km').value, conformidad: $('lib-conf').value,
    explicacion_salida: $('lib-explicacion').value.trim(),
    retiro_autorizo: $('lib-autorizo').value.trim(),
  };
  if ($('lib-emergencia')) {
    if (!$('lib-emergencia').value.trim()) { toast('Escribe el motivo de la emergencia.'); return; }
    body.emergencia_motivo = $('lib-emergencia').value.trim();
  }
  if ($('lib-omitir') && $('lib-omitir').checked) {
    body.omitir_satisfaccion = true; body.satisfaccion_motivo = $('lib-motivo-omision').value;
    if (!body.satisfaccion_motivo.trim()) { toast('Escribe el motivo de la omisión de la foto.'); return; }
  } else if (f) {
    body.foto_satisfaccion_base64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
  } else {
    toast('Falta la foto de satisfacción (o marca la omisión de admin con motivo).'); return;
  }
  const div = $('modal-liberacion'); if (div) div.innerHTML = '';
  if (liberacionResolver) liberacionResolver(body);
}
function cancelarLiberacion() {
  const div = $('modal-liberacion'); if (div) div.innerHTML = '';
  if (liberacionResolver) liberacionResolver(null);
}
async function cambiarEstado(id, estado) {
  let body = { estado };
  if (estado === 'entregado') {
    body = await pedirLiberacion('Entrega del vehículo');
    if (!body) return;
    body.estado = 'entregado';
  }
  try {
    const o = await api(`/api/ordenes/${id}/estado`, 'PATCH', body);
    toast('Estado: ' + ESTADOS[o.estado]);
    abrirOrden(id);
  } catch (e) { falla(e); }
}
async function marcarHecho(ordenId, renglonId, hecho) {
  let nota = '';
  if (!hecho) { nota = prompt('¿Por qué no se hizo? (ej. el cliente no autorizó, quedó pendiente)') || ''; }
  try {
    await api(`/api/ordenes/${ordenId}/renglones/${renglonId}/hecho`, 'POST', { hecho, nota });
    abrirOrden(ordenId);
  } catch (e) { falla(e); }
}
async function agregarRenglon(ordenId) {
  try {
    await api(`/api/ordenes/${ordenId}/renglones`, 'POST', {
      tipo: $('r-tipo').value, descripcion: $('r-desc').value,
      cantidad: parseFloat($('r-cant').value) || 1,
      precio_unitario: $('r-precio').value === '' ? undefined : parseFloat($('r-precio').value),
      inventario_id: $('r-inv').value ? Number($('r-inv').value) : null,
      precio_id: $('r-lista').value ? Number($('r-lista').value) : null,
      categoria: $('r-cat').value,
    });
    abrirOrden(ordenId);
  } catch (e) { falla(e); }
}
async function quitarRenglon(ordenId, renglonId) {
  if (!confirm('¿Quitar este renglón? Si era de inventario, la existencia se regresa.')) return;
  try { await api(`/api/ordenes/${ordenId}/renglones/${renglonId}`, 'DELETE'); abrirOrden(ordenId); } catch (e) { falla(e); }
}
async function subirFotoOrden(ordenId) {
  const f = $('o-foto').files[0];
  if (!f) { toast('Elige una foto primero.'); return; }
  const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
  try { await api(`/api/ordenes/${ordenId}/fotos`, 'POST', { foto_base64: b64 }); toast('Foto guardada.'); abrirOrden(ordenId); } catch (e) { falla(e); }
}
async function registrarAnticipo(ordenId) {
  try {
    await api(`/api/ordenes/${ordenId}/anticipos`, 'POST', { monto: parseFloat($('o-anticipo').value) || 0, metodo: $('o-anticipo-metodo').value });
    toast('Anticipo registrado.'); abrirOrden(ordenId);
  } catch (e) { falla(e); }
}

// ---------------------------- cotizaciones ----------------------------------
async function vistaCotizaciones() {
  await cargarCatalogos();
  const lista = await api('/api/cotizaciones');
  $('contenido').innerHTML = `
    <h2>Cotizaciones</h2>
    <details class="formulario"><summary>+ Nueva cotización</summary>
      <div class="fila">
        <label>Cliente<select id="c-cliente" onchange="vehiculosDeClienteCot()">${opts(cacheClientes, 'id', 'nombre')}</select></label>
        <label>Vehículo<select id="c-vehiculo"></select></label>
        <label>Notas<input id="c-notas"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearCotizacion()">Crear</button></span>
      </div>
    </details>
    <div class="panel"><table>
      <tr><th>Folio</th><th>Cliente</th><th>Vehículo</th><th>Estado</th><th class="derecha">Total</th><th></th></tr>
      ${lista.map((c) => `<tr><td><b>${esc(c.folio)}</b></td><td>${esc(c.cliente_nombre)}</td><td>${esc(c.vehiculo_texto || '—')}</td>
        <td><span class="chip ${c.estado === 'aprobada' ? 'verde' : c.estado === 'rechazada' ? 'rojo' : c.estado === 'convertida' ? 'naranja' : ''}">${esc(c.estado)}</span></td>
        <td class="derecha monto">${fmt(c.total)}</td>
        <td><button class="btn btn-chico" onclick="abrirCotizacion(${c.id})">Abrir</button></td></tr>`).join('')}
    </table>${lista.length ? '' : '<p class="nota">Sin cotizaciones todavía.</p>'}</div>`;
  vehiculosDeClienteCot();
}
function vehiculosDeClienteCot() {
  if (!$('c-cliente')) return;
  const lista = cacheVehiculos.filter((v) => String(v.cliente_id) === String($('c-cliente').value));
  $('c-vehiculo').innerHTML = '<option value="">— sin vehículo —</option>' + lista.map((v) => `<option value="${v.id}">${esc(`${v.marca || ''} ${v.modelo || ''} ${v.anio || ''} · ${v.placas || 'sin placas'}`)}</option>`).join('');
}
async function crearCotizacion() {
  try {
    const c = await api('/api/cotizaciones', 'POST', { cliente_id: Number($('c-cliente').value), vehiculo_id: $('c-vehiculo').value ? Number($('c-vehiculo').value) : null, notas: $('c-notas').value });
    abrirCotizacion(c.id);
  } catch (e) { falla(e); }
}
async function abrirCotizacion(id) {
  await cargarCatalogos();
  const c = await api('/api/cotizaciones/' + id);
  $('contenido').innerHTML = `
    <button class="btn btn-chico" onclick="irA('cotizaciones')">← Volver</button>
    <h2>${esc(c.folio)} · ${esc(c.cliente_nombre)} · ${esc(c.vehiculo_texto || 'sin vehículo')}</h2>
    <div class="panel">
      <p>Estado: <span class="chip">${esc(c.estado)}</span> · Total: <b>${fmt(c.total)}</b></p>
      <div class="acciones">
        ${['borrador', 'enviada', 'aprobada', 'rechazada'].filter((e) => e !== c.estado).map((e) => `<button class="btn btn-chico" onclick="estadoCotizacion(${c.id}, '${e}')">Marcar ${e}</button>`).join('')}
        ${c.estado === 'aprobada' ? `<button class="btn btn-naranja" onclick="convertirCotizacion(${c.id})">Convertir en orden de trabajo</button>` : ''}
        <button class="btn" onclick="vistaDesglose('cotizacion', ${c.id})">Desglose de trabajo</button>
      </div>
      <table><tr><th>Tipo</th><th>Descripción</th><th class="derecha">Cant.</th><th class="derecha">Precio</th><th class="derecha">Importe</th><th></th></tr>
      ${c.renglones.map((r) => `<tr><td>${r.tipo === 'refaccion' ? 'Refacción' : 'Mano de obra'}</td><td>${esc(r.descripcion)}</td><td class="derecha">${r.cantidad}</td><td class="derecha">${fmt(r.precio_unitario)}</td><td class="derecha monto">${fmt(r.cantidad * r.precio_unitario)}</td><td><button class="btn btn-chico" onclick="quitarRenglonCot(${c.id}, ${r.id})">Quitar</button></td></tr>`).join('')}</table>
      <div class="fila">
        <label>Desde la lista de precios<select id="cr-lista" onchange="aplicarPrecioLista('cr-lista', {desc:'cr-desc', precio:'cr-precio', tipo:'cr-tipo', cat:'cr-cat'})"><option value="">— elegir de la lista —</option>${optsPrecios()}</select></label>
        <label>Tipo<select id="cr-tipo"><option value="mano_obra">Mano de obra</option><option value="refaccion">Refacción</option></select></label>
        <label>Tipo de trabajo / categoría<select id="cr-cat"><option value="">— sin categoría —</option>${optsEspecialidades()}</select></label>
      </div>
      <div class="fila">
        <label>Descripción<input id="cr-desc"></label>
        <label>Desde inventario<select id="cr-inv"><option value="">— libre —</option>${cacheInventario.map((i) => `<option value="${i.id}">${esc(i.nombre)} · ${fmt(i.precio)}</option>`).join('')}</select></label>
        <label>Cantidad<input id="cr-cant" type="number" value="1" min="0.01" step="any"></label>
        <label>Precio<input id="cr-precio" type="number" min="0" step="any"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="agregarRenglonCot(${c.id})">Agregar</button></span>
      </div>
    </div>`;
}
async function estadoCotizacion(id, estado) {
  try { await api(`/api/cotizaciones/${id}/estado`, 'PATCH', { estado }); abrirCotizacion(id); } catch (e) { falla(e); }
}
async function convertirCotizacion(id) {
  if (!confirm('¿Convertir esta cotización aprobada en orden de trabajo? Los renglones de inventario se descuentan.')) return;
  try {
    const em = await motivoEmergenciaSiAplica(); if (!em) return;
    const r = await api(`/api/cotizaciones/${id}/convertir`, 'POST', { ...em });
    toast('Orden ' + r.orden.folio + ' creada desde la cotización.');
    abrirOrden(r.orden.id);
  } catch (e) { falla(e); }
}
async function agregarRenglonCot(id) {
  try {
    await api(`/api/cotizaciones/${id}/renglones`, 'POST', {
      tipo: $('cr-tipo').value, descripcion: $('cr-desc').value, cantidad: parseFloat($('cr-cant').value) || 1,
      precio_unitario: $('cr-precio').value === '' ? undefined : parseFloat($('cr-precio').value),
      inventario_id: $('cr-inv').value ? Number($('cr-inv').value) : null,
      precio_id: $('cr-lista').value ? Number($('cr-lista').value) : null,
      categoria: $('cr-cat').value,
    });
    abrirCotizacion(id);
  } catch (e) { falla(e); }
}
async function quitarRenglonCot(id, rid) {
  try { await api(`/api/cotizaciones/${id}/renglones/${rid}`, 'DELETE'); abrirCotizacion(id); } catch (e) { falla(e); }
}

// ------------------------ cotización de refacciones --------------------------
async function vistaCotRefacciones() {
  await cargarCatalogos();
  const lista = await api('/api/cot-refacciones');
  const cots = await api('/api/cotizaciones');
  const ords = await api('/api/ordenes');
  $('contenido').innerHTML = `
    <h2>Cotización de refacciones</h2>
    <details class="formulario"><summary>+ Cotizar una refacción</summary>
      <div class="fila">
        <label>Refacción<input id="cf-nombre" placeholder="Ej. Bomba de agua"></label>
        <label>Descripción / aplicación<input id="cf-desc" placeholder="Ej. Versa 2020 motor 1.6"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearCotRefaccion()">Crear</button></span>
      </div>
    </details>
    ${lista.map((cr) => `<div class="panel">
      <h3>${esc(cr.nombre)} <span class="chip">${esc(cr.estado)}</span></h3>
      <p class="nota">${esc(cr.descripcion || '')}</p>
      <table><tr><th>Proveedor</th><th class="derecha">Precio</th><th>Disponibilidad</th><th>Entrega</th><th></th></tr>
      ${cr.opciones.map((op) => `<tr ${op.elegida ? 'style="background:#d9f2e2"' : ''}><td>${esc(op.proveedor)}</td><td class="derecha monto">${fmt(op.precio)}</td><td>${esc(op.disponibilidad || '')}</td><td>${esc(op.tiempo_entrega || '')}</td>
        <td>${op.elegida ? '<span class="chip verde">Elegida</span>' : `<button class="btn btn-chico" onclick="elegirOpcion(${cr.id}, ${op.id})">Elegir</button>`}</td></tr>`).join('')}</table>
      <div class="fila">
        <label>Proveedor<input id="op-prov-${cr.id}"></label>
        <label>Precio<input id="op-precio-${cr.id}" type="number" min="0" step="any"></label>
        <label>Disponibilidad<input id="op-disp-${cr.id}" placeholder="En stock / sobre pedido"></label>
        <label>Entrega<input id="op-ent-${cr.id}" placeholder="Ej. 2 días"></label>
        <span class="no-crece"><button class="btn" onclick="agregarOpcion(${cr.id})">Agregar opción</button></span>
      </div>
      ${cr.elegida ? `<div class="fila">
        <label>Agregar elegida a cotización<select id="cf-destc-${cr.id}">${cots.filter((c) => c.estado !== 'convertida').map((c) => `<option value="${c.id}">${esc(c.folio)} · ${esc(c.cliente_nombre)}</option>`).join('')}</select></label>
        <span class="no-crece"><button class="btn" onclick="agregarElegida(${cr.id}, 'cotizacion')">A cotización</button></span>
        <label>…o a orden<select id="cf-desto-${cr.id}">${ords.filter((o) => !['entregado', 'cancelada'].includes(o.estado)).map((o) => `<option value="${o.id}">${esc(o.folio)} · ${esc(o.cliente_nombre)}</option>`).join('')}</select></label>
        <span class="no-crece"><button class="btn" onclick="agregarElegida(${cr.id}, 'orden')">A orden</button></span>
        <span class="no-crece"><button class="btn btn-verde" onclick="comprarCotRefaccion(${cr.id})">Comprar → al inventario</button></span>
      </div>` : '<p class="nota">Agrega opciones de proveedores y elige una.</p>'}
    </div>`).join('') || '<div class="panel"><p class="nota">Sin cotizaciones de refacciones.</p></div>'}`;
}
async function crearCotRefaccion() {
  try { await api('/api/cot-refacciones', 'POST', { nombre: $('cf-nombre').value, descripcion: $('cf-desc').value }); irA('cotrefacciones'); } catch (e) { falla(e); }
}
async function agregarOpcion(id) {
  try {
    await api(`/api/cot-refacciones/${id}/opciones`, 'POST', {
      proveedor: $('op-prov-' + id).value, precio: parseFloat($('op-precio-' + id).value) || 0,
      disponibilidad: $('op-disp-' + id).value, tiempo_entrega: $('op-ent-' + id).value,
    });
    irA('cotrefacciones');
  } catch (e) { falla(e); }
}
async function elegirOpcion(id, opId) {
  try { await api(`/api/cot-refacciones/${id}/elegir/${opId}`, 'POST', {}); irA('cotrefacciones'); } catch (e) { falla(e); }
}
async function agregarElegida(id, destino) {
  const destino_id = destino === 'orden' ? $('cf-desto-' + id).value : $('cf-destc-' + id).value;
  if (!destino_id) { toast('No hay destino disponible.'); return; }
  try {
    await api(`/api/cot-refacciones/${id}/agregar`, 'POST', { destino, destino_id: Number(destino_id) });
    toast('Refacción agregada a la ' + destino + '.');
  } catch (e) { falla(e); }
}
async function comprarCotRefaccion(id) {
  try {
    const r = await api(`/api/cot-refacciones/${id}/comprar`, 'POST', { cantidad: 1 });
    toast('Comprada y dada de alta en inventario: ' + r.inventario.nombre);
    irA('cotrefacciones');
  } catch (e) { falla(e); }
}

// ------------------------------ clientes ------------------------------------
async function vistaClientes() {
  const clientes = await api('/api/clientes');
  const vehiculos = await api('/api/vehiculos');
  $('contenido').innerHTML = `
    <h2>Clientes y vehículos</h2>
    <details class="formulario"><summary>+ Nuevo cliente</summary>
      <div class="fila">
        <label>Nombre<input id="cl-nombre"></label><label>Teléfono<input id="cl-tel"></label>
        <label>Correo<input id="cl-correo" type="email"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearCliente()">Guardar cliente</button></span>
      </div>
    </details>
    <details class="formulario"><summary>+ Nuevo vehículo</summary>
      <div class="fila">
        <label>Cliente<select id="v-cliente">${opts(clientes, 'id', 'nombre')}</select></label>
        <label>Marca<input id="v-marca" list="lista-modelos"></label>
        <label>Modelo<input id="v-modelo"></label>
        <label>Año<input id="v-anio" type="number"></label>
      </div>
      <div class="fila">
        <label>Placas<input id="v-placas"></label><label>VIN<input id="v-vin"></label>
        <label>Color<input id="v-color"></label><label>Kilometraje<input id="v-km" type="number"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearVehiculo()">Guardar vehículo</button></span>
      </div>
      <datalist id="lista-modelos"></datalist>
    </details>
    ${clientes.map((c) => `<div class="panel">
      <h3>${esc(c.nombre)}</h3><p class="nota">${esc(c.telefono || '')} ${c.correo ? '· ' + esc(c.correo) : ''}
        <button class="btn btn-chico" onclick="verEstadoCuenta(${c.id})">Estado de cuenta</button></p>
      ${vehiculos.filter((v) => v.cliente_id === c.id).map((v) => `<p><b>${esc(`${v.marca || ''} ${v.modelo || ''} ${v.anio || ''}`)}</b> · ${esc(v.placas || 'sin placas')} · ${esc(v.color || '')} · km ${v.kilometraje ?? '—'}
        ${v.en_taller ? '<span class="chip naranja">En el taller</span>' : ''}
        <button class="btn btn-chico" onclick="verHistorial(${v.id})">Historial</button></p>`).join('') || '<p class="nota">Sin vehículos.</p>'}
    </div>`).join('')}
    <div id="zona-cliente"></div>`;
  const modelos = await api('/api/modelos');
  $('lista-modelos').innerHTML = modelos.map((m) => `<option value="${esc(m.marca)}">${esc(m.modelo)}</option>`).join('');
}
async function crearCliente() {
  try { await api('/api/clientes', 'POST', { nombre: $('cl-nombre').value, telefono: $('cl-tel').value, correo: $('cl-correo').value }); irA('clientes'); } catch (e) { falla(e); }
}
async function crearVehiculo() {
  try {
    await api('/api/vehiculos', 'POST', {
      cliente_id: Number($('v-cliente').value), marca: $('v-marca').value, modelo: $('v-modelo').value,
      anio: $('v-anio').value, placas: $('v-placas').value, vin: $('v-vin').value, color: $('v-color').value, kilometraje: $('v-km').value,
    });
    irA('clientes');
  } catch (e) { falla(e); }
}
async function verHistorial(vehiculoId) {
  const h = await api(`/api/vehiculos/${vehiculoId}/historial`);
  $('zona-cliente').innerHTML = `<div class="panel"><h3>Historial · ${esc(`${h.vehiculo.marca || ''} ${h.vehiculo.modelo || ''} ${h.vehiculo.anio || ''} · ${h.vehiculo.placas || ''}`)}</h3>
    ${h.ordenes.map((o) => `<h4>${esc(o.folio)} · ${chipEstado(o.estado)} · ${fmt(o.total)}</h4>
      <ul>${o.renglones.map((r) => `<li>${esc(r.descripcion)} — ${r.hecho === 1 ? 'hecho' : r.hecho === 0 ? 'no hecho' + (r.hecho_nota ? ' (' + esc(r.hecho_nota) + ')' : '') : 'sin marcar'}</li>`).join('')}</ul>`).join('') || '<p class="nota">Sin órdenes todavía.</p>'}
    <h4>Entradas y salidas</h4>
    ${h.bitacora.map((b) => `<p>${fechaHora(b.entrada_at)} → ${b.salida_at ? fechaHora(b.salida_at) : 'sigue dentro'} · estancia ${b.estancia_horas !== null ? b.estancia_horas + ' h' : '—'}</p>`).join('') || '<p class="nota">Sin movimientos.</p>'}
  </div>`;
  $('zona-cliente').scrollIntoView({ behavior: 'smooth' });
}
async function verEstadoCuenta(clienteId) {
  const ec = await api(`/api/clientes/${clienteId}/estado-cuenta`);
  $('zona-cliente').innerHTML = `<div class="panel"><h3>Estado de cuenta · ${esc(ec.cliente.nombre)}</h3>
    <p>Cargos: <b>${fmt(ec.total_cargos)}</b> · Pagos: <b>${fmt(ec.total_pagos)}</b> · Saldo: <b>${fmt(ec.saldo)}</b></p>
    <table><tr><th>Cuenta</th><th>Orden</th><th class="derecha">Total</th><th class="derecha">Pagado</th><th class="derecha">Saldo</th><th></th></tr>
    ${ec.cuentas.map((c) => `<tr><td>#${c.id}</td><td>${esc(c.orden_folio || '—')}</td><td class="derecha">${fmt(c.total)}</td><td class="derecha">${fmt(c.pagado)}</td><td class="derecha monto">${fmt(c.saldo)}</td><td>${chipSemaforo(c.semaforo)}</td></tr>`).join('')}</table>
    <h4>Abonos y pagos</h4>
    ${ec.pagos.map((p) => `<p>${esc(p.fecha)} · ${esc(p.concepto || '')} · ${esc(p.metodo)} · <b>${fmt(p.monto)}</b></p>`).join('') || '<p class="nota">Sin pagos.</p>'}
  </div>`;
  $('zona-cliente').scrollIntoView({ behavior: 'smooth' });
}

// ------------------------------- modelos ------------------------------------
async function vistaModelos() {
  const modelos = await api('/api/modelos');
  $('contenido').innerHTML = `
    <h2>Modelos de vehículos</h2>
    <details class="formulario" open><summary>+ Agregar marca / modelo</summary>
      <div class="fila"><label>Marca<input id="m-marca" placeholder="Ej. Nissan"></label>
      <label>Modelo<input id="m-modelo" placeholder="Ej. Versa"></label>
      <span class="no-crece"><button class="btn btn-naranja" onclick="crearModelo()">Guardar</button></span></div>
    </details>
    <div class="panel"><table><tr><th>Marca</th><th>Modelo</th><th></th></tr>
    ${modelos.map((m) => `<tr><td>${esc(m.marca)}</td><td>${esc(m.modelo)}</td><td><button class="btn btn-chico" onclick="borrarModelo(${m.id})">Quitar</button></td></tr>`).join('')}
    </table>${modelos.length ? '' : '<p class="nota">Catálogo vacío: se llena solo al registrar vehículos, o agrega aquí.</p>'}</div>`;
}
async function crearModelo() {
  try { await api('/api/modelos', 'POST', { marca: $('m-marca').value, modelo: $('m-modelo').value }); irA('modelos'); } catch (e) { falla(e); }
}
async function borrarModelo(id) {
  try { await api('/api/modelos/' + id, 'DELETE'); irA('modelos'); } catch (e) { falla(e); }
}

// ------------------------------ inventario ----------------------------------
async function vistaInventario() {
  const inv = await api('/api/inventario');
  $('contenido').innerHTML = `
    <h2>Inventario</h2>
    <details class="formulario"><summary>+ Nueva refacción / consumible</summary>
      <div class="fila">
        <label>Nombre<input id="i-nombre"></label><label>SKU / código<input id="i-sku"></label>
        <label>Proveedor<input id="i-prov"></label>
      </div>
      <div class="fila">
        <label>Costo<input id="i-costo" type="number" min="0" step="any"></label>
        <label>Precio de venta<input id="i-precio" type="number" min="0" step="any"></label>
        <label>Existencia inicial<input id="i-exist" type="number" min="0" step="any" value="0"></label>
        <label>Mínimo<input id="i-min" type="number" min="0" step="any" value="0"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearInventario()">Guardar</button></span>
      </div>
    </details>
    <div class="panel"><table>
      <tr><th>Refacción</th><th>SKU</th><th class="derecha">Costo</th><th class="derecha">Precio</th><th class="derecha">Existencia</th><th>Mínimo</th><th>Proveedor</th><th></th></tr>
      ${inv.map((i) => `<tr ${i.bajo_minimo ? 'style="background:#fde3e4"' : ''}>
        <td><b>${esc(i.nombre)}</b> ${i.bajo_minimo ? '<span class="chip rojo">Bajo mínimo</span>' : ''}</td>
        <td>${esc(i.sku || '')}</td><td class="derecha">${fmt(i.costo)}</td><td class="derecha">${fmt(i.precio)}</td>
        <td class="derecha"><b>${i.existencia}</b></td><td>${i.minimo}</td><td>${esc(i.proveedor || '')}</td>
        <td><div class="acciones">
          <button class="btn btn-chico" onclick="movInventario(${i.id}, 'entrada')">+ Entrada</button>
          <button class="btn btn-chico" onclick="movInventario(${i.id}, 'salida')">− Salida</button>
          <button class="btn btn-chico" onclick="verMovsInventario(${i.id})">Movimientos</button>
        </div></td></tr>`).join('')}
    </table></div>
    ${bloqueImportar('imp-inventario', 'el inventario', 'nombre,codigo,costo,precio,existencia,minimo,proveedor', 'Filtro de aceite,FA-001,80,150,20,5,Refaccionaria El Centro')}
    <div id="zona-inv"></div>`;
}
async function crearInventario() {
  try {
    await api('/api/inventario', 'POST', {
      nombre: $('i-nombre').value, sku: $('i-sku').value, proveedor: $('i-prov').value,
      costo: parseFloat($('i-costo').value) || 0, precio: parseFloat($('i-precio').value) || 0,
      existencia: parseFloat($('i-exist').value) || 0, minimo: parseFloat($('i-min').value) || 0,
    });
    irA('inventario');
  } catch (e) { falla(e); }
}
async function movInventario(id, tipo) {
  const cantidad = prompt('Cantidad de ' + tipo + ':'); if (!cantidad) return;
  const motivo = prompt('Motivo (opcional):') || '';
  try { await api(`/api/inventario/${id}/movimientos`, 'POST', { tipo, cantidad: parseFloat(cantidad), motivo }); irA('inventario'); } catch (e) { falla(e); }
}
async function verMovsInventario(id) {
  const movs = await api(`/api/inventario/${id}/movimientos`);
  $('zona-inv').innerHTML = `<div class="panel"><h3>Movimientos</h3>
    ${movs.map((m) => `<p>${m.tipo === 'entrada' ? '↑' : '↓'} ${fechaHora(m.created_at)} · ${m.cantidad} · ${esc(m.motivo || '')} ${m.orden_id ? '· orden #' + m.orden_id : ''}</p>`).join('') || '<p class="nota">Sin movimientos.</p>'}</div>`;
}

// -------------------------------- dinero ------------------------------------
async function vistaDinero() {
  const mesActual = new Date().toISOString().slice(0, 7);
  const d = await api('/api/movimientos?mes=' + mesActual);
  const corte = await api('/api/dinero/corte');
  $('contenido').innerHTML = `
    <h2>Ingresos y egresos</h2>
    <div class="tarjetas">
      <div class="tarjeta verde"><div class="titulo">Ingresos del mes</div><div class="cifra">${fmt(d.total_ingresos)}</div></div>
      <div class="tarjeta roja"><div class="titulo">Egresos del mes</div><div class="cifra">${fmt(d.total_egresos)}</div></div>
      <div class="tarjeta naranja"><div class="titulo">Diferencia del mes</div><div class="cifra">${fmt(d.total_ingresos - d.total_egresos)}</div></div>
      <div class="tarjeta"><div class="titulo">Corte de hoy</div><div class="cifra">${fmt(corte.total_ingresos - corte.total_egresos)}</div>
        <div class="nota">Ingresos ${fmt(corte.total_ingresos)} · Egresos ${fmt(corte.total_egresos)}</div></div>
    </div>
    <details class="formulario"><summary>+ Registrar movimiento</summary>
      <div class="fila">
        <label>Tipo<select id="d-tipo"><option value="ingreso">Ingreso</option><option value="egreso">Egreso</option></select></label>
        <label>Concepto<input id="d-concepto"></label>
        <label>Categoría<input id="d-categoria" placeholder="Ej. refacciones, nómina, servicios"></label>
      </div>
      <div class="fila">
        <label>Monto<input id="d-monto" type="number" min="0" step="any"></label>
        <label>Método<select id="d-metodo"><option>efectivo</option><option>tarjeta</option><option>transferencia</option></select></label>
        <label>Fecha<input id="d-fecha" type="date"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearMovimiento()">Guardar</button></span>
      </div>
    </details>
    <div class="panel"><h3>Movimientos de ${esc(d.mes)}</h3><table>
      <tr><th>Fecha</th><th>Tipo</th><th>Concepto</th><th>Categoría</th><th>Método</th><th class="derecha">Monto</th><th></th></tr>
      ${d.movimientos.map((m) => `<tr><td>${esc(m.fecha)}</td><td>${m.tipo === 'ingreso' ? '<span class="punto p-verde"></span>Ingreso' : '<span class="punto p-rojo"></span>Egreso'}</td><td>${esc(m.concepto)}</td><td>${esc(m.categoria || '')}</td><td>${esc(m.metodo)}</td><td class="derecha monto">${fmt(m.monto)}</td>
        <td><button class="btn btn-chico" onclick="borrarMovimiento(${m.id})">Borrar</button></td></tr>`).join('')}
    </table></div>`;
}
async function crearMovimiento() {
  try {
    await api('/api/movimientos', 'POST', {
      tipo: $('d-tipo').value, concepto: $('d-concepto').value, categoria: $('d-categoria').value,
      monto: parseFloat($('d-monto').value) || 0, metodo: $('d-metodo').value, fecha: $('d-fecha').value || undefined,
    });
    irA('dinero');
  } catch (e) { falla(e); }
}
async function borrarMovimiento(id) {
  if (!confirm('¿Borrar este movimiento de dinero?')) return;
  try { await api('/api/movimientos/' + id, 'DELETE'); irA('dinero'); } catch (e) { falla(e); }
}

// -------------------------------- cobros ------------------------------------
async function vistaCobros() {
  const cuentas = await api('/api/cuentas');
  $('contenido').innerHTML = `
    <h2>Cobros y rastreo de pagos</h2>
    <div class="panel"><table>
      <tr><th>Cliente</th><th>Orden</th><th class="derecha">Total</th><th class="derecha">Pagado</th><th class="derecha">Saldo</th><th>Estado</th><th></th></tr>
      ${cuentas.map((c) => `<tr><td>${esc(c.cliente_nombre)}</td><td>${esc(c.orden_folio || 'Cuenta #' + c.id)}</td>
        <td class="derecha">${fmt(c.total)}</td><td class="derecha">${fmt(c.pagado)}</td><td class="derecha monto">${fmt(c.saldo)}</td>
        <td>${chipSemaforo(c.semaforo)}</td>
        <td>${c.saldo > 0 ? `<button class="btn btn-chico btn-naranja" onclick="abonarCuenta(${c.id})">Abonar</button>` : ''}</td></tr>`).join('')}
    </table>${cuentas.length ? '' : '<p class="nota">Sin cuentas por cobrar. Se generan al entregar órdenes con saldo.</p>'}</div>`;
}

// ----------------------------- conciliación ---------------------------------
async function vistaConciliacion() {
  const c = await api('/api/conciliacion');
  const deps = await api('/api/depositos');
  $('contenido').innerHTML = `
    <h2>Conciliación de depósitos</h2>
    <details class="formulario"><summary>+ Registrar depósito / transferencia recibida</summary>
      <div class="fila">
        <label>Fecha<input id="dep-fecha" type="date"></label>
        <label>Banco / cuenta<input id="dep-banco" placeholder="Ej. BBVA ··1234"></label>
        <label>Monto<input id="dep-monto" type="number" min="0" step="any"></label>
        <label>Referencia<input id="dep-ref"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearDeposito()">Guardar</button></span>
      </div>
    </details>
    <div class="panel"><h3>Depósitos sin casar (${c.depositos_sin_casar.length})</h3>
      ${c.depositos_sin_casar.map((d) => `<p>${esc(d.fecha)} · ${esc(d.banco || '')} · <b>${fmt(d.monto)}</b> · ref. ${esc(d.referencia || '—')}
        ${c.pagos_sin_deposito.length ? `<select id="casar-${d.id}">${c.pagos_sin_deposito.map((p) => `<option value="${p.id}">${esc(p.fecha)} · ${esc(p.cliente_nombre || '')} · ${esc(p.concepto || '')} · ${fmt(p.monto)}</option>`).join('')}</select>
        <button class="btn btn-chico btn-verde" onclick="casarDeposito(${d.id})">Casar con el pago</button>` : ''}</p>`).join('') || '<p class="nota">Ninguno.</p>'}
      <h3>Pagos (transferencia/tarjeta) sin depósito (${c.pagos_sin_deposito.length})</h3>
      ${c.pagos_sin_deposito.map((p) => `<p>${esc(p.fecha)} · ${esc(p.cliente_nombre || '')} · ${esc(p.concepto || '')} · <b>${fmt(p.monto)}</b> · ${esc(p.metodo)}</p>`).join('') || '<p class="nota">Ninguno.</p>'}
      <h3>Conciliados</h3>
      ${deps.filter((d) => d.conciliado).map((d) => `<p>${esc(d.fecha)} · ${esc(d.banco || '')} · depósito ${fmt(d.monto)} vs pago ${fmt(d.pago ? d.pago.monto : 0)}
        ${Math.abs(d.diferencia || 0) > 0.005 ? `<span class="chip rojo">Diferencia ${fmt(d.diferencia)}</span>` : '<span class="chip verde">Cuadra</span>'}
        <button class="btn btn-chico" onclick="descasarDeposito(${d.id})">Descasar</button></p>`).join('') || '<p class="nota">Ninguno todavía.</p>'}
    </div>`;
}
async function crearDeposito() {
  try {
    await api('/api/depositos', 'POST', { fecha: $('dep-fecha').value || undefined, banco: $('dep-banco').value, monto: parseFloat($('dep-monto').value) || 0, referencia: $('dep-ref').value });
    irA('conciliacion');
  } catch (e) { falla(e); }
}
async function casarDeposito(id) {
  const sel = $('casar-' + id);
  if (!sel || !sel.value) { toast('No hay pagos sin depósito para casar.'); return; }
  try {
    const r = await api(`/api/depositos/${id}/casar`, 'POST', { pago_id: Number(sel.value) });
    toast(Math.abs(r.diferencia) > 0.005 ? 'Casado, pero hay diferencia de ' + fmt(r.diferencia) : 'Depósito conciliado, cuadra exacto.');
    irA('conciliacion');
  } catch (e) { falla(e); }
}
async function descasarDeposito(id) {
  try { await api(`/api/depositos/${id}/descasar`, 'POST', {}); irA('conciliacion'); } catch (e) { falla(e); }
}

// --------------------- entradas y salidas (bitácora) -------------------------
let placaModo = 'entrada', placaFotoPath = null;
async function vistaBitacora() {
  await cargarCatalogos();
  const hoy = new Date().toISOString().slice(0, 10);
  const [delDia, abiertas, personal] = await Promise.all([
    api('/api/bitacora?fecha=' + hoy), api('/api/bitacora?abierta=1'), api('/api/personal'),
  ]);
  $('contenido').innerHTML = `
    <h2>Entradas y salidas</h2>
    <div class="panel">
      <h3>Con la cámara de acceso (lee la placa y propone)</h3>
      <div class="acciones">
        <button class="btn btn-naranja grande" style="flex:1" onclick="flujoPlaca('entrada')">Registrar ENTRADA con cámara</button>
        <button class="btn btn-verde grande" style="flex:1" onclick="flujoPlaca('salida')">Registrar SALIDA con cámara</button>
      </div>
      <div id="zona-placa"></div>
    </div>
    <details class="formulario"><summary>+ Entrada manual (sin cámara)</summary>
      <div class="fila">
        <label>Vehículo<select id="b-vehiculo">${cacheVehiculos.map((v) => `<option value="${v.id}">${esc(`${v.marca || ''} ${v.modelo || ''} · ${v.placas || 'sin placas'} · ${v.cliente_nombre}`)}</option>`).join('')}</select></label>
        <label>Km de entrada<input id="b-km" type="number"></label>
        <label>Nivel de gasolina<input id="b-gas" placeholder="Ej. 1/4"></label>
        <label>Quién recibe<input id="b-recibe"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="entradaManual()">Registrar entrada</button></span>
      </div>
    </details>
    <div class="panel"><h3>Dentro del taller ahora (${abiertas.length})</h3>
      ${abiertas.map((b) => `<p><b>${esc(b.vehiculo_texto)}</b> · ${esc(b.cliente_nombre)} · entró ${fechaHora(b.entrada_at)} · ${esc(b.orden_folio || 'sin orden')}
        <button class="btn btn-chico" onclick="capturarEvidencia(${b.id})">Capturar de cámara</button>
        <button class="btn btn-chico btn-verde" onclick="salidaManual(${b.id})">Registrar salida</button></p>`).join('') || '<p class="nota">Nadie adentro.</p>'}
    </div>
    <div class="panel"><h3>Movimientos de hoy</h3>
      ${delDia.map((b) => `<div style="margin-bottom:12px">
        <b>${esc(b.vehiculo_texto)}</b> · ${esc(b.cliente_nombre)} · ${esc(b.orden_folio || 'sin orden')}<br>
        Entrada ${fechaHora(b.entrada_at)} · recibió ${esc(b.recibe || '')} · km ${b.km_entrada ?? '—'} · gasolina ${esc(b.nivel_gasolina || '—')}
        ${b.entrada_emergencia ? '<br>' + chipEmergencia(b.entrada_motivo, b.entrada_autorizo) : b.entrada_fuera_horario ? '<br><span class="chip amarillo">fuera de horario</span>' : ''}
        ${b.salida_at ? `<br>Salida ${fechaHora(b.salida_at)} · entregó ${esc(b.entrega || '')} · km ${b.km_salida ?? '—'} · conformidad: ${esc(b.conformidad || '—')} · estancia ${b.estancia_horas} h
        ${b.salida_emergencia ? '<br>' + chipEmergencia(b.salida_motivo, b.salida_autorizo) : ''}
        <br><b>Retiro:</b> ${esc(b.salida_explicacion || '—')} · autorizó: ${esc(b.salida_autorizo || '—')}
        ${b.satisfaccion ? `<br>Satisfacción: ${esc(b.satisfaccion)}${b.satisfaccion_nota ? ' · ' + esc(b.satisfaccion_nota) : ''}` : ''}` : '<br><b>Sigue dentro</b>'}
        ${b.fotos && b.fotos.length ? `<div class="fotos">${b.fotos.map((f) => `<img data-foto="${f.id}">`).join('')}</div>` : ''}
      </div>`).join('') || '<p class="nota">Sin movimientos hoy.</p>'}
    </div>
    <div class="panel"><h3>Personal de hoy · entrada / salida</h3>
      ${personal.mecanicos.map((x) => `<p><b>${esc(x.mecanico.nombre)}</b> ·
        ${x.estado === 'adentro' ? '<span class="chip verde">Adentro desde ' + fechaHora(x.registro.entrada_at) + '</span>' : x.estado === 'salio' ? '<span class="chip">Salió ' + fechaHora(x.registro.salida_at) + '</span>' : '<span class="chip amarillo">Sin registro</span>'}
        ${x.estado !== 'adentro' ? `<button class="btn btn-chico btn-verde" onclick="marcarPersonal(${x.mecanico.id}, 'entrada')">Marcar entrada</button>` : ''}
        ${x.estado === 'adentro' ? `<button class="btn btn-chico btn-rojo" onclick="marcarPersonal(${x.mecanico.id}, 'salida')">Marcar salida</button>` : ''}
      </p>`).join('')}
    </div>`;
  cargarFotos($('contenido'));
}
async function entradaManual() {
  try {
    const em = await motivoEmergenciaSiAplica(); if (!em) return;
    await api('/api/bitacora/entrada', 'POST', {
      vehiculo_id: Number($('b-vehiculo').value), km_entrada: $('b-km').value,
      nivel_gasolina: $('b-gas').value, recibe: $('b-recibe').value, ...em,
    });
    toast('Entrada registrada.'); irA('bitacora');
  } catch (e) { falla(e); }
}
async function salidaManual(id) {
  const body = await pedirLiberacion('Salida del vehículo');
  if (!body) return;
  try { await api(`/api/bitacora/${id}/salida`, 'POST', body); toast('Salida registrada.'); irA('bitacora'); } catch (e) { falla(e); }
}
async function marcarPersonal(mecanicoId, tipo) {
  try { await api('/api/personal/marcar', 'POST', { mecanico_id: mecanicoId, tipo }); irA('bitacora'); } catch (e) { falla(e); }
}
// La TABLET obtiene la foto (red local del taller) y la sube al servidor.
async function fotoDesdeTablet() {
  const cams = await api('/api/camaras');
  const acceso = cams.find((c) => c.es_acceso && c.activa && c.url_snapshot);
  if (acceso) {
    try {
      const r = await fetch(acceso.url_snapshot, { mode: 'cors' });
      if (r.ok) {
        const blob = await r.blob();
        return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res({ base64: fr.result, camara_id: acceso.id, nombre: acceso.nombre }); fr.readAsDataURL(blob); });
      }
    } catch (e) { /* sin CORS o fuera de la red local: se usa el respaldo */ }
  }
  return null;
}
async function flujoPlaca(modo) {
  placaModo = modo; placaFotoPath = null;
  const z = $('zona-placa');
  z.innerHTML = '<p class="nota">Tomando la foto de la cámara de acceso…</p>';
  const foto = await fotoDesdeTablet();
  if (foto) return procesarFotoPlaca(foto);
  z.innerHTML = `
    <div class="aviso aviso-amarillo">No se pudo tomar la foto de la cámara de acceso desde la tablet (fuera de la red local o la cámara no lo permitió).
    Usa la cámara de la tablet o escribe la placa:</div>
    <div class="fila">
      <label>Foto con la cámara de la tablet<input id="placa-archivo" type="file" accept="image/*" capture="environment"></label>
      <span class="no-crece"><button class="btn btn-naranja" onclick="procesarArchivoPlaca()">Leer placa de esta foto</button></span>
    </div>
    <div class="fila">
      <label>…o placa escrita a mano<input id="placa-manual" placeholder="Ej. ABC123D" style="text-transform:uppercase"></label>
      <span class="no-crece"><button class="btn" onclick="confirmarPlacaManual()">Continuar sin foto</button></span>
    </div>`;
}
async function procesarArchivoPlaca() {
  const f = $('placa-archivo').files[0];
  if (!f) { toast('Toma o elige la foto primero.'); return; }
  const base64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
  procesarFotoPlaca({ base64, camara_id: null, nombre: 'Cámara de la tablet' });
}
async function procesarFotoPlaca(foto) {
  const z = $('zona-placa');
  z.innerHTML = '<p class="nota">Leyendo la placa…</p>';
  try {
    const r = await api('/api/bitacora/leer-placa', 'POST', { foto_base64: foto.base64, camara_id: foto.camara_id });
    placaFotoPath = r.foto_path;
    z.innerHTML = `
      <div class="fotos"><img src="${foto.base64}" style="width:280px;height:auto"></div>
      <p class="nota">Foto de: ${esc(r.camara)}${r.ocr_disponible ? '' : ' · (OCR no disponible en el servidor: escribe la placa)'}</p>
      <div class="fila">
        <label>Placa leída — confírmala o corrígela<input id="placa-confirmada" value="${esc(r.placa_propuesta)}" style="text-transform:uppercase;font-size:1.3em;font-weight:700"></label>
        <label>Km ${placaModo === 'entrada' ? 'de entrada' : 'de salida'}<input id="placa-km" type="number"></label>
        ${placaModo === 'entrada' ? '<label>Nivel de gasolina<input id="placa-gas" placeholder="Ej. 1/2"></label>' : '<label>Conformidad<input id="placa-conf"></label>'}
        <span class="no-crece"><button class="btn ${placaModo === 'entrada' ? 'btn-naranja' : 'btn-verde'} grande" onclick="confirmarPlaca()">Confirmar y registrar ${placaModo.toUpperCase()}</button></span>
      </div>
      <p class="nota">La placa NUNCA se guarda sin tu confirmación.</p>`;
  } catch (e) { falla(e); }
}
function confirmarPlacaManual() {
  const placa = $('placa-manual').value;
  placaFotoPath = null;
  confirmarPlacaCon(placa, {});
}
async function confirmarPlaca() {
  confirmarPlacaCon($('placa-confirmada').value, {
    km: $('placa-km') ? $('placa-km').value : '',
    gas: $('placa-gas') ? $('placa-gas').value : '',
    conf: $('placa-conf') ? $('placa-conf').value : '',
  });
}
async function confirmarPlacaCon(placa, extra) {
  if (!placa || !placa.trim()) { toast('Escribe o confirma la placa.'); return; }
  try {
    if (placaModo === 'entrada') {
      const em = await motivoEmergenciaSiAplica(); if (!em) return;
      const r = await api('/api/bitacora/entrada-placa', 'POST', { placa, foto_path: placaFotoPath, km_entrada: extra.km, nivel_gasolina: extra.gas, ...em });
      toast(r.creado_rapido ? 'Entrada registrada. Vehículo creado rápido con esa placa: falta completar cliente y datos.' : 'Entrada registrada: ' + r.vehiculo.placas);
    } else {
      const lib = await pedirLiberacion('Salida del vehículo (por placa)');
      if (!lib) return;
      const r = await api('/api/bitacora/salida-placa', 'POST', { placa, foto_path: placaFotoPath, km_salida: lib.km_salida || extra.km, conformidad: lib.conformidad || extra.conf, ...lib });
      toast('Salida registrada: ' + r.vehiculo.placas);
    }
    irA('bitacora');
  } catch (e) { falla(e); }
}
async function capturarEvidencia(bitacoraId) {
  const foto = await fotoDesdeTablet();
  if (!foto) { toast('La tablet no alcanzó la cámara de acceso; acércate a la red del taller o usa la foto manual en la ficha.'); return; }
  try {
    await api(`/api/bitacora/${bitacoraId}/capturar-camara`, 'POST', { foto_base64: foto.base64, camara_nombre: foto.nombre });
    toast('Evidencia de cámara guardada.'); irA('bitacora');
  } catch (e) { falla(e); }
}

// ------------------------------ cierre del día -------------------------------
async function vistaCierre() {
  const hoy = new Date().toISOString().slice(0, 10);
  const fecha = ($('cierre-fecha') && $('cierre-fecha').value) || hoy;
  const [c, hist, cfg] = await Promise.all([api('/api/cierre?fecha=' + fecha), api('/api/cierre/historial'), api('/api/config/horario-acceso')]);
  const r = c.reporte;
  const seccionMovs = (titulo, arr, tipo) => `
    <h3>${titulo} (${arr.length})</h3>
    ${arr.map((b) => `<p><b>${esc(b.vehiculo_texto)}</b> · ${esc(b.cliente_nombre)} · ${esc(b.orden_folio || 'sin orden')} ·
      ${tipo === 'entrada' ? 'entró ' + fechaHora(b.entrada_at) + ' · recibió ' + esc(b.recibe || '') + (b.entrada_emergencia ? '<br>' + chipEmergencia(b.entrada_motivo, b.entrada_autorizo) : '') : 'salió ' + fechaHora(b.salida_at) + ' · entregó ' + esc(b.entrega || '') + ' · estancia ' + (b.estancia_horas ?? '—') + ' h' + (b.salida_emergencia ? '<br>' + chipEmergencia(b.salida_motivo, b.salida_autorizo) : '') + (b.salida_explicacion ? '<br>Retiro: ' + esc(b.salida_explicacion) + ' · autorizó: ' + esc(b.salida_autorizo || '—') : '')}
      ${b.fotos && b.fotos.length ? `<span class="fotos">${b.fotos.map((f) => `<img data-foto="${f.id}" style="width:110px;height:80px">`).join('')}</span>` : ''}</p>`).join('') || '<p class="nota">Ninguno.</p>'}`;
  $('contenido').innerHTML = `
    <h2>${esc(r.negocio || negocioNombre)}</h2>
    <h2>Cierre del día · ${esc(fecha)}</h2>
    ${cfg.sugerir_cierre ? '<div class="aviso aviso-amarillo no-imprimir">⏰ La ventana de acceso terminó (' + esc(cfg.fin) + '): es hora de generar el cierre del día.</div>' : ''}
    <div class="fila no-imprimir">
      <label>Fecha<input id="cierre-fecha" type="date" value="${esc(fecha)}"></label>
      <span class="no-crece"><button class="btn" onclick="vistaCierre()">Ver</button></span>
      <span class="no-crece"><button class="btn btn-naranja" onclick="generarCierre('${esc(fecha)}')">Generar y guardar cierre</button></span>
      <span class="no-crece"><button class="btn" onclick="window.print()">Imprimir / compartir</button></span>
    </div>
    <div class="panel no-imprimir"><h3>⏰ Horario de acceso (ventana diurna)</h3>
      <p class="nota">Ventana actual: <b>${esc(cfg.inicio)} – ${esc(cfg.fin)}</b> · Ahora: ${cfg.en_ventana_ahora ? 'DENTRO de la ventana' : 'FUERA de la ventana (solo emergencias con motivo)'} · El cierre se genera a las ${esc(cfg.fin)} / al cerrar la ventana.</p>
      ${yo.rol === 'admin' ? `<div class="fila">
        <label>Inicio<input id="cfg-inicio" type="time" value="${esc(cfg.inicio)}"></label>
        <label>Fin<input id="cfg-fin" type="time" value="${esc(cfg.fin)}"></label>
        <span class="no-crece"><button class="btn" onclick="guardarHorario()">Guardar horario</button></span>
      </div>` : '<p class="nota">Solo el admin cambia el horario.</p>'}
    </div>
    <p class="nota">${c.guardado ? 'Cierre guardado por ' + esc(c.generado_por || '') + ' el ' + fechaHora(c.created_at) : 'Vista en vivo (todavía no guardada como cierre).'}</p>
    <div class="panel">${seccionMovs('Vehículos que ENTRARON', r.entraron, 'entrada')}</div>
    <div class="panel">${seccionMovs('Vehículos que SALIERON', r.salieron, 'salida')}</div>
    ${r.emergencias && r.emergencias.length ? `<div class="panel" style="border:2px solid #e5484d"><h3>EMERGENCIAS fuera de horario (${r.emergencias.length})</h3>
      ${r.emergencias.map((e) => `<p><b>${esc(e.tipo === 'entrada' ? 'ENTRADA' : 'SALIDA')}</b> · ${esc(e.vehiculo_texto)} · ${esc(e.cliente_nombre)} · ${fechaHora(e.hora)}<br>Motivo: <b>${esc(e.motivo)}</b> · autorizó/registró: ${esc(e.autorizo)}</p>`).join('')}
    </div>` : ''}
    <div class="panel"><h3>Retiros del día con su explicación (${(r.retiros || []).length})</h3>
      ${(r.retiros || []).map((x) => `<p><b>${esc(x.vehiculo_texto)}</b> · ${esc(x.cliente_nombre)} · salió ${fechaHora(x.salida_at)}${x.trabajo_inconcluso ? ' · <span class="chip amarillo">trabajo no terminado</span>' : ''}<br>Explicación: <b>${esc(x.explicacion || '—')}</b> · autorizó: ${esc(x.autorizo || '—')}</p>`).join('') || '<p class="nota">Sin retiros hoy.</p>'}
    </div>
    <div class="panel"><h3>Vehículos que PERNOCTAN (${r.pernoctan.length})</h3>
      ${r.pernoctan.map((b) => `<p><b>${esc(b.vehiculo_texto)}</b> · ${esc(b.cliente_nombre)} · ${esc(b.orden_folio || 'sin orden')} · orden: ${esc(b.orden_estado || '—')} · estación: <b>${esc(b.estacion_nombre || 'sin estación')}</b> · dentro desde ${fechaHora(b.entrada_at)} · <b>${b.dias_estancia} día(s) de estancia</b></p>`).join('') || '<p class="nota">Ninguno.</p>'}
    </div>
    <div class="panel"><h3>Personal</h3>
      ${r.personal_dentro.length ? `<div class="aviso aviso-amarillo">Siguen dentro: ${r.personal_dentro.map((p) => esc(p.mecanico_nombre)).join(', ')}</div>` : '<p class="exito">Todo el personal marcó salida. </p>'}
      ${r.personal.map((p) => `<p>${esc(p.mecanico_nombre)} · entrada ${fechaHora(p.entrada_at)} · salida ${p.salida_at ? fechaHora(p.salida_at) : '—'}</p>`).join('')}
    </div>
    <div class="panel"><h3>Dinero del día</h3>
      <p>Ingresos: <b>${fmt(r.resumen_dinero.ingresos)}</b> · Egresos: <b>${fmt(r.resumen_dinero.egresos)}</b> · Diferencia: <b>${fmt(r.resumen_dinero.ingresos - r.resumen_dinero.egresos)}</b></p>
    </div>
    <div class="panel no-imprimir"><h3>Cierres guardados</h3>
      ${hist.map((h) => `<p><button class="btn btn-chico" onclick="verCierreGuardado('${h.fecha}')">${h.fecha}</button> · por ${esc(h.generado_por || '')}</p>`).join('') || '<p class="nota">Ninguno todavía.</p>'}
    </div>`;
  cargarFotos($('contenido'));
}
function verCierreGuardado(fecha) {
  $('contenido').innerHTML = '<input type="hidden" id="cierre-fecha" value="' + fecha + '">';
  vistaCierre();
}
async function generarCierre(fecha) {
  try { await api('/api/cierre/generar', 'POST', { fecha }); toast('Cierre de ' + fecha + ' guardado.'); vistaCierre(); } catch (e) { falla(e); }
}
async function guardarHorario() {
  try {
    await api('/api/config/horario-acceso', 'PUT', { inicio: $('cfg-inicio').value, fin: $('cfg-fin').value });
    toast('Horario de acceso guardado.'); vistaCierre();
  } catch (e) { falla(e); }
}

// -------------------------------- cámaras ------------------------------------
let camTimer = null;
async function vistaCamaras() {
  await cargarCatalogos();
  const cams = await api('/api/camaras');
  const soloAcceso = !$('cam-todas') || !$('cam-todas').checked;
  const visibles = soloAcceso ? cams.filter((c) => c.es_acceso) : cams;
  $('contenido').innerHTML = `
    <h2>Cámaras</h2>
    <p class="nota">Monitoreo del acceso: la rejilla carga las fotos DIRECTAMENTE desde la tablet (misma red local que el DVR) y se actualiza cada 5 segundos. Toca una cámara para ampliarla.</p>
    <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="cam-todas" style="width:auto;min-height:0" ${!soloAcceso ? 'checked' : ''} onchange="vistaCamaras()"> Ver todas las cámaras (si no, solo las de acceso)</label>
    <div id="cam-ampliada"></div>
    <div class="rejilla-camaras">
      ${visibles.map((c) => `<div class="camara">
        ${c.url_snapshot ? `<img data-cam="${c.id}" data-url="${esc(c.url_snapshot)}" alt="" onerror="camaraSinSenal(this)">` : '<div class="sin-senal">Sin URL de foto configurada</div>'}
        <div class="pie"><span><b>${esc(c.nombre)}</b> · ${esc(c.zona || '')} ${c.es_acceso ? '· ACCESO' : ''} ${c.estacion_nombre ? '· ' + esc(c.estacion_nombre) : ''}</span>
        <button class="btn btn-chico" onclick="ampliarCamara(${c.id})">Ampliar</button></div>
      </div>`).join('') || '<p class="nota">No hay cámaras ' + (soloAcceso ? 'de acceso ' : '') + 'registradas.</p>'}
    </div>
    <details class="formulario"><summary>+ Registrar cámara</summary>
      <div class="fila">
        <label>Nombre<input id="cam-nombre" placeholder="Ej. Acceso principal"></label>
        <label>Zona<input id="cam-zona" placeholder="Ej. Puerta / acceso"></label>
        <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="cam-acceso" style="width:auto;min-height:0"> Es la cámara de ACCESO (puerta)</label>
        <label>Estación (opcional)<select id="cam-estacion"><option value="">— sin estación —</option>${cacheEstaciones.map((e) => `<option value="${e.id}">${esc(e.nombre)}</option>`).join('')}</select></label>
      </div>
      <label>URL de foto instantánea (snapshot del DVR)<input id="cam-url" placeholder="http://192.168.1.64/.../snapshot"></label>
      <label>URL de video HLS (opcional, si existe)<input id="cam-hls" placeholder="http://…/stream.m3u8"></label>
      <button class="btn btn-naranja" onclick="crearCamara()">Guardar cámara</button>
      <p class="nota">La URL se guarda como referencia/configuración: la foto se pide desde la tablet cuando está en la red del taller. El video en vivo (HLS/WebRTC) es fase 2.</p>
    </details>
    <div class="panel"><h3>Registradas</h3>
      ${cams.map((c) => `<p><b>${esc(c.nombre)}</b> · ${esc(c.zona || '')} ${c.es_acceso ? '· ACCESO' : ''} ${c.estacion_nombre ? '· ' + esc(c.estacion_nombre) : ''} · ${c.activa ? 'activa' : 'inactiva'} · <span class="nota">${esc(c.url_snapshot || 'sin URL')}</span>
        <button class="btn btn-chico" onclick="borrarCamara(${c.id})">Quitar</button></p>`).join('') || '<p class="nota">Ninguna.</p>'}
    </div>`;
  refrescarCamaras();
  clearInterval(camTimer);
  camTimer = setInterval(() => { if (vistaActual === 'camaras') refrescarCamaras(); else clearInterval(camTimer); }, 5000);
}
function refrescarCamaras() {
  document.querySelectorAll('img[data-cam]').forEach((img) => {
    const sep = img.dataset.url.includes('?') ? '&' : '?';
    img.src = img.dataset.url + sep + '_t=' + Date.now();
  });
}
function camaraSinSenal(img) {
  const div = document.createElement('div');
  div.className = 'sin-senal'; div.textContent = 'Sin señal';
  img.replaceWith(div);
}
async function ampliarCamara(id) {
  const cams = await api('/api/camaras');
  const c = cams.find((x) => x.id === id);
  if (!c) return;
  $('cam-ampliada').innerHTML = `<div class="camara" style="margin-bottom:16px">
    ${c.url_snapshot ? `<img data-cam="${c.id}" data-url="${esc(c.url_snapshot)}">` : '<div class="sin-senal">Sin URL</div>'}
    <div class="pie"><b>${esc(c.nombre)} · ${esc(c.zona || '')}</b><button class="btn btn-chico" onclick="$('cam-ampliada').innerHTML=''">Cerrar</button></div></div>`;
  refrescarCamaras();
}
async function crearCamara() {
  try {
    await api('/api/camaras', 'POST', {
      nombre: $('cam-nombre').value, zona: $('cam-zona').value, url_snapshot: $('cam-url').value,
      url_hls: $('cam-hls').value, es_acceso: $('cam-acceso').checked,
      estacion_id: $('cam-estacion').value ? Number($('cam-estacion').value) : null,
    });
    irA('camaras');
  } catch (e) { falla(e); }
}
async function borrarCamara(id) {
  if (!confirm('¿Quitar esta cámara?')) return;
  try { await api('/api/camaras/' + id, 'DELETE'); irA('camaras'); } catch (e) { falla(e); }
}

// --------------------------- desglose de trabajo -----------------------------
async function vistaDesglose(tipo, id) {
  const d = await api(`/api/${tipo === 'orden' ? 'ordenes' : 'cotizaciones'}/${id}/desglose`);
  const filaTrabajo = (r) => `<tr><td>${esc(r.descripcion)}${r.categoria ? `<div class="nota">${esc(r.categoria)}</div>` : ''}</td><td class="derecha">${r.cantidad}</td><td class="derecha">${fmt(r.precio_unitario)}</td><td class="derecha monto">${fmt(r.importe)}</td>${tipo === 'orden' ? `<td>${r.hecho === true ? '<span class="chip verde">HECHO</span>' : r.hecho === false ? '<span class="chip rojo">NO HECHO</span>' : '<span class="chip amarillo">Sin marcar</span>'}${r.hecho_nota ? `<div class="nota">${esc(r.hecho_nota)}</div>` : ''}</td>` : ''}</tr>`;
  $('contenido').innerHTML = `
    <div class="no-imprimir acciones">
      <button class="btn btn-chico" onclick="${tipo === 'orden' ? `abrirOrden(${id})` : `abrirCotizacion(${id})`}">← Volver</button>
      <button class="btn btn-naranja" onclick="window.print()">Imprimir / compartir (PDF)</button>
    </div>
    <div class="panel desglose">
      <h2 style="text-align:center">${esc(d.negocio || negocioNombre)}</h2>
      <h3 style="text-align:center">Desglose de trabajo · ${tipo === 'orden' ? 'Orden' : 'Cotización'} ${esc(d.folio)}</h3>
      <p>Cliente: <b>${esc(d.cliente)}</b> · Vehículo: <b>${esc(d.vehiculo)}</b>${d.mecanico ? ' · Mecánico: ' + esc(d.mecanico) : ''} · Fecha: ${fechaHora(d.fecha)} · Estado: ${esc(d.estado)}</p>
      ${d.falla_reportada ? `<p><b>Falla reportada:</b> ${esc(d.falla_reportada)}</p>` : ''}
      ${d.diagnostico ? `<p><b>Diagnóstico:</b> ${esc(d.diagnostico)}</p>` : ''}
      <h3>Mano de obra</h3>
      <table><tr><th>Trabajo</th><th class="derecha">Cant.</th><th class="derecha">Precio</th><th class="derecha">Importe</th>${tipo === 'orden' ? '<th>¿Hecho?</th>' : ''}</tr>
      ${d.trabajos.map(filaTrabajo).join('') || '<tr><td colspan="5" class="nota">Sin trabajos.</td></tr>'}
      <tr><td colspan="3" class="derecha"><b>Subtotal mano de obra</b></td><td class="derecha monto"><b>${fmt(d.subtotal_mano_obra)}</b></td>${tipo === 'orden' ? '<td></td>' : ''}</tr></table>
      <h3>Refacciones</h3>
      <table><tr><th>Pieza</th><th class="derecha">Cant.</th><th class="derecha">Precio unitario</th><th class="derecha">Importe</th>${tipo === 'orden' ? '<th>¿Hecho?</th>' : ''}</tr>
      ${d.refacciones.map(filaTrabajo).join('') || '<tr><td colspan="5" class="nota">Sin refacciones.</td></tr>'}
      <tr><td colspan="3" class="derecha"><b>Subtotal refacciones</b></td><td class="derecha monto"><b>${fmt(d.subtotal_refacciones)}</b></td>${tipo === 'orden' ? '<td></td>' : ''}</tr></table>
      <p style="font-size:1.3em;text-align:right">TOTAL: <b>${fmt(d.total)}</b></p>
      ${tipo === 'orden' ? `<p style="text-align:right" class="nota">Total por trabajo HECHO: <b>${fmt(d.total_hecho)}</b> (lo no hecho no se cobra)</p>` : ''}
    </div>`;
}

// --------------------- lista de precios + importación ------------------------
// Vista previa de CSV en el navegador (mismo criterio que el servidor:
// primera fila = encabezados). La importación real la hace el servidor.
function parseCSVLocal(texto) {
  const filas = []; let fila = [], campo = '', q = false;
  const s = String(texto || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === ';') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); campo = ''; filas.push(fila); fila = []; }
    else if (c !== '\r') campo += c;
  }
  fila.push(campo); filas.push(fila);
  return filas.filter((f) => f.some((c) => String(c).trim() !== ''));
}
function bloqueImportar(prefijo, titulo, columnas, ejemplo) {
  return `<div class="panel"><h3>Importar ${titulo} por CSV</h3>
    <p class="nota">Formato: primera fila con encabezados <b>${columnas}</b>. Si el código ya existe, se ACTUALIZA (no se duplica).<br>Ejemplo: <code>${ejemplo}</code></p>
    <label>Archivo CSV<input id="${prefijo}-archivo" type="file" accept=".csv,text/csv,text/plain" onchange="leerArchivoCSV('${prefijo}')"></label>
    <label>…o pega aquí el contenido del CSV<textarea id="${prefijo}-csv" rows="6" placeholder="${columnas}"></textarea></label>
    <div class="acciones">
      <button class="btn" onclick="previsualizarCSV('${prefijo}')">Vista previa</button>
      <button class="btn btn-naranja" onclick="importarCSV('${prefijo}')">Importar</button>
    </div>
    <div id="${prefijo}-previa"></div><div id="${prefijo}-resultado"></div>
  </div>`;
}
async function leerArchivoCSV(prefijo) {
  const f = $(prefijo + '-archivo').files[0]; if (!f) return;
  $(prefijo + '-csv').value = await f.text();
  previsualizarCSV(prefijo);
}
function previsualizarCSV(prefijo) {
  const filas = parseCSVLocal($(prefijo + '-csv').value);
  const div = $(prefijo + '-previa');
  if (!filas.length) { div.innerHTML = '<p class="nota">Nada que previsualizar.</p>'; return; }
  div.innerHTML = `<p class="nota">Vista previa: ${filas.length - 1} fila(s) de datos.</p>
    <table>${filas.slice(0, 11).map((f, i) => `<tr>${f.map((c) => i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>
    ${filas.length > 11 ? '<p class="nota">… y ' + (filas.length - 11) + ' fila(s) más.</p>' : ''}`;
}
async function importarCSV(prefijo) {
  const ruta = prefijo === 'imp-precios' ? '/api/precios/importar' : '/api/inventario/importar';
  try {
    const r = await api(ruta, 'POST', { csv: $(prefijo + '-csv').value });
    $(prefijo + '-resultado').innerHTML = `<div class="aviso aviso-verde">Importación terminada: <b>${r.insertados}</b> nuevo(s), <b>${r.actualizados}</b> actualizado(s), <b>${r.errores.length}</b> error(es) de ${r.total_filas} fila(s).</div>
      ${r.errores.length ? '<ul>' + r.errores.map((e) => `<li>Línea ${e.linea}: ${esc(e.error)}</li>`).join('') + '</ul>' : ''}`;
    toast('Importación lista: ' + r.insertados + ' nuevos, ' + r.actualizados + ' actualizados.');
    if (prefijo === 'imp-precios') vistaPrecios(); else irA('inventario');
  } catch (e) { falla(e); }
}
async function vistaPrecios() {
  await cargarCatalogos();
  const lista = cachePrecios;
  $('contenido').innerHTML = `
    <h2>Servicios y precios</h2>
    <p class="nota">Lista de precios de servicios (mano de obra) y refacciones. De aquí toman precios las cotizaciones y las órdenes. La categoría es el tipo de trabajo (especialidad).</p>
    <div class="panel"><h3>Alta manual</h3>
      <div class="fila">
        <label>Tipo<select id="lp-tipo"><option value="mano_obra">Mano de obra / servicio</option><option value="refaccion">Refacción</option></select></label>
        <label>Descripción<input id="lp-desc" placeholder="Ej. Cambio de amortiguadores"></label>
        <label>Código (llave, no se duplica)<input id="lp-codigo" placeholder="Ej. SUSP-001"></label>
      </div>
      <div class="fila">
        <label>Categoría / tipo de trabajo<select id="lp-cat"><option value="">— sin categoría —</option>${optsEspecialidades()}</select></label>
        <label>Costo<input id="lp-costo" type="number" min="0" step="any"></label>
        <label>Precio<input id="lp-precio" type="number" min="0" step="any"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearPrecio()">Agregar</button></span>
      </div>
    </div>
    ${bloqueImportar('imp-precios', 'la lista de precios', 'tipo,descripcion,codigo,costo,precio,categoria', 'mano_obra,Cambio de amortiguadores,SUSP-001,0,1800,Suspensión')}
    <div class="panel"><table>
      <tr><th>Tipo</th><th>Descripción</th><th>Código</th><th>Categoría</th><th class="derecha">Costo</th><th class="derecha">Precio</th><th></th></tr>
      ${lista.map((p) => `<tr><td>${p.tipo === 'refaccion' ? 'Refacción' : 'Mano de obra'}</td><td>${esc(p.descripcion)}</td><td>${esc(p.codigo || '—')}</td><td>${esc(p.categoria || '—')}</td>
        <td class="derecha">${fmt(p.costo)}</td><td class="derecha monto">${fmt(p.precio)}</td>
        <td><button class="btn btn-chico" onclick="editarPrecio(${p.id})">Editar precio</button>
        <button class="btn btn-chico" onclick="borrarPrecio(${p.id})">Quitar</button></td></tr>`).join('')}
    </table>${lista.length ? '' : '<p class="nota">Lista vacía: agrega a mano o importa el CSV.</p>'}</div>`;
}
async function crearPrecio() {
  try {
    await api('/api/precios', 'POST', {
      tipo: $('lp-tipo').value, descripcion: $('lp-desc').value, codigo: $('lp-codigo').value,
      categoria: $('lp-cat').value, costo: parseFloat($('lp-costo').value) || 0, precio: parseFloat($('lp-precio').value) || 0,
    });
    toast('Precio agregado.'); vistaPrecios();
  } catch (e) { falla(e); }
}
async function editarPrecio(id) {
  const nuevo = prompt('Nuevo precio ($):'); if (nuevo === null) return;
  try { await api('/api/precios/' + id, 'PUT', { precio: parseFloat(nuevo) }); vistaPrecios(); } catch (e) { falla(e); }
}
async function borrarPrecio(id) {
  if (!confirm('¿Quitar este precio de la lista?')) return;
  try { await api('/api/precios/' + id, 'DELETE'); vistaPrecios(); } catch (e) { falla(e); }
}

// ------------------------------- estaciones ----------------------------------
async function vistaEstaciones() {
  const estaciones = await api('/api/estaciones');
  $('contenido').innerHTML = `
    <h2>Estaciones de trabajo (bahías / rampas)</h2>
    <div class="panel"><div class="fila">
      <label>Nombre o número<input id="est-nombre" placeholder="Ej. Bahía 1 / Rampa 2"></label>
      <span class="no-crece"><button class="btn btn-naranja" onclick="crearEstacion()">Agregar estación</button></span>
    </div></div>
    <div class="tarjetas">
      ${estaciones.map((e) => `<div class="tarjeta ${e.ocupada ? 'naranja' : 'verde'}">
        <div class="titulo">${esc(e.nombre)} ${e.activa ? '' : '(inactiva)'}</div>
        ${e.camara && e.camara.url_snapshot ? `<img class="cam-estacion" data-camurl="${esc(e.camara.url_snapshot)}" alt="" onerror="this.remove()">` : ''}
        ${e.ocupada ? `<div><b>${esc(e.orden_actual.vehiculo_texto)}</b></div><div class="nota">Orden ${esc(e.orden_actual.folio)} · ${ESTADOS[e.orden_actual.estado] || e.orden_actual.estado}${e.orden_actual.mecanico_nombre ? ' · ' + esc(e.orden_actual.mecanico_nombre) : ''}</div>
          <button class="btn btn-chico" onclick="abrirOrden(${e.orden_actual.orden_id})">Abrir orden</button>`
        : '<div class="cifra" style="font-size:1.2em">Libre</div>'}
        <div class="acciones">
          <button class="btn btn-chico" onclick="renombrarEstacion(${e.id})">Renombrar</button>
          <button class="btn btn-chico" onclick="toggleEstacion(${e.id}, ${e.activa ? 'false' : 'true'})">${e.activa ? 'Desactivar' : 'Activar'}</button>
          <button class="btn btn-chico" onclick="borrarEstacion(${e.id})">Quitar</button>
        </div>
      </div>`).join('') || '<p class="nota">Sin estaciones todavía.</p>'}
    </div>
    <p class="nota">La cámara de cada estación se liga en la vista «Cámaras» (campo «Estación»). Sin cámara, la tarjeta simplemente no muestra imagen.</p>`;
  document.querySelectorAll('img.cam-estacion').forEach((img) => { const u = img.dataset.camurl; if (u) img.src = u + (u.includes('?') ? '&' : '?') + '_t=' + Date.now(); });
}
async function crearEstacion() {
  try { await api('/api/estaciones', 'POST', { nombre: $('est-nombre').value }); vistaEstaciones(); } catch (e) { falla(e); }
}
async function renombrarEstacion(id) {
  const n = prompt('Nuevo nombre de la estación:'); if (!n) return;
  try { await api('/api/estaciones/' + id, 'PUT', { nombre: n }); vistaEstaciones(); } catch (e) { falla(e); }
}
async function toggleEstacion(id, activa) {
  try { await api('/api/estaciones/' + id, 'PUT', { activa }); vistaEstaciones(); } catch (e) { falla(e); }
}
async function borrarEstacion(id) {
  if (!confirm('¿Quitar esta estación?')) return;
  try { await api('/api/estaciones/' + id, 'DELETE'); vistaEstaciones(); } catch (e) { falla(e); }
}

// ------------------------------- reportes ------------------------------------
async function vistaReportes() {
  await cargarCatalogos();
  const mes = new Date().toISOString().slice(0, 7);
  const filtroEsp = ($('rep-esp') && $('rep-esp').value) || '';
  const [resumen, mecs, clientes] = await Promise.all([
    api('/api/reportes/mes?mes=' + mes),
    api('/api/reportes/mecanicos?mes=' + mes + (filtroEsp ? '&especialidad=' + encodeURIComponent(filtroEsp) : '')),
    api('/api/reportes/clientes'),
  ]);
  $('contenido').innerHTML = `
    <h2>Reportes · ${esc(mes)}</h2>
    <div class="tarjetas">
      <div class="tarjeta verde"><div class="titulo">Ingresos</div><div class="cifra">${fmt(resumen.ingresos)}</div></div>
      <div class="tarjeta roja"><div class="titulo">Egresos</div><div class="cifra">${fmt(resumen.egresos)}</div></div>
      <div class="tarjeta naranja"><div class="titulo">Diferencia</div><div class="cifra">${fmt(resumen.diferencia)}</div></div>
      <div class="tarjeta"><div class="titulo">Órdenes creadas / entregadas</div><div class="cifra">${resumen.ordenes_creadas} / ${resumen.ordenes_entregadas}</div>
        <div class="nota">Facturado en entregadas: ${fmt(resumen.facturado_entregado)}</div></div>
    </div>
    <div class="panel"><h3>Por mecánico</h3>
      <div class="fila no-imprimir"><label>Filtrar por especialidad<select id="rep-esp" onchange="vistaReportes()"><option value="">— todas —</option>${optsEspecialidades(filtroEsp)}</select></label></div>
      <table>
      <tr><th>Mecánico</th><th>Especialidad</th><th class="derecha">Órdenes entregadas</th><th class="derecha">Mano de obra generada</th><th class="derecha">Órdenes activas</th></tr>
      ${mecs.mecanicos.map((x) => `<tr><td>${esc(x.mecanico.nombre)}</td><td>${esc(x.mecanico.especialidad || '—')}</td><td class="derecha">${x.ordenes_entregadas}</td><td class="derecha monto">${fmt(x.mano_obra_generada)}</td><td class="derecha">${x.ordenes_activas}</td></tr>`).join('')}
    </table></div>
    <div class="panel"><h3>Por cliente</h3><table>
      <tr><th>Cliente</th><th class="derecha">Órdenes</th><th class="derecha">Total en órdenes</th><th class="derecha">Saldo pendiente</th></tr>
      ${clientes.map((x) => `<tr><td>${esc(x.cliente.nombre)}</td><td class="derecha">${x.num_ordenes}</td><td class="derecha">${fmt(x.total_ordenes)}</td><td class="derecha monto">${fmt(x.saldo_pendiente)}</td></tr>`).join('')}
    </table>
    <button class="btn" onclick="descargarCSV('${mes}')">Exportar ingresos/egresos del mes (CSV)</button></div>`;
}
async function descargarCSV(mes) {
  const r = await fetch('/api/export/dinero?mes=' + mes, { headers: { Authorization: 'Bearer ' + token } });
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'dinero-' + mes + '.csv'; a.click();
}

// --------------------------- usuarios y mecánicos ----------------------------
async function vistaUsuarios() {
  await cargarCatalogos();
  const [usuarios, mecanicos, cfgNeg, cfgAcc] = await Promise.all([api('/api/usuarios'), api('/api/mecanicos'), api('/api/config/negocio'), api('/api/config/acceso').catch(() => ({ acceso_abierto: false }))]);
  $('contenido').innerHTML = `
    <h2>Usuarios y mecánicos</h2>
    <div class="panel"><h3>Negocio</h3>
      <div class="fila">
        <label>Nombre del negocio<input id="neg-nombre" value="${esc(cfgNeg.negocio)}"></label>
        ${yo.rol === 'admin' ? '<span class="no-crece"><button class="btn btn-naranja" onclick="guardarNegocio()">Guardar nombre</button></span>' : '<span class="nota">Solo el admin lo cambia.</span>'}
      </div>
      <p class="nota">Sale en el encabezado, la pantalla de acceso, el desglose de trabajo y el reporte de cierre.</p>
    </div>
    <div class="panel"><h3>Acceso abierto (sin login)</h3>
      <p>Estado actual: <b>${cfgAcc.acceso_abierto ? '<span class="punto p-verde"></span>ENCENDIDO — la app NO pide usuario ni contraseña' : '<span class="punto p-rojo"></span>APAGADO — la app pide login normal'}</b></p>
      <p class="nota">Con el acceso abierto, quien abra la liga entra directo como administrador «Acceso libre» y todo queda registrado a ese nombre. Apágalo para volver al login con los usuarios de abajo (sus contraseñas no cambian).</p>
      ${yo.rol === 'admin' ? (cfgAcc.acceso_abierto
        ? '<button class="btn btn-naranja" onclick="cambiarAccesoAbierto(false)">Apagar acceso abierto (volver al login)</button>'
        : '<button class="btn btn-naranja" onclick="cambiarAccesoAbierto(true)">Encender acceso abierto (sin login)</button>')
        : '<p class="nota">Solo el administrador cambia el acceso.</p>'}
    </div>
    <div class="panel"><h3>Especialidades</h3>
      ${cacheEspecialidades.map((e) => `<p><b>${esc(e.nombre)}</b> <button class="btn btn-chico" onclick="borrarEspecialidad(${e.id})">Quitar</button></p>`).join('')}
      <div class="fila">
        <label>Nueva especialidad<input id="esp-nombre" placeholder="Ej. Eléctrico / Frenos"></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearEspecialidad()">Agregar</button></span>
      </div>
    </div>
    <div class="panel"><h3>Usuarios con acceso</h3>
      ${usuarios.map((u) => `<p><b>${esc(u.username)}</b> · ${esc(u.rol)} ${u.soy_yo ? '(tú)' : ''}
        ${!u.soy_yo && yo.rol === 'admin' ? `<button class="btn btn-chico" onclick="borrarUsuario(${u.id})">Quitar</button>` : ''}</p>`).join('')}
      ${yo.rol === 'admin' ? `<div class="fila">
        <label>Nuevo usuario<input id="u-nombre"></label>
        <label>Contraseña<input id="u-pass" type="password"></label>
        <label>Rol<select id="u-rol"><option value="usuario">usuario</option><option value="admin">admin</option></select></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearUsuario()">Crear usuario</button></span></div>` : '<p class="nota">Solo el administrador crea usuarios.</p>'}
      ${yo.acceso_libre ? '<p class="nota">Estás en acceso libre (sin login): no hay contraseña que cambiar.</p>' : `<div class="fila">
        <label>Mi contraseña actual<input id="u-actual" type="password"></label>
        <label>Mi contraseña nueva<input id="u-nueva" type="password"></label>
        <span class="no-crece"><button class="btn" onclick="cambiarMiPassword()">Cambiar mi contraseña</button></span>
      </div>`}
    </div>
    <div class="panel"><h3>Mecánicos (personal del taller)</h3>
      ${mecanicos.map((m) => `<p><b>${esc(m.nombre)}</b> · ${esc(m.telefono || '')} · ${esc(m.especialidad || 'sin especialidad')} · ${m.activo ? 'activo' : 'inactivo'} ${m.user_id ? '· con login' : '· sin login'}
        <button class="btn btn-chico" onclick="toggleMecanico(${m.id}, ${m.activo ? 'false' : 'true'})">${m.activo ? 'Desactivar' : 'Activar'}</button>
        <select id="mec-esp-${m.id}" style="width:auto;display:inline-block;min-height:40px">${['', ...cacheEspecialidades.map((e) => e.nombre)].map((n) => `<option value="${esc(n)}" ${n === (m.especialidad || '') ? 'selected' : ''}>${n || '— especialidad —'}</option>`).join('')}</select>
        <button class="btn btn-chico" onclick="guardarEspecialidadMecanico(${m.id})">Guardar especialidad</button></p>`).join('')}
      <div class="fila">
        <label>Nombre<input id="mec-nombre"></label>
        <label>Teléfono<input id="mec-tel"></label>
        <label>Especialidad<select id="mec-especialidad"><option value="">— sin especialidad —</option>${optsEspecialidades()}</select></label>
        <label>Login (opcional)<select id="mec-user"><option value="">— sin login —</option>${usuarios.map((u) => `<option value="${u.id}">${esc(u.username)}</option>`).join('')}</select></label>
        <span class="no-crece"><button class="btn btn-naranja" onclick="crearMecanico()">Agregar mecánico</button></span>
      </div>
    </div>`;
}
async function guardarNegocio() {
  try {
    const r = await api('/api/config/negocio', 'PUT', { nombre: $('neg-nombre').value });
    negocioNombre = r.negocio; cargarNegocio(); toast('Nombre del negocio guardado: ' + r.negocio);
  } catch (e) { falla(e); }
}
async function cambiarAccesoAbierto(encender) {
  if (!encender && !confirm('¿Apagar el acceso abierto? La app volverá a pedir usuario y contraseña (el login normal). Si estás en acceso libre, tendrás que entrar con un usuario.')) return;
  try {
    const r = await api('/api/config/acceso', 'PUT', { acceso_abierto: encender });
    toast(r.acceso_abierto ? 'Acceso abierto ENCENDIDO: la app ya no pide login.' : 'Acceso abierto APAGADO: vuelve el login normal.');
    setTimeout(() => location.reload(), 900);
  } catch (e) { falla(e); }
}
async function crearEspecialidad() {
  try { await api('/api/especialidades', 'POST', { nombre: $('esp-nombre').value }); irA('usuarios'); } catch (e) { falla(e); }
}
async function borrarEspecialidad(id) {
  if (!confirm('¿Quitar esta especialidad del catálogo? Los mecánicos que la tengan quedan con el texto, pero ya no estará en la lista.')) return;
  try { await api('/api/especialidades/' + id, 'DELETE'); irA('usuarios'); } catch (e) { falla(e); }
}
async function guardarEspecialidadMecanico(id) {
  try { await api('/api/mecanicos/' + id, 'PUT', { especialidad: $('mec-esp-' + id).value }); toast('Especialidad guardada.'); irA('usuarios'); } catch (e) { falla(e); }
}
async function crearUsuario() {
  try { await api('/api/usuarios', 'POST', { username: $('u-nombre').value, password: $('u-pass').value, rol: $('u-rol').value }); irA('usuarios'); } catch (e) { falla(e); }
}
async function borrarUsuario(id) {
  if (!confirm('¿Quitar este usuario?')) return;
  try { await api('/api/usuarios/' + id, 'DELETE'); irA('usuarios'); } catch (e) { falla(e); }
}
async function cambiarMiPassword() {
  try { await api('/api/usuarios/mi-password', 'POST', { password_actual: $('u-actual').value, password_nueva: $('u-nueva').value }); toast('Contraseña cambiada.'); } catch (e) { falla(e); }
}
async function crearMecanico() {
  try {
    await api('/api/mecanicos', 'POST', { nombre: $('mec-nombre').value, telefono: $('mec-tel').value, especialidad: $('mec-especialidad').value, user_id: $('mec-user').value ? Number($('mec-user').value) : null });
    irA('usuarios');
  } catch (e) { falla(e); }
}
async function toggleMecanico(id, activo) {
  try { await api('/api/mecanicos/' + id, 'PUT', { activo }); irA('usuarios'); } catch (e) { falla(e); }
}

arranque();

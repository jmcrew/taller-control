// Control Total — Taller Mecánico (v1)
// App web propia para la tablet central del taller: órdenes de trabajo,
// clientes y vehículos, modelos, cotizaciones, cotización de refacciones,
// inventario, ingresos/egresos, cobros y rastreo de pagos, pagos pendientes,
// conciliación de depósitos, entradas y salidas (vehículos y personal) y
// reportes. Node + Express + SQLite (node:sqlite). Única dependencia: express.
// El dinero se calcula SIEMPRE en el servidor (centavos evitados con
// redondeo a 2 decimales en cada total).
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3300;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const sql = new DatabaseSync(path.join(DATA_DIR, 'taller.db'));
const db = {
  run: (q, p = []) => sql.prepare(q).run(...p),
  get: (q, p = []) => sql.prepare(q).get(...p),
  all: (q, p = []) => sql.prepare(q).all(...p),
};
const now = () => new Date().toISOString();
const hoyISO = () => new Date().toISOString().slice(0, 10);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, def = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : def; };
function fechaValida(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f))) return false;
  const d = new Date(String(f) + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === String(f);
}

// ------------------------------- esquema -----------------------------------
db.run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT, expires_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, rol TEXT NOT NULL DEFAULT 'usuario', created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS mecanicos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, telefono TEXT,
  activo INTEGER NOT NULL DEFAULT 1, user_id INTEGER, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, telefono TEXT,
  correo TEXT, notas TEXT, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS modelos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, marca TEXT NOT NULL, modelo TEXT NOT NULL,
  created_at TEXT, UNIQUE(marca, modelo))`);
db.run(`CREATE TABLE IF NOT EXISTS vehiculos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL, marca TEXT,
  modelo TEXT, anio INTEGER, placas TEXT, vin TEXT, color TEXT,
  kilometraje REAL, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS ordenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, folio TEXT UNIQUE NOT NULL,
  cliente_id INTEGER NOT NULL, vehiculo_id INTEGER NOT NULL, mecanico_id INTEGER,
  estado TEXT NOT NULL DEFAULT 'recepcion', falla_reportada TEXT, diagnostico TEXT,
  fecha_compromiso TEXT, created_at TEXT, updated_at TEXT, entregada_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS orden_renglones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, orden_id INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'mano_obra', descripcion TEXT NOT NULL,
  cantidad REAL NOT NULL DEFAULT 1, precio_unitario REAL NOT NULL DEFAULT 0,
  inventario_id INTEGER, hecho INTEGER, hecho_por TEXT, hecho_nota TEXT,
  hecho_at TEXT, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS fotos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, entidad TEXT NOT NULL, entidad_id INTEGER NOT NULL,
  foto_path TEXT NOT NULL, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS cotizaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, folio TEXT UNIQUE NOT NULL,
  cliente_id INTEGER NOT NULL, vehiculo_id INTEGER, estado TEXT NOT NULL DEFAULT 'borrador',
  notas TEXT, orden_id INTEGER, created_at TEXT, updated_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS cotizacion_renglones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cotizacion_id INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'mano_obra', descripcion TEXT NOT NULL,
  cantidad REAL NOT NULL DEFAULT 1, precio_unitario REAL NOT NULL DEFAULT 0,
  inventario_id INTEGER, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS cot_refacciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, descripcion TEXT,
  cotizacion_id INTEGER, orden_id INTEGER, estado TEXT NOT NULL DEFAULT 'cotizando',
  created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS cot_refaccion_opciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cot_refaccion_id INTEGER NOT NULL,
  proveedor TEXT NOT NULL, precio REAL NOT NULL DEFAULT 0, disponibilidad TEXT,
  tiempo_entrega TEXT, elegida INTEGER NOT NULL DEFAULT 0, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS inventario (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, sku TEXT,
  costo REAL NOT NULL DEFAULT 0, precio REAL NOT NULL DEFAULT 0,
  existencia REAL NOT NULL DEFAULT 0, minimo REAL NOT NULL DEFAULT 0,
  proveedor TEXT, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS inventario_movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, inventario_id INTEGER NOT NULL,
  tipo TEXT NOT NULL, cantidad REAL NOT NULL DEFAULT 0, motivo TEXT,
  orden_id INTEGER, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, concepto TEXT NOT NULL,
  categoria TEXT, monto REAL NOT NULL DEFAULT 0, metodo TEXT NOT NULL DEFAULT 'efectivo',
  orden_id INTEGER, cliente_id INTEGER, fecha TEXT NOT NULL, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS cuentas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL,
  orden_id INTEGER, cotizacion_id INTEGER, total REAL NOT NULL DEFAULT 0,
  fecha_compromiso TEXT, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS pagos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cuenta_id INTEGER, orden_id INTEGER,
  cliente_id INTEGER NOT NULL, monto REAL NOT NULL DEFAULT 0,
  metodo TEXT NOT NULL DEFAULT 'efectivo', fecha TEXT NOT NULL,
  concepto TEXT, deposito_id INTEGER, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS depositos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, banco TEXT,
  monto REAL NOT NULL DEFAULT 0, referencia TEXT, pago_id INTEGER, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS bitacora_vehiculos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, vehiculo_id INTEGER NOT NULL,
  orden_id INTEGER, entrada_at TEXT NOT NULL, salida_at TEXT,
  km_entrada REAL, km_salida REAL, nivel_gasolina TEXT,
  recibe TEXT, entrega TEXT, conformidad TEXT, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS registro_personal (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mecanico_id INTEGER NOT NULL,
  fecha TEXT NOT NULL, entrada_at TEXT, salida_at TEXT, created_at TEXT)`);
// Liberación con «imagen de satisfacción» (agregado de Jan): la salida del
// vehículo guarda la foto del cliente recibiendo su carro, un indicador
// (satisfecho/normal/inconforme) y nota. La foto es REQUISITO para cerrar
// la liberación; solo un admin puede omitirla, con motivo registrado.
for (const col of ['satisfaccion TEXT', 'satisfaccion_nota TEXT', 'foto_satisfaccion_id INTEGER', 'satisfaccion_omitida INTEGER DEFAULT 0', 'satisfaccion_motivo TEXT']) {
  try { db.run('ALTER TABLE bitacora_vehiculos ADD COLUMN ' + col); } catch (e) { /* ya existe */ }
}

// ------------------------------ utilidades ---------------------------------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const calc = crypto.scryptSync(pw, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calc, 'hex'));
}
function getSetting(k) { const r = db.get('SELECT value FROM settings WHERE key = ?', [k]); return r ? r.value : null; }
function setSetting(k, v) { db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, String(v)]); }
function siguienteFolio(prefijo, key) {
  const n = (parseInt(getSetting(key) || '0', 10) || 0) + 1;
  setSetting(key, n);
  return prefijo + '-' + String(n).padStart(4, '0');
}
function contarUsuarios() { const r = db.get('SELECT COUNT(*) AS n FROM users'); return r ? r.n : 0; }
function buscarUsuario(username) { return db.get('SELECT * FROM users WHERE username = ? COLLATE NOCASE', [String(username || '').trim()]); }
function crearSesion(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  db.run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [token, userId, now(), expires]);
  return token;
}
function getSession(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const s = db.get('SELECT * FROM sessions WHERE token = ?', [token]);
  if (!s) return null;
  if (s.expires_at && s.expires_at < now()) { db.run('DELETE FROM sessions WHERE token = ?', [token]); return null; }
  return s;
}
function requireAuth(req, res, next) {
  const s = getSession(req);
  if (!s) {
    // Acceso abierto (sin login): entra como administrador «Acceso libre».
    if (accesoAbierto()) {
      req.session = null; req.userId = null; req.accesoLibre = true;
      req.user = { ...USUARIO_ACCESO_LIBRE };
      return next();
    }
    return res.status(401).json({ error: 'Sesión requerida' });
  }
  req.session = s; req.userId = s.user_id; req.accesoLibre = false;
  const u = db.get('SELECT id, username, rol FROM users WHERE id = ?', [s.user_id]);
  req.user = u || { id: s.user_id, username: '?', rol: 'usuario' };
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo el administrador puede hacer esto' });
  next();
}
function guardarBase64(base64, ext) {
  if (!base64) return null;
  const limpio = String(base64).replace(/^data:[^;]+;base64,/, '');
  if (!limpio) return null;
  const nombre = crypto.randomBytes(12).toString('hex') + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, nombre), Buffer.from(limpio, 'base64'));
  return nombre;
}
const METODOS = ['efectivo', 'tarjeta', 'transferencia'];
function metodoValido(m) { return METODOS.includes(m) ? m : 'efectivo'; }

// --------------------------- lógica de dominio ------------------------------
const ESTADOS_ORDEN = ['recepcion', 'diagnostico', 'cotizacion', 'autorizacion', 'reparacion', 'listo', 'entregado', 'cancelada'];

function totalOrden(ordenId) {
  const r = db.get('SELECT COALESCE(SUM(cantidad * precio_unitario), 0) AS t FROM orden_renglones WHERE orden_id = ?', [ordenId]);
  return round2(r ? r.t : 0);
}
function totalCotizacion(cotId) {
  const r = db.get('SELECT COALESCE(SUM(cantidad * precio_unitario), 0) AS t FROM cotizacion_renglones WHERE cotizacion_id = ?', [cotId]);
  return round2(r ? r.t : 0);
}
function avanceOrden(ordenId) {
  const r = db.get(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN hecho = 1 THEN 1 ELSE 0 END) AS hechos,
    SUM(CASE WHEN hecho = 0 THEN 1 ELSE 0 END) AS no_hechos,
    SUM(CASE WHEN hecho IS NULL THEN 1 ELSE 0 END) AS sin_marcar
    FROM orden_renglones WHERE orden_id = ?`, [ordenId]);
  return { total: r.total || 0, hechos: r.hechos || 0, no_hechos: r.no_hechos || 0, sin_marcar: r.sin_marcar || 0 };
}
function pagadoCuenta(cuenta) {
  let p = 0;
  const directos = db.get('SELECT COALESCE(SUM(monto),0) AS t FROM pagos WHERE cuenta_id = ?', [cuenta.id]);
  p += directos ? directos.t : 0;
  if (cuenta.orden_id) {
    const anticipos = db.get('SELECT COALESCE(SUM(monto),0) AS t FROM pagos WHERE orden_id = ? AND cuenta_id IS NULL', [cuenta.orden_id]);
    p += anticipos ? anticipos.t : 0;
  }
  return round2(p);
}
function decorarCuenta(c) {
  const pagado = pagadoCuenta(c);
  const saldo = round2(c.total - pagado);
  const hoy = hoyISO();
  const vencida = saldo > 0.005 && c.fecha_compromiso && c.fecha_compromiso < hoy;
  const diasAtraso = vencida ? Math.round((new Date(hoy) - new Date(c.fecha_compromiso)) / 86400000) : 0;
  let semaforo = 'al_corriente';
  if (saldo <= 0.005) semaforo = 'saldada';
  else if (vencida) semaforo = 'vencido';
  else if (c.fecha_compromiso && Math.round((new Date(c.fecha_compromiso) - new Date(hoy)) / 86400000) <= 3) semaforo = 'por_vencer';
  const cliente = db.get('SELECT nombre FROM clientes WHERE id = ?', [c.cliente_id]);
  const orden = c.orden_id ? db.get('SELECT folio FROM ordenes WHERE id = ?', [c.orden_id]) : null;
  return {
    ...c, pagado, saldo,
    estado: saldo <= 0.005 ? 'saldada' : (vencida ? 'vencida' : 'abierta'),
    dias_atraso: diasAtraso, semaforo,
    cliente_nombre: cliente ? cliente.nombre : '',
    orden_folio: orden ? orden.folio : null,
  };
}
function decorarOrden(o) {
  const cliente = db.get('SELECT nombre FROM clientes WHERE id = ?', [o.cliente_id]);
  const veh = db.get('SELECT marca, modelo, anio, placas FROM vehiculos WHERE id = ?', [o.vehiculo_id]);
  const mec = o.mecanico_id ? db.get('SELECT nombre FROM mecanicos WHERE id = ?', [o.mecanico_id]) : null;
  const est = o.estacion_id ? db.get('SELECT nombre FROM estaciones WHERE id = ?', [o.estacion_id]) : null;
  return {
    ...o, total: totalOrden(o.id), avance: avanceOrden(o.id),
    cliente_nombre: cliente ? cliente.nombre : '',
    vehiculo_texto: veh ? `${veh.marca || ''} ${veh.modelo || ''} ${veh.anio || ''} · ${veh.placas || 'sin placas'}`.trim() : '',
    mecanico_nombre: mec ? mec.nombre : null,
    estacion_nombre: est ? est.nombre : null,
  };
}
function registrarMovimientoDinero({ tipo, concepto, categoria, monto, metodo, orden_id, cliente_id, fecha }) {
  const r = db.run('INSERT INTO movimientos (tipo, concepto, categoria, monto, metodo, orden_id, cliente_id, fecha, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [tipo, concepto, categoria || '', round2(monto), metodoValido(metodo), orden_id || null, cliente_id || null, fecha || hoyISO(), now()]);
  return Number(r.lastInsertRowid);
}
function registrarPago({ cuenta_id, orden_id, cliente_id, monto, metodo, fecha, concepto }) {
  const r = db.run('INSERT INTO pagos (cuenta_id, orden_id, cliente_id, monto, metodo, fecha, concepto, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [cuenta_id || null, orden_id || null, cliente_id, round2(monto), metodoValido(metodo), fecha || hoyISO(), concepto || '', now()]);
  return Number(r.lastInsertRowid);
}
// Descuenta existencia por un renglón ligado a inventario (salida a la orden).
function descontarInventario(inventarioId, cantidad, ordenId, descripcion) {
  const item = db.get('SELECT * FROM inventario WHERE id = ?', [inventarioId]);
  if (!item) return { error: 'La refacción no existe en el inventario' };
  if (Number(item.existencia) < Number(cantidad)) return { error: `Existencia insuficiente de «${item.nombre}» (hay ${item.existencia})` };
  db.run('UPDATE inventario SET existencia = existencia - ? WHERE id = ?', [cantidad, inventarioId]);
  db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, orden_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [inventarioId, 'salida', cantidad, 'Salida a orden: ' + (descripcion || ''), ordenId || null, now()]);
  return { ok: true };
}
function regresarInventario(inventarioId, cantidad, ordenId) {
  db.run('UPDATE inventario SET existencia = existencia + ? WHERE id = ?', [cantidad, inventarioId]);
  db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, orden_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [inventarioId, 'entrada', cantidad, 'Regreso por renglón eliminado', ordenId || null, now()]);
}

// Bitácora de vehículos: entrada abierta de un vehículo (si la hay).
function entradaAbierta(vehiculoId) {
  return db.get('SELECT * FROM bitacora_vehiculos WHERE vehiculo_id = ? AND salida_at IS NULL ORDER BY id DESC', [vehiculoId]);
}
function abrirEntrada({ vehiculo_id, orden_id, km_entrada, nivel_gasolina, recibe, emergencia }) {
  if (entradaAbierta(vehiculo_id)) return null; // ya está adentro: no duplicar
  const em = emergencia || { emergencia: 0, motivo: '', autorizo: '' };
  const r = db.run(`INSERT INTO bitacora_vehiculos (vehiculo_id, orden_id, entrada_at, km_entrada, nivel_gasolina, recibe,
      entrada_emergencia, entrada_motivo, entrada_autorizo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [vehiculo_id, orden_id || null, now(), km_entrada === undefined || km_entrada === '' || km_entrada === null ? null : num(km_entrada),
     nivel_gasolina || '', recibe || '', em.emergencia, em.motivo, em.autorizo, now()]);
  return Number(r.lastInsertRowid);
}
function cerrarEntrada(vehiculoId, { km_salida, entrega, conformidad, emergencia, retiro } = {}) {
  const abierta = entradaAbierta(vehiculoId);
  if (!abierta) return null;
  const em = emergencia || { emergencia: 0, motivo: '', autorizo: '' };
  const ret = retiro || { explicacion: '', autorizo: '' };
  db.run(`UPDATE bitacora_vehiculos SET salida_at = ?, km_salida = ?, entrega = ?, conformidad = ?,
      salida_emergencia = ?, salida_motivo = ?, salida_autorizo = ?,
      salida_explicacion = ?, salida_autorizo = ? WHERE id = ?`,
    [now(), km_salida === undefined || km_salida === '' || km_salida === null ? null : num(km_salida), entrega || '', conformidad || '',
     em.emergencia, em.motivo, em.autorizo, ret.explicacion, ret.autorizo, abierta.id]);
  return abierta.id;
}
// Valida y guarda la «imagen de satisfacción» de una liberación.
// Devuelve null si todo bien, o un mensaje de error. Reglas: o viene la foto
// (foto_satisfaccion_base64, tomada con la tablet o la cámara de acceso), o
// un ADMIN omite con motivo (omitir_satisfaccion + satisfaccion_motivo).
function validarSatisfaccion(req, body) {
  const b = body || {};
  if (b.foto_satisfaccion_base64) return null;
  if (b.omitir_satisfaccion) {
    if (!req.user || req.user.rol !== 'admin') return 'Solo un administrador puede omitir la imagen de satisfacción';
    if (!String(b.satisfaccion_motivo || '').trim()) return 'Para omitir la foto hay que registrar el motivo';
    return null;
  }
  return 'Falta la imagen de satisfacción: captura la foto del cliente recibiendo su vehículo (o que un admin la omita con motivo)';
}
function aplicarSatisfaccion(bitacoraId, req, body) {
  const b = body || {};
  const indicador = ['satisfecho', 'normal', 'inconforme'].includes(b.satisfaccion) ? b.satisfaccion : 'satisfecho';
  if (b.foto_satisfaccion_base64) {
    const p = guardarBase64(b.foto_satisfaccion_base64, '.jpg');
    if (!p) return 'No se pudo guardar la imagen de satisfacción';
    const fr = db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', bitacoraId, p, now()]);
    db.run('UPDATE bitacora_vehiculos SET satisfaccion = ?, satisfaccion_nota = ?, foto_satisfaccion_id = ?, satisfaccion_omitida = 0, satisfaccion_motivo = NULL WHERE id = ?',
      [indicador, b.satisfaccion_nota || '', Number(fr.lastInsertRowid), bitacoraId]);
    return null;
  }
  if (b.omitir_satisfaccion) {
    if (!req.user || req.user.rol !== 'admin') return 'Solo un administrador puede omitir la imagen de satisfacción';
    if (!String(b.satisfaccion_motivo || '').trim()) return 'Para omitir la foto hay que registrar el motivo';
    db.run('UPDATE bitacora_vehiculos SET satisfaccion = ?, satisfaccion_nota = ?, satisfaccion_omitida = 1, satisfaccion_motivo = ? WHERE id = ?',
      [indicador, b.satisfaccion_nota || '', String(b.satisfaccion_motivo).trim(), bitacoraId]);
    return null;
  }
  return 'Falta la imagen de satisfacción: captura la foto del cliente recibiendo su vehículo (o que un admin la omita con motivo)';
}
// ---- horario de acceso (configurable por el admin, sin programar) ----
// Ventana de acceso del taller: SOLO DE DÍA. Default fijado por Jan:
// 07:00 a 16:00, editable por el admin sin programar. Dentro de la ventana
// el registro es normal; FUERA de la ventana solo se entra/sale por
// EMERGENCIA ocasional: el movimiento se registra como «EMERGENCIA» con
// motivo obligatorio y quién lo autorizó/registró, y va destacado en la
// bitácora y en su propia sección del reporte de cierre. El cierre se
// genera a las 16:00 / al terminar la ventana.
function configHorario() {
  return {
    inicio: getSetting('horario_inicio') || '07:00',
    fin: getSetting('horario_fin') || '16:00',
    zona_horaria: getSetting('zona_horaria') || 'America/Mexico_City',
  };
}
// Nombre del negocio: editable en configuración; sale en encabezados,
// login, desglose y cierre. Valor inicial dado por Jan: «Taller Carrillo».
function nombreNegocio() {
  return getSetting('nombre_negocio') || 'Taller Carrillo';
}
// ---- acceso abierto (sin login) — pedido de Jan: «déjala abierta sin
// usuario por lo mientras» ----
// Bandera persistida en settings ('acceso_abierto'). DEFAULT: ENCENDIDO
// (mientras la llave no exista en la base, la app queda abierta) para que
// al desplegar este cambio la app entre sin pedir login. Con el acceso
// abierto, requireAuth deja pasar sin sesión y la petición se atiende como
// un administrador virtual «Acceso libre»: toda la autoría que hoy guarda
// el usuario (recibe, entrega, autorizó, generado por…) queda a ese nombre.
// Al apagarlo desde Configuración vuelve el login normal con los usuarios
// existentes (nadie se borra ni se le cambia la contraseña).
function accesoAbierto() { return getSetting('acceso_abierto') !== '0'; }
const USUARIO_ACCESO_LIBRE = { id: null, username: 'Acceso libre', rol: 'admin' };
// Columnas de emergencia en la bitácora (el motivo se captura al registrar,
// porque la ventana puede cambiar después y el registro debe quedar fijo).
for (const col of ['entrada_emergencia INTEGER DEFAULT 0', 'entrada_motivo TEXT', 'entrada_autorizo TEXT', 'salida_emergencia INTEGER DEFAULT 0', 'salida_motivo TEXT', 'salida_autorizo TEXT']) {
  try { db.run('ALTER TABLE bitacora_vehiculos ADD COLUMN ' + col); } catch (e) { /* ya existe */ }
}
// RETIRO: TODA salida de vehículo exige explicación (motivo del retiro) y
// quién lo autorizó — SIEMPRE, sin excepciones: también si el vehículo
// solo entró a revisión/diagnóstico y se va sin reparación, y también en
// la entrega normal de una orden. La salida no se cierra sin explicación.
// Queda en la bitácora, en el historial del vehículo y en el cierre.
for (const col of ['salida_explicacion TEXT', 'salida_autorizo TEXT']) {
  try { db.run('ALTER TABLE bitacora_vehiculos ADD COLUMN ' + col); } catch (e) { /* ya existe */ }
}
function validarRetiro(body) {
  const exp = String((body && (body.explicacion_salida || body.retiro_explicacion)) || '').trim();
  if (!exp) return 'El retiro del vehículo exige una explicación (motivo del retiro): sin explicación no se puede cerrar la salida';
  return null;
}
function datosRetiro(req, body) {
  return {
    explicacion: String((body && (body.explicacion_salida || body.retiro_explicacion)) || '').trim(),
    autorizo: String((body && body.retiro_autorizo) || (req.user ? req.user.username : '')).trim(),
  };
}
// Si AHORA es fuera de la ventana, exige motivo de emergencia en el body.
// Devuelve null si el movimiento puede seguir, o el mensaje de error.
function checarEmergencia(req, body) {
  if (!fueraDeHorario(now())) return null;
  const motivo = String((body && body.emergencia_motivo) || '').trim();
  if (!motivo) return 'Fuera del horario de acceso: este movimiento es una EMERGENCIA y necesita motivo (texto corto)';
  return null;
}
function datosEmergencia(req, body) {
  const es = !!fueraDeHorario(now());
  return {
    emergencia: es ? 1 : 0,
    motivo: es ? String((body && body.emergencia_motivo) || '').trim() : '',
    autorizo: es ? String((body && body.autorizado_por) || (req.user ? req.user.username : '')).trim() : '',
  };
}
function horaLocalEn(iso, zona) {
  try {
    const partes = new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    const [h, m] = partes.split(':').map(Number);
    return h * 60 + (m || 0);
  } catch (e) {
    const d = new Date(iso);
    return d.getHours() * 60 + d.getMinutes();
  }
}
function minutosHHMM(s) { const [h, m] = String(s || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function dentroDeVentana(mins, cfg) {
  const i = minutosHHMM(cfg.inicio), f = minutosHHMM(cfg.fin);
  if (i === f) return true;
  if (i < f) return mins >= i && mins < f;
  return mins >= i || mins < f; // cruza medianoche
}
function fueraDeHorario(iso) {
  if (!iso) return false;
  const cfg = configHorario();
  return !dentroDeVentana(horaLocalEn(iso, cfg.zona_horaria), cfg);
}
function decorarBitacora(b) {
  const veh = db.get('SELECT v.marca, v.modelo, v.anio, v.placas, c.nombre AS cliente FROM vehiculos v LEFT JOIN clientes c ON c.id = v.cliente_id WHERE v.id = ?', [b.vehiculo_id]);
  const orden = b.orden_id ? db.get('SELECT folio FROM ordenes WHERE id = ?', [b.orden_id]) : null;
  let estancia_horas = null;
  if (b.salida_at) estancia_horas = round2((new Date(b.salida_at) - new Date(b.entrada_at)) / 3600000);
  return {
    ...b, estancia_horas,
    entrada_fuera_horario: fueraDeHorario(b.entrada_at),
    salida_fuera_horario: b.salida_at ? fueraDeHorario(b.salida_at) : false,
    vehiculo_texto: veh ? `${veh.marca || ''} ${veh.modelo || ''} ${veh.anio || ''} · ${veh.placas || 'sin placas'}`.trim() : '',
    cliente_nombre: veh ? veh.cliente : '',
    orden_folio: orden ? orden.folio : null,
  };
}

// --------------------------------- app ------------------------------------
const app = express();
app.use(express.json({ limit: '30mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---- auth ----
app.get('/api/auth/estado', (req, res) => {
  const s = getSession(req);
  let usuario = null;
  if (s && s.user_id) { const u = db.get('SELECT username, rol FROM users WHERE id = ?', [s.user_id]); if (u) usuario = u; }
  const abierto = accesoAbierto();
  // Sin sesión pero con acceso abierto, el «usuario» es el acceso libre.
  if (!usuario && abierto) usuario = { username: USUARIO_ACCESO_LIBRE.username, rol: USUARIO_ACCESO_LIBRE.rol, acceso_libre: true };
  res.json({ hayUsuarios: contarUsuarios() > 0, autenticado: !!s || abierto, usuario, acceso_abierto: abierto });
});
app.post('/api/auth/setup', (req, res) => {
  if (contarUsuarios() > 0) return res.status(400).json({ error: 'Ya existe al menos un usuario; el alta la hace el administrador en Usuarios' });
  const username = String(req.body.username || '').trim();
  const pw = String(req.body.password || '');
  if (!username) return res.status(400).json({ error: 'El usuario es obligatorio' });
  if (pw.length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
  const r = db.run('INSERT INTO users (username, password_hash, rol, created_at) VALUES (?, ?, ?, ?)', [username, hashPassword(pw), 'admin', now()]);
  res.json({ ok: true, id: Number(r.lastInsertRowid), username, rol: 'admin' });
});
app.post('/api/auth/login', (req, res) => {
  if (contarUsuarios() === 0) return res.status(400).json({ error: 'Primero crea el primer usuario (administrador)' });
  const u = buscarUsuario(req.body.username);
  if (!u || !verifyPassword(String(req.body.password || ''), u.password_hash)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  res.json({ token: crearSesion(u.id), username: u.username, rol: u.rol });
});
app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.run('DELETE FROM sessions WHERE token = ?', [(req.headers.authorization || '').slice(7)]);
  res.json({ ok: true });
});

// ---- usuarios (solo admin crea/borra) ----
app.get('/api/usuarios', requireAuth, (req, res) => {
  res.json(db.all('SELECT id, username, rol, created_at FROM users ORDER BY username')
    .map((u) => ({ ...u, soy_yo: u.id === req.userId })));
});
app.post('/api/usuarios', requireAuth, requireAdmin, (req, res) => {
  const username = String(req.body.username || '').trim();
  const pw = String(req.body.password || '');
  const rol = req.body.rol === 'admin' ? 'admin' : 'usuario';
  if (!username) return res.status(400).json({ error: 'El usuario es obligatorio' });
  if (pw.length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
  if (buscarUsuario(username)) return res.status(400).json({ error: 'Ese usuario ya existe' });
  const r = db.run('INSERT INTO users (username, password_hash, rol, created_at) VALUES (?, ?, ?, ?)', [username, hashPassword(pw), rol, now()]);
  res.json({ id: Number(r.lastInsertRowid), username, rol, created_at: now() });
});
app.delete('/api/usuarios/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!db.get('SELECT id FROM users WHERE id = ?', [id])) return res.status(404).json({ error: 'Usuario no encontrado' });
  if (id === req.userId) return res.status(400).json({ error: 'No puedes eliminarte a ti mismo' });
  if (contarUsuarios() <= 1) return res.status(400).json({ error: 'No se puede eliminar el último usuario' });
  db.run('DELETE FROM sessions WHERE user_id = ?', [id]);
  db.run('DELETE FROM users WHERE id = ?', [id]);
  res.json({ ok: true });
});
app.post('/api/usuarios/mi-password', requireAuth, (req, res) => {
  if (req.accesoLibre) return res.status(400).json({ error: 'Estás en acceso libre (sin login): no hay contraseña que cambiar' });
  const u = db.get('SELECT * FROM users WHERE id = ?', [req.userId]);
  if (!verifyPassword(String(req.body.password_actual || ''), u.password_hash)) return res.status(401).json({ error: 'La contraseña actual no es correcta' });
  const pw = String(req.body.password_nueva || '');
  if (pw.length < 6) return res.status(400).json({ error: 'La contraseña nueva debe tener al menos 6 caracteres' });
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(pw), u.id]);
  res.json({ ok: true });
});

// ---- mecánicos (catálogo de personal) ----
app.get('/api/mecanicos', requireAuth, (req, res) => res.json(db.all('SELECT * FROM mecanicos ORDER BY activo DESC, nombre')));
app.post('/api/mecanicos', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre del mecánico es obligatorio' });
  let userId = null;
  if (req.body.user_id) {
    const u = db.get('SELECT id FROM users WHERE id = ?', [Number(req.body.user_id)]);
    if (!u) return res.status(400).json({ error: 'Ese usuario no existe' });
    userId = u.id;
  }
  const r = db.run('INSERT INTO mecanicos (nombre, telefono, user_id, especialidad, created_at) VALUES (?, ?, ?, ?, ?)', [nombre, req.body.telefono || '', userId, String(req.body.especialidad || '').trim(), now()]);
  res.json(db.get('SELECT * FROM mecanicos WHERE id = ?', [r.lastInsertRowid]));
});
app.put('/api/mecanicos/:id', requireAuth, (req, res) => {
  const m = db.get('SELECT * FROM mecanicos WHERE id = ?', [req.params.id]);
  if (!m) return res.status(404).json({ error: 'Mecánico no encontrado' });
  db.run('UPDATE mecanicos SET nombre = ?, telefono = ?, activo = ?, user_id = ?, especialidad = ? WHERE id = ?',
    [String(req.body.nombre || m.nombre).trim(), req.body.telefono ?? m.telefono, req.body.activo === undefined ? m.activo : (req.body.activo ? 1 : 0),
     req.body.user_id === undefined ? m.user_id : (req.body.user_id || null),
     req.body.especialidad === undefined ? (m.especialidad || '') : String(req.body.especialidad).trim(), m.id]);
  res.json(db.get('SELECT * FROM mecanicos WHERE id = ?', [m.id]));
});
app.delete('/api/mecanicos/:id', requireAuth, (req, res) => { db.run('DELETE FROM mecanicos WHERE id = ?', [req.params.id]); res.json({ ok: true }); });

// ---- clientes ----
app.get('/api/clientes', requireAuth, (req, res) => res.json(db.all('SELECT * FROM clientes ORDER BY nombre')));
app.post('/api/clientes', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre del cliente es obligatorio' });
  const r = db.run('INSERT INTO clientes (nombre, telefono, correo, notas, created_at) VALUES (?, ?, ?, ?, ?)',
    [nombre, req.body.telefono || '', req.body.correo || '', req.body.notas || '', now()]);
  res.json(db.get('SELECT * FROM clientes WHERE id = ?', [r.lastInsertRowid]));
});
app.put('/api/clientes/:id', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM clientes WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cliente no encontrado' });
  db.run('UPDATE clientes SET nombre = ?, telefono = ?, correo = ?, notas = ? WHERE id = ?',
    [String(req.body.nombre || c.nombre).trim(), req.body.telefono ?? c.telefono, req.body.correo ?? c.correo, req.body.notas ?? c.notas, c.id]);
  res.json(db.get('SELECT * FROM clientes WHERE id = ?', [c.id]));
});
app.delete('/api/clientes/:id', requireAuth, (req, res) => { db.run('DELETE FROM clientes WHERE id = ?', [req.params.id]); res.json({ ok: true }); });

// Estado de cuenta por cliente: sus cuentas, cargos y abonos.
app.get('/api/clientes/:id/estado-cuenta', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM clientes WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cliente no encontrado' });
  const cuentas = db.all('SELECT * FROM cuentas WHERE cliente_id = ? ORDER BY id DESC', [c.id]).map(decorarCuenta);
  const pagos = db.all('SELECT * FROM pagos WHERE cliente_id = ? ORDER BY fecha DESC, id DESC', [c.id]);
  const totalCargos = round2(cuentas.reduce((a, x) => a + Number(x.total), 0));
  const totalPagos = round2(pagos.reduce((a, x) => a + Number(x.monto), 0));
  res.json({ cliente: c, cuentas, pagos, total_cargos: totalCargos, total_pagos: totalPagos, saldo: round2(cuentas.reduce((a, x) => a + x.saldo, 0)) });
});

// ---- modelos de vehículos (catálogo marca/modelo) ----
app.get('/api/modelos', requireAuth, (req, res) => res.json(db.all('SELECT * FROM modelos ORDER BY marca, modelo')));
app.post('/api/modelos', requireAuth, (req, res) => {
  const marca = String(req.body.marca || '').trim();
  const modelo = String(req.body.modelo || '').trim();
  if (!marca || !modelo) return res.status(400).json({ error: 'Marca y modelo son obligatorios' });
  const r = db.run('INSERT OR IGNORE INTO modelos (marca, modelo, created_at) VALUES (?, ?, ?)', [marca, modelo, now()]);
  const row = db.get('SELECT * FROM modelos WHERE marca = ? COLLATE NOCASE AND modelo = ? COLLATE NOCASE', [marca, modelo]);
  res.json(row || { id: Number(r.lastInsertRowid), marca, modelo });
});
app.delete('/api/modelos/:id', requireAuth, (req, res) => { db.run('DELETE FROM modelos WHERE id = ?', [req.params.id]); res.json({ ok: true }); });

// ---- vehículos ----
function decorarVehiculo(v) {
  const c = db.get('SELECT nombre FROM clientes WHERE id = ?', [v.cliente_id]);
  const abierta = entradaAbierta(v.id);
  return { ...v, cliente_nombre: c ? c.nombre : '', en_taller: !!abierta, entrada_abierta_id: abierta ? abierta.id : null };
}
app.get('/api/vehiculos', requireAuth, (req, res) => {
  let rows;
  if (req.query.cliente_id) rows = db.all('SELECT * FROM vehiculos WHERE cliente_id = ? ORDER BY id DESC', [Number(req.query.cliente_id)]);
  else rows = db.all('SELECT * FROM vehiculos ORDER BY id DESC');
  res.json(rows.map(decorarVehiculo));
});
app.post('/api/vehiculos', requireAuth, (req, res) => {
  const b = req.body;
  const cliente = db.get('SELECT id FROM clientes WHERE id = ?', [Number(b.cliente_id)]);
  if (!cliente) return res.status(400).json({ error: 'Elige el cliente dueño del vehículo' });
  const marca = String(b.marca || '').trim(), modelo = String(b.modelo || '').trim();
  if (marca && modelo) db.run('INSERT OR IGNORE INTO modelos (marca, modelo, created_at) VALUES (?, ?, ?)', [marca, modelo, now()]);
  const r = db.run('INSERT INTO vehiculos (cliente_id, marca, modelo, anio, placas, vin, color, kilometraje, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [cliente.id, marca, modelo, b.anio ? Number(b.anio) : null, b.placas || '', b.vin || '', b.color || '',
     b.kilometraje === '' || b.kilometraje === undefined ? null : num(b.kilometraje), now()]);
  res.json(decorarVehiculo(db.get('SELECT * FROM vehiculos WHERE id = ?', [r.lastInsertRowid])));
});
app.put('/api/vehiculos/:id', requireAuth, (req, res) => {
  const v = db.get('SELECT * FROM vehiculos WHERE id = ?', [req.params.id]);
  if (!v) return res.status(404).json({ error: 'Vehículo no encontrado' });
  const b = req.body;
  db.run('UPDATE vehiculos SET cliente_id = ?, marca = ?, modelo = ?, anio = ?, placas = ?, vin = ?, color = ?, kilometraje = ? WHERE id = ?',
    [b.cliente_id ? Number(b.cliente_id) : v.cliente_id, b.marca ?? v.marca, b.modelo ?? v.modelo,
     b.anio === undefined ? v.anio : (b.anio ? Number(b.anio) : null), b.placas ?? v.placas, b.vin ?? v.vin,
     b.color ?? v.color, b.kilometraje === undefined ? v.kilometraje : (b.kilometraje === '' ? null : num(b.kilometraje)), v.id]);
  res.json(decorarVehiculo(db.get('SELECT * FROM vehiculos WHERE id = ?', [v.id])));
});
app.delete('/api/vehiculos/:id', requireAuth, (req, res) => { db.run('DELETE FROM vehiculos WHERE id = ?', [req.params.id]); res.json({ ok: true }); });
// Historial del vehículo: órdenes con sus servicios hechos y no hechos, y bitácora.
app.get('/api/vehiculos/:id/historial', requireAuth, (req, res) => {
  const v = db.get('SELECT * FROM vehiculos WHERE id = ?', [req.params.id]);
  if (!v) return res.status(404).json({ error: 'Vehículo no encontrado' });
  const ordenes = db.all('SELECT * FROM ordenes WHERE vehiculo_id = ? ORDER BY id DESC', [v.id]).map((o) => ({
    ...decorarOrden(o),
    renglones: db.all('SELECT * FROM orden_renglones WHERE orden_id = ? ORDER BY id', [o.id]),
  }));
  const bitacora = db.all('SELECT * FROM bitacora_vehiculos WHERE vehiculo_id = ? ORDER BY id DESC', [v.id]).map(decorarBitacora);
  res.json({ vehiculo: decorarVehiculo(v), ordenes, bitacora });
});

// ---- órdenes de trabajo ----
function detalleOrden(o) {
  return {
    ...decorarOrden(o),
    renglones: db.all('SELECT * FROM orden_renglones WHERE orden_id = ? ORDER BY id', [o.id]),
    fotos: db.all('SELECT id, foto_path, created_at FROM fotos WHERE entidad = ? AND entidad_id = ? ORDER BY id', ['orden', o.id]),
    pagos: db.all('SELECT * FROM pagos WHERE orden_id = ? ORDER BY id', [o.id]),
    cuenta: (() => { const c = db.get('SELECT * FROM cuentas WHERE orden_id = ?', [o.id]); return c ? decorarCuenta(c) : null; })(),
    bitacora: db.all('SELECT * FROM bitacora_vehiculos WHERE orden_id = ? ORDER BY id', [o.id]).map(decorarBitacora),
    movimientos_estacion: db.all(`SELECT m.*, e.nombre AS estacion_nombre FROM estacion_movimientos m
      LEFT JOIN estaciones e ON e.id = m.estacion_id WHERE m.orden_id = ? ORDER BY m.id`, [o.id]),
    camara_estacion: (() => {
      if (!o.estacion_id) return null;
      try { return db.get('SELECT id, nombre, url_snapshot FROM camaras WHERE estacion_id = ? AND activa = 1 ORDER BY id LIMIT 1', [o.estacion_id]) || null; }
      catch (e) { return null; }
    })(),
    ...(() => { try { return mecanicosSugeridos(o.id); } catch (e) { return { tipo_predominante: null, mecanicos: [] }; } })(),
  };
}
app.get('/api/ordenes', requireAuth, (req, res) => {
  let rows;
  if (req.query.estado) rows = db.all('SELECT * FROM ordenes WHERE estado = ? ORDER BY id DESC', [req.query.estado]);
  else rows = db.all('SELECT * FROM ordenes ORDER BY id DESC');
  res.json(rows.map(decorarOrden));
});
app.post('/api/ordenes', requireAuth, (req, res) => {
  const b = req.body;
  const cliente = db.get('SELECT * FROM clientes WHERE id = ?', [Number(b.cliente_id)]);
  const vehiculo = db.get('SELECT * FROM vehiculos WHERE id = ?', [Number(b.vehiculo_id)]);
  if (!cliente) return res.status(400).json({ error: 'Elige el cliente' });
  if (!vehiculo) return res.status(400).json({ error: 'Elige el vehículo' });
  if (vehiculo.cliente_id !== cliente.id) return res.status(400).json({ error: 'Ese vehículo no es de ese cliente' });
  if (b.mecanico_id && !db.get('SELECT id FROM mecanicos WHERE id = ?', [Number(b.mecanico_id)])) return res.status(400).json({ error: 'Ese mecánico no existe' });
  if (b.fecha_compromiso && !fechaValida(b.fecha_compromiso)) return res.status(400).json({ error: 'Fecha compromiso inválida (AAAA-MM-DD)' });
  const errEm = checarEmergencia(req, b);
  if (errEm) return res.status(400).json({ error: errEm });
  if (b.estacion_id) {
    const est = db.get('SELECT * FROM estaciones WHERE id = ?', [Number(b.estacion_id)]);
    if (!est) return res.status(400).json({ error: 'Esa estación no existe' });
    const ocup = db.get("SELECT folio FROM ordenes WHERE estacion_id = ? AND estado NOT IN ('entregado','cancelada')", [est.id]);
    if (ocup) return res.status(400).json({ error: `La estación ${est.nombre} ya está ocupada por la orden ${ocup.folio}` });
  }
  const folio = siguienteFolio('OT', 'folio_orden');
  const r = db.run(`INSERT INTO ordenes (folio, cliente_id, vehiculo_id, mecanico_id, estado, falla_reportada, diagnostico, fecha_compromiso, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'recepcion', ?, ?, ?, ?, ?)`,
    [folio, cliente.id, vehiculo.id, b.mecanico_id ? Number(b.mecanico_id) : null, b.falla_reportada || '', b.diagnostico || '', b.fecha_compromiso || null, now(), now()]);
  const orden = db.get('SELECT * FROM ordenes WHERE id = ?', [r.lastInsertRowid]);
  // La recepción de la orden alimenta la ENTRADA de la bitácora (sin duplicar captura).
  abrirEntrada({
    vehiculo_id: vehiculo.id, orden_id: orden.id,
    km_entrada: b.km_entrada !== undefined ? b.km_entrada : vehiculo.kilometraje,
    nivel_gasolina: b.nivel_gasolina || '', recibe: b.recibe || req.user.username,
    emergencia: datosEmergencia(req, b),
  });
  if (b.estacion_id) { try { asignarEstacion(orden, Number(b.estacion_id), req, 'Asignada al crear la orden'); } catch (e) { /* ya validada arriba */ } }
  res.json(detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [orden.id])));
});
app.get('/api/ordenes/:id', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  res.json(detalleOrden(o));
});
app.put('/api/ordenes/:id', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const b = req.body;
  if (b.fecha_compromiso && !fechaValida(b.fecha_compromiso)) return res.status(400).json({ error: 'Fecha compromiso inválida (AAAA-MM-DD)' });
  db.run('UPDATE ordenes SET mecanico_id = ?, falla_reportada = ?, diagnostico = ?, fecha_compromiso = ?, updated_at = ? WHERE id = ?',
    [b.mecanico_id === undefined ? o.mecanico_id : (b.mecanico_id || null), b.falla_reportada ?? o.falla_reportada,
     b.diagnostico ?? o.diagnostico, b.fecha_compromiso === undefined ? o.fecha_compromiso : (b.fecha_compromiso || null), now(), o.id]);
  res.json(detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])));
});
// Cambio de estado con reglas: a «listo»/«entregado» no se pasa sin que TODOS
// los renglones estén marcados hecho / no hecho. Al entregar: se cierra la
// salida de bitácora y, si hay saldo, se genera la cuenta por cobrar.
app.patch('/api/ordenes/:id/estado', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const nuevo = String(req.body.estado || '');
  if (!ESTADOS_ORDEN.includes(nuevo)) return res.status(400).json({ error: 'Estado inválido' });
  if ((nuevo === 'listo' || nuevo === 'entregado')) {
    const av = avanceOrden(o.id);
    if (av.sin_marcar > 0) {
      const pendientes = db.all('SELECT id, descripcion FROM orden_renglones WHERE orden_id = ? AND hecho IS NULL ORDER BY id', [o.id]);
      return res.status(400).json({ error: `Falta marcar si se hizo o no en ${av.sin_marcar} renglón(es)`, renglones_sin_marcar: pendientes });
    }
  }
  if (nuevo === 'entregado' && o.estado !== 'entregado') {
    // La liberación exige la imagen de satisfacción (o su omisión por admin).
    const errSat = validarSatisfaccion(req, req.body);
    if (errSat) return res.status(400).json({ error: errSat });
    const errEm = checarEmergencia(req, req.body);
    if (errEm) return res.status(400).json({ error: errEm });
    const errRet = validarRetiro(req.body);
    if (errRet) return res.status(400).json({ error: errRet });
    db.run('UPDATE ordenes SET estado = ?, entregada_at = ?, updated_at = ? WHERE id = ?', [nuevo, now(), now(), o.id]);
    // Salida de bitácora alimentada por el estado entregado.
    let bitId = cerrarEntrada(o.vehiculo_id, {
      km_salida: req.body.km_salida, entrega: req.body.entrega || req.user.username,
      conformidad: req.body.conformidad || '', emergencia: datosEmergencia(req, req.body),
      retiro: datosRetiro(req, req.body),
    });
    if (!bitId) {
      // El vehículo no tenía entrada abierta: se crea el movimiento de
      // salida para guardar ahí la evidencia de la entrega.
      const emS = datosEmergencia(req, req.body);
      const retS = datosRetiro(req, req.body);
      const rb = db.run(`INSERT INTO bitacora_vehiculos (vehiculo_id, orden_id, entrada_at, salida_at, km_salida, entrega, conformidad,
          salida_emergencia, salida_motivo, salida_autorizo, salida_explicacion, salida_autorizo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [o.vehiculo_id, o.id, o.created_at, now(), req.body.km_salida === undefined || req.body.km_salida === '' ? null : num(req.body.km_salida),
         req.body.entrega || req.user.username, req.body.conformidad || '', emS.emergencia, emS.motivo, emS.autorizo, retS.explicacion, retS.autorizo, now()]);
      bitId = Number(rb.lastInsertRowid);
    }
    const errAp = aplicarSatisfaccion(bitId, req, req.body);
    if (errAp) return res.status(400).json({ error: errAp });
    // Cuenta por cobrar si queda saldo (total menos anticipos ya pagados).
    const total = totalOrden(o.id);
    const anticipos = db.get('SELECT COALESCE(SUM(monto),0) AS t FROM pagos WHERE orden_id = ? AND cuenta_id IS NULL', [o.id]);
    const saldo = round2(total - (anticipos ? anticipos.t : 0));
    const yaHay = db.get('SELECT id FROM cuentas WHERE orden_id = ?', [o.id]);
    if (saldo > 0.005 && !yaHay) {
      db.run('INSERT INTO cuentas (cliente_id, orden_id, total, fecha_compromiso, created_at) VALUES (?, ?, ?, ?, ?)',
        [o.cliente_id, o.id, total, o.fecha_compromiso || null, now()]);
    }
  } else if (o.estado === 'entregado' && nuevo !== 'entregado') {
    // Reabrir: solo si la cuenta no tiene abonos directos todavía.
    const c = db.get('SELECT * FROM cuentas WHERE orden_id = ?', [o.id]);
    if (c) {
      const abonos = db.get('SELECT COUNT(*) AS n FROM pagos WHERE cuenta_id = ?', [c.id]);
      if (abonos && abonos.n > 0) return res.status(400).json({ error: 'La cuenta de esta orden ya tiene abonos; no se puede reabrir la orden' });
      db.run('DELETE FROM cuentas WHERE id = ?', [c.id]);
    }
    db.run('UPDATE ordenes SET estado = ?, entregada_at = NULL, updated_at = ? WHERE id = ?', [nuevo, now(), o.id]);
  } else {
    db.run('UPDATE ordenes SET estado = ?, updated_at = ? WHERE id = ?', [nuevo, now(), o.id]);
  }
  // Al cerrar la orden (entregada o cancelada) la estación se libera.
  if ((nuevo === 'entregado' || nuevo === 'cancelada')) {
    const fresca = db.get('SELECT * FROM ordenes WHERE id = ?', [o.id]);
    if (fresca && fresca.estacion_id) liberarEstacion(fresca, req);
  }
  res.json(detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])));
});
// Renglones de la orden
app.post('/api/ordenes/:id/renglones', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  if (o.estado === 'entregado' || o.estado === 'cancelada') return res.status(400).json({ error: 'La orden ya está cerrada' });
  const b = req.body;
  const descripcion = String(b.descripcion || '').trim();
  if (!descripcion) return res.status(400).json({ error: 'La descripción del renglón es obligatoria' });
  const cantidad = num(b.cantidad, 1);
  if (cantidad <= 0) return res.status(400).json({ error: 'La cantidad debe ser mayor a cero' });
  const tipo = b.tipo === 'refaccion' ? 'refaccion' : 'mano_obra';
  let inventarioId = null, precio = num(b.precio_unitario, 0);
  if (b.inventario_id) {
    const item = db.get('SELECT * FROM inventario WHERE id = ?', [Number(b.inventario_id)]);
    if (!item) return res.status(400).json({ error: 'Esa refacción no existe en el inventario' });
    const desc = descontarInventario(item.id, cantidad, o.id, descripcion);
    if (desc.error) return res.status(400).json({ error: desc.error });
    inventarioId = item.id;
    if (b.precio_unitario === undefined) precio = Number(item.precio);
  }
  // Desde la lista de precios: trae descripción, precio y categoría.
  let categoria = String(b.categoria || '').trim();
  if (b.precio_id) {
    const lp = db.get('SELECT * FROM precios WHERE id = ?', [Number(b.precio_id)]);
    if (lp) { if (b.precio_unitario === undefined) precio = Number(lp.precio); if (!categoria) categoria = lp.categoria || ''; }
  }
  const r = db.run('INSERT INTO orden_renglones (orden_id, tipo, descripcion, cantidad, precio_unitario, inventario_id, categoria, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [o.id, tipo, descripcion, cantidad, precio, inventarioId, categoria, now()]);
  res.json({ renglon: db.get('SELECT * FROM orden_renglones WHERE id = ?', [r.lastInsertRowid]), orden: detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])) });
});
app.delete('/api/ordenes/:id/renglones/:rid', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const r = db.get('SELECT * FROM orden_renglones WHERE id = ? AND orden_id = ?', [req.params.rid, o.id]);
  if (!r) return res.status(404).json({ error: 'Renglón no encontrado' });
  if (r.inventario_id) regresarInventario(r.inventario_id, r.cantidad, o.id);
  db.run('DELETE FROM orden_renglones WHERE id = ?', [r.id]);
  res.json(detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])));
});
// «Si se hizo el trabajo o no»: marcar un renglón hecho / no hecho.
app.post('/api/ordenes/:id/renglones/:rid/hecho', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const r = db.get('SELECT * FROM orden_renglones WHERE id = ? AND orden_id = ?', [req.params.rid, o.id]);
  if (!r) return res.status(404).json({ error: 'Renglón no encontrado' });
  const b = req.body;
  if (b.hecho === null || b.hecho === undefined) {
    db.run('UPDATE orden_renglones SET hecho = NULL, hecho_por = NULL, hecho_nota = NULL, hecho_at = NULL WHERE id = ?', [r.id]);
  } else {
    db.run('UPDATE orden_renglones SET hecho = ?, hecho_por = ?, hecho_nota = ?, hecho_at = ? WHERE id = ?',
      [b.hecho ? 1 : 0, b.marcado_por || req.user.username, b.nota || '', now(), r.id]);
  }
  res.json({ renglon: db.get('SELECT * FROM orden_renglones WHERE id = ?', [r.id]), orden: detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])) });
});
// Fotos de recepción de la orden
app.post('/api/ordenes/:id/fotos', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const p = guardarBase64(req.body.foto_base64, '.jpg');
  if (!p) return res.status(400).json({ error: 'Falta la foto' });
  const r = db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['orden', o.id, p, now()]);
  res.json({ id: Number(r.lastInsertRowid), foto_path: p });
});
app.get('/api/fotos/:id', requireAuth, (req, res) => {
  const f = db.get('SELECT * FROM fotos WHERE id = ?', [req.params.id]);
  if (!f) return res.status(404).json({ error: 'Foto no encontrada' });
  res.download(path.join(UPLOAD_DIR, f.foto_path), `foto-${f.id}${path.extname(f.foto_path)}`);
});
// Anticipo a la orden (antes de entregar): pago + ingreso en caja.
app.post('/api/ordenes/:id/anticipos', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const monto = num(req.body.monto, 0);
  if (monto <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  const metodo = metodoValido(req.body.metodo);
  const fecha = req.body.fecha && fechaValida(req.body.fecha) ? req.body.fecha : hoyISO();
  const pagoId = registrarPago({ orden_id: o.id, cliente_id: o.cliente_id, monto, metodo, fecha, concepto: 'Anticipo ' + o.folio });
  registrarMovimientoDinero({ tipo: 'ingreso', concepto: 'Anticipo ' + o.folio, categoria: 'anticipos', monto, metodo, orden_id: o.id, cliente_id: o.cliente_id, fecha });
  res.json({ pago: db.get('SELECT * FROM pagos WHERE id = ?', [pagoId]), orden: detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])) });
});

// ---- cotizaciones ----
function detalleCotizacion(c) {
  const cliente = db.get('SELECT nombre FROM clientes WHERE id = ?', [c.cliente_id]);
  const veh = c.vehiculo_id ? db.get('SELECT marca, modelo, anio, placas FROM vehiculos WHERE id = ?', [c.vehiculo_id]) : null;
  return {
    ...c, total: totalCotizacion(c.id),
    renglones: db.all('SELECT * FROM cotizacion_renglones WHERE cotizacion_id = ? ORDER BY id', [c.id]),
    cliente_nombre: cliente ? cliente.nombre : '',
    vehiculo_texto: veh ? `${veh.marca || ''} ${veh.modelo || ''} ${veh.anio || ''} · ${veh.placas || 'sin placas'}`.trim() : '',
  };
}
app.get('/api/cotizaciones', requireAuth, (req, res) => {
  const rows = req.query.estado
    ? db.all('SELECT * FROM cotizaciones WHERE estado = ? ORDER BY id DESC', [req.query.estado])
    : db.all('SELECT * FROM cotizaciones ORDER BY id DESC');
  res.json(rows.map(detalleCotizacion));
});
app.post('/api/cotizaciones', requireAuth, (req, res) => {
  const b = req.body;
  const cliente = db.get('SELECT id FROM clientes WHERE id = ?', [Number(b.cliente_id)]);
  if (!cliente) return res.status(400).json({ error: 'Elige el cliente' });
  if (b.vehiculo_id && !db.get('SELECT id FROM vehiculos WHERE id = ?', [Number(b.vehiculo_id)])) return res.status(400).json({ error: 'Ese vehículo no existe' });
  const folio = siguienteFolio('COT', 'folio_cotizacion');
  const r = db.run('INSERT INTO cotizaciones (folio, cliente_id, vehiculo_id, estado, notas, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [folio, cliente.id, b.vehiculo_id ? Number(b.vehiculo_id) : null, 'borrador', b.notas || '', now(), now()]);
  res.json(detalleCotizacion(db.get('SELECT * FROM cotizaciones WHERE id = ?', [r.lastInsertRowid])));
});
app.get('/api/cotizaciones/:id', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  res.json(detalleCotizacion(c));
});
app.patch('/api/cotizaciones/:id/estado', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  const nuevo = String(req.body.estado || '');
  if (!['borrador', 'enviada', 'aprobada', 'rechazada'].includes(nuevo)) return res.status(400).json({ error: 'Estado inválido' });
  if (c.estado === 'convertida') return res.status(400).json({ error: 'Esta cotización ya se convirtió en orden' });
  db.run('UPDATE cotizaciones SET estado = ?, updated_at = ? WHERE id = ?', [nuevo, now(), c.id]);
  res.json(detalleCotizacion(db.get('SELECT * FROM cotizaciones WHERE id = ?', [c.id])));
});
app.post('/api/cotizaciones/:id/renglones', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  const b = req.body;
  const descripcion = String(b.descripcion || '').trim();
  if (!descripcion) return res.status(400).json({ error: 'La descripción es obligatoria' });
  const cantidad = num(b.cantidad, 1);
  if (cantidad <= 0) return res.status(400).json({ error: 'La cantidad debe ser mayor a cero' });
  let precio = num(b.precio_unitario, 0), inventarioId = null;
  if (b.inventario_id) {
    const item = db.get('SELECT * FROM inventario WHERE id = ?', [Number(b.inventario_id)]);
    if (!item) return res.status(400).json({ error: 'Esa refacción no existe en el inventario' });
    inventarioId = item.id;
    if (b.precio_unitario === undefined) precio = Number(item.precio);
  }
  let categoriaCot = String(b.categoria || '').trim();
  if (b.precio_id) {
    const lp = db.get('SELECT * FROM precios WHERE id = ?', [Number(b.precio_id)]);
    if (lp) { if (b.precio_unitario === undefined) precio = Number(lp.precio); if (!categoriaCot) categoriaCot = lp.categoria || ''; }
  }
  const r = db.run('INSERT INTO cotizacion_renglones (cotizacion_id, tipo, descripcion, cantidad, precio_unitario, inventario_id, categoria, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [c.id, b.tipo === 'refaccion' ? 'refaccion' : 'mano_obra', descripcion, cantidad, precio, inventarioId, categoriaCot, now()]);
  res.json({ renglon: db.get('SELECT * FROM cotizacion_renglones WHERE id = ?', [r.lastInsertRowid]), cotizacion: detalleCotizacion(db.get('SELECT * FROM cotizaciones WHERE id = ?', [c.id])) });
});
app.delete('/api/cotizaciones/:id/renglones/:rid', requireAuth, (req, res) => {
  db.run('DELETE FROM cotizacion_renglones WHERE id = ? AND cotizacion_id = ?', [req.params.rid, req.params.id]);
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  res.json(detalleCotizacion(c));
});
// Aprobada → convertir en orden (copia renglones; los de inventario descuentan al convertirse).
app.post('/api/cotizaciones/:id/convertir', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  if (c.estado === 'convertida') return res.status(400).json({ error: 'Esta cotización ya se convirtió en orden' });
  if (c.estado !== 'aprobada') return res.status(400).json({ error: 'Solo se puede convertir una cotización aprobada' });
  const errEmC = checarEmergencia(req, req.body);
  if (errEmC) return res.status(400).json({ error: errEmC });
  if (!c.vehiculo_id) return res.status(400).json({ error: 'La cotización no tiene vehículo; asígnalo antes de convertir' });
  const renglones = db.all('SELECT * FROM cotizacion_renglones WHERE cotizacion_id = ? ORDER BY id', [c.id]);
  // Verificar existencias antes de crear nada.
  for (const r of renglones) {
    if (r.inventario_id) {
      const item = db.get('SELECT * FROM inventario WHERE id = ?', [r.inventario_id]);
      if (!item || Number(item.existencia) < Number(r.cantidad)) return res.status(400).json({ error: `Existencia insuficiente de «${r.descripcion}» para convertir` });
    }
  }
  const folio = siguienteFolio('OT', 'folio_orden');
  const ro = db.run(`INSERT INTO ordenes (folio, cliente_id, vehiculo_id, mecanico_id, estado, falla_reportada, diagnostico, fecha_compromiso, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'recepcion', ?, ?, ?, ?, ?)`,
    [folio, c.cliente_id, c.vehiculo_id, req.body.mecanico_id ? Number(req.body.mecanico_id) : null,
     req.body.falla_reportada || '', '', req.body.fecha_compromiso && fechaValida(req.body.fecha_compromiso) ? req.body.fecha_compromiso : null, now(), now()]);
  const orden = db.get('SELECT * FROM ordenes WHERE id = ?', [ro.lastInsertRowid]);
  for (const r of renglones) {
    if (r.inventario_id) descontarInventario(r.inventario_id, r.cantidad, orden.id, r.descripcion);
    db.run('INSERT INTO orden_renglones (orden_id, tipo, descripcion, cantidad, precio_unitario, inventario_id, categoria, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [orden.id, r.tipo, r.descripcion, r.cantidad, r.precio_unitario, r.inventario_id, r.categoria || '', now()]);
  }
  db.run("UPDATE cotizaciones SET estado = 'convertida', orden_id = ?, updated_at = ? WHERE id = ?", [orden.id, now(), c.id]);
  abrirEntrada({ vehiculo_id: c.vehiculo_id, orden_id: orden.id, km_entrada: req.body.km_entrada, nivel_gasolina: req.body.nivel_gasolina || '', recibe: req.user.username, emergencia: datosEmergencia(req, req.body) });
  res.json({ orden: detalleOrden(orden), cotizacion: detalleCotizacion(db.get('SELECT * FROM cotizaciones WHERE id = ?', [c.id])) });
});

// ---- desglose de trabajo (vista/impresión para el cliente) ----
// Mano de obra por operación y refacciones por pieza, con subtotales y
// total. En la ORDEN refleja lo realmente HECHO y marca lo NO HECHO.
function construirDesglose(renglones, esOrden) {
  const map = (r) => ({
    descripcion: r.descripcion, categoria: r.categoria || '', cantidad: Number(r.cantidad), precio_unitario: Number(r.precio_unitario),
    importe: round2(Number(r.cantidad) * Number(r.precio_unitario)),
    ...(esOrden ? { hecho: r.hecho === null || r.hecho === undefined ? null : r.hecho === 1, hecho_nota: r.hecho_nota || '', hecho_por: r.hecho_por || '' } : {}),
  });
  const trabajos = renglones.filter((r) => r.tipo === 'mano_obra').map(map);
  const refacciones = renglones.filter((r) => r.tipo !== 'mano_obra').map(map);
  const sub = (arr) => round2(arr.reduce((a, x) => a + x.importe, 0));
  const subHecho = (arr) => round2(arr.filter((x) => x.hecho !== false).reduce((a, x) => a + x.importe, 0));
  return {
    trabajos, refacciones,
    subtotal_mano_obra: sub(trabajos), subtotal_refacciones: sub(refacciones),
    total: round2(sub(trabajos) + sub(refacciones)),
    ...(esOrden ? { total_hecho: round2(subHecho(trabajos) + subHecho(refacciones)) } : {}),
  };
}
app.get('/api/ordenes/:id/desglose', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  const d = detalleOrden(o);
  res.json({
    tipo: 'orden', negocio: nombreNegocio(), folio: o.folio, estado: o.estado, fecha: o.created_at,
    cliente: d.cliente_nombre, vehiculo: d.vehiculo_texto, mecanico: d.mecanico_nombre,
    falla_reportada: o.falla_reportada || '', diagnostico: o.diagnostico || '',
    ...construirDesglose(d.renglones, true),
  });
});
app.get('/api/cotizaciones/:id/desglose', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cotización no encontrada' });
  const d = detalleCotizacion(c);
  res.json({
    tipo: 'cotizacion', negocio: nombreNegocio(), folio: c.folio, estado: c.estado, fecha: c.created_at,
    cliente: d.cliente_nombre, vehiculo: d.vehiculo_texto || '', notas: c.notas || '',
    ...construirDesglose(d.renglones, false),
  });
});

// ---- cotización de refacciones (comparar proveedores) ----
function detalleCotRefaccion(cr) {
  const opciones = db.all('SELECT * FROM cot_refaccion_opciones WHERE cot_refaccion_id = ? ORDER BY precio ASC, id', [cr.id]);
  return { ...cr, opciones, elegida: opciones.find((x) => x.elegida === 1) || null };
}
app.get('/api/cot-refacciones', requireAuth, (req, res) => res.json(db.all('SELECT * FROM cot_refacciones ORDER BY id DESC').map(detalleCotRefaccion)));
app.post('/api/cot-refacciones', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre de la refacción es obligatorio' });
  const r = db.run('INSERT INTO cot_refacciones (nombre, descripcion, cotizacion_id, orden_id, estado, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [nombre, req.body.descripcion || '', req.body.cotizacion_id ? Number(req.body.cotizacion_id) : null,
     req.body.orden_id ? Number(req.body.orden_id) : null, 'cotizando', now()]);
  res.json(detalleCotRefaccion(db.get('SELECT * FROM cot_refacciones WHERE id = ?', [r.lastInsertRowid])));
});
app.post('/api/cot-refacciones/:id/opciones', requireAuth, (req, res) => {
  const cr = db.get('SELECT * FROM cot_refacciones WHERE id = ?', [req.params.id]);
  if (!cr) return res.status(404).json({ error: 'Cotización de refacción no encontrada' });
  const proveedor = String(req.body.proveedor || '').trim();
  if (!proveedor) return res.status(400).json({ error: 'El proveedor es obligatorio' });
  const r = db.run('INSERT INTO cot_refaccion_opciones (cot_refaccion_id, proveedor, precio, disponibilidad, tiempo_entrega, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [cr.id, proveedor, num(req.body.precio, 0), req.body.disponibilidad || '', req.body.tiempo_entrega || '', now()]);
  res.json({ opcion: db.get('SELECT * FROM cot_refaccion_opciones WHERE id = ?', [r.lastInsertRowid]), cot_refaccion: detalleCotRefaccion(db.get('SELECT * FROM cot_refacciones WHERE id = ?', [cr.id])) });
});
app.post('/api/cot-refacciones/:id/elegir/:opcionId', requireAuth, (req, res) => {
  const cr = db.get('SELECT * FROM cot_refacciones WHERE id = ?', [req.params.id]);
  if (!cr) return res.status(404).json({ error: 'Cotización de refacción no encontrada' });
  const op = db.get('SELECT * FROM cot_refaccion_opciones WHERE id = ? AND cot_refaccion_id = ?', [req.params.opcionId, cr.id]);
  if (!op) return res.status(404).json({ error: 'Opción no encontrada' });
  db.run('UPDATE cot_refaccion_opciones SET elegida = 0 WHERE cot_refaccion_id = ?', [cr.id]);
  db.run('UPDATE cot_refaccion_opciones SET elegida = 1 WHERE id = ?', [op.id]);
  db.run("UPDATE cot_refacciones SET estado = 'elegida' WHERE id = ? AND estado = 'cotizando'", [cr.id]);
  res.json(detalleCotRefaccion(db.get('SELECT * FROM cot_refacciones WHERE id = ?', [cr.id])));
});
// La elegida se agrega como renglón a una cotización u orden (precio = precio de venta sugerido: el de compra elegido + margen opcional del body).
app.post('/api/cot-refacciones/:id/agregar', requireAuth, (req, res) => {
  const cr = db.get('SELECT * FROM cot_refacciones WHERE id = ?', [req.params.id]);
  if (!cr) return res.status(404).json({ error: 'Cotización de refacción no encontrada' });
  const det = detalleCotRefaccion(cr);
  if (!det.elegida) return res.status(400).json({ error: 'Primero elige una opción de proveedor' });
  const precio = req.body.precio_venta !== undefined ? num(req.body.precio_venta, 0) : Number(det.elegida.precio);
  const cantidad = num(req.body.cantidad, 1);
  if (req.body.destino === 'orden') {
    const o = db.get('SELECT * FROM ordenes WHERE id = ?', [Number(req.body.destino_id)]);
    if (!o) return res.status(400).json({ error: 'Orden no encontrada' });
    const r = db.run('INSERT INTO orden_renglones (orden_id, tipo, descripcion, cantidad, precio_unitario, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [o.id, 'refaccion', `${cr.nombre} (${det.elegida.proveedor})`, cantidad, precio, now()]);
    return res.json({ renglon: db.get('SELECT * FROM orden_renglones WHERE id = ?', [r.lastInsertRowid]), orden: detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])) });
  }
  const c = db.get('SELECT * FROM cotizaciones WHERE id = ?', [Number(req.body.destino_id)]);
  if (!c) return res.status(400).json({ error: 'Cotización no encontrada (destino)' });
  const r = db.run('INSERT INTO cotizacion_renglones (cotizacion_id, tipo, descripcion, cantidad, precio_unitario, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [c.id, 'refaccion', `${cr.nombre} (${det.elegida.proveedor})`, cantidad, precio, now()]);
  res.json({ renglon: db.get('SELECT * FROM cotizacion_renglones WHERE id = ?', [r.lastInsertRowid]), cotizacion: detalleCotizacion(c) });
});
// La elegida se compra: entra al inventario (crea la pieza o suma existencia).
app.post('/api/cot-refacciones/:id/comprar', requireAuth, (req, res) => {
  const cr = db.get('SELECT * FROM cot_refacciones WHERE id = ?', [req.params.id]);
  if (!cr) return res.status(404).json({ error: 'Cotización de refacción no encontrada' });
  const det = detalleCotRefaccion(cr);
  if (!det.elegida) return res.status(400).json({ error: 'Primero elige una opción de proveedor' });
  const cantidad = num(req.body.cantidad, 1);
  let item = req.body.sku ? db.get('SELECT * FROM inventario WHERE sku = ?', [String(req.body.sku)]) : null;
  if (!item) item = db.get('SELECT * FROM inventario WHERE nombre = ? COLLATE NOCASE', [cr.nombre]);
  if (!item) {
    const r = db.run('INSERT INTO inventario (nombre, sku, costo, precio, existencia, minimo, proveedor, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)',
      [cr.nombre, req.body.sku || '', Number(det.elegida.precio), req.body.precio_venta !== undefined ? num(req.body.precio_venta, 0) : round2(Number(det.elegida.precio) * 1.3),
       num(req.body.minimo, 0), det.elegida.proveedor, now()]);
    item = db.get('SELECT * FROM inventario WHERE id = ?', [r.lastInsertRowid]);
  }
  db.run('UPDATE inventario SET existencia = existencia + ?, costo = ?, proveedor = ? WHERE id = ?', [cantidad, Number(det.elegida.precio), det.elegida.proveedor, item.id]);
  db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, created_at) VALUES (?, ?, ?, ?, ?)',
    [item.id, 'entrada', cantidad, `Compra cotizada (${det.elegida.proveedor})`, now()]);
  db.run("UPDATE cot_refacciones SET estado = 'comprada' WHERE id = ?", [cr.id]);
  res.json({ inventario: db.get('SELECT * FROM inventario WHERE id = ?', [item.id]), cot_refaccion: detalleCotRefaccion(db.get('SELECT * FROM cot_refacciones WHERE id = ?', [cr.id])) });
});

// ---- inventario ----
function decorarInventario(i) { return { ...i, bajo_minimo: Number(i.existencia) <= Number(i.minimo) }; }
app.get('/api/inventario', requireAuth, (req, res) => res.json(db.all('SELECT * FROM inventario ORDER BY nombre').map(decorarInventario)));
app.post('/api/inventario', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre es obligatorio' });
  const r = db.run('INSERT INTO inventario (nombre, sku, costo, precio, existencia, minimo, proveedor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [nombre, req.body.sku || '', num(req.body.costo, 0), num(req.body.precio, 0), num(req.body.existencia, 0), num(req.body.minimo, 0), req.body.proveedor || '', now()]);
  if (num(req.body.existencia, 0) > 0) {
    db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, created_at) VALUES (?, ?, ?, ?, ?)',
      [r.lastInsertRowid, 'entrada', num(req.body.existencia, 0), 'Existencia inicial', now()]);
  }
  res.json(decorarInventario(db.get('SELECT * FROM inventario WHERE id = ?', [r.lastInsertRowid])));
});
app.put('/api/inventario/:id', requireAuth, (req, res) => {
  const i = db.get('SELECT * FROM inventario WHERE id = ?', [req.params.id]);
  if (!i) return res.status(404).json({ error: 'Refacción no encontrada' });
  const b = req.body;
  db.run('UPDATE inventario SET nombre = ?, sku = ?, costo = ?, precio = ?, minimo = ?, proveedor = ? WHERE id = ?',
    [b.nombre ?? i.nombre, b.sku ?? i.sku, b.costo === undefined ? i.costo : num(b.costo, 0), b.precio === undefined ? i.precio : num(b.precio, 0),
     b.minimo === undefined ? i.minimo : num(b.minimo, 0), b.proveedor ?? i.proveedor, i.id]);
  res.json(decorarInventario(db.get('SELECT * FROM inventario WHERE id = ?', [i.id])));
});
app.delete('/api/inventario/:id', requireAuth, (req, res) => { db.run('DELETE FROM inventario WHERE id = ?', [req.params.id]); res.json({ ok: true }); });
app.get('/api/inventario/:id/movimientos', requireAuth, (req, res) => {
  res.json(db.all('SELECT * FROM inventario_movimientos WHERE inventario_id = ? ORDER BY id DESC', [req.params.id]));
});
app.post('/api/inventario/:id/movimientos', requireAuth, (req, res) => {
  const i = db.get('SELECT * FROM inventario WHERE id = ?', [req.params.id]);
  if (!i) return res.status(404).json({ error: 'Refacción no encontrada' });
  const tipo = req.body.tipo === 'salida' ? 'salida' : 'entrada';
  const cantidad = num(req.body.cantidad, 0);
  if (cantidad <= 0) return res.status(400).json({ error: 'La cantidad debe ser mayor a cero' });
  if (tipo === 'salida' && Number(i.existencia) < cantidad) return res.status(400).json({ error: 'Existencia insuficiente' });
  db.run('UPDATE inventario SET existencia = existencia + ? WHERE id = ?', [tipo === 'entrada' ? cantidad : -cantidad, i.id]);
  const r = db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, orden_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [i.id, tipo, cantidad, req.body.motivo || '', req.body.orden_id ? Number(req.body.orden_id) : null, now()]);
  res.json({ movimiento: db.get('SELECT * FROM inventario_movimientos WHERE id = ?', [r.lastInsertRowid]), inventario: decorarInventario(db.get('SELECT * FROM inventario WHERE id = ?', [i.id])) });
});

// ---- lista de precios + importación masiva (CSV) ----
// Catálogo de servicios/mano de obra y refacciones con precio. Las
// cotizaciones y órdenes toman precios de aquí (el front llena el renglón).
// `codigo` es la llave: al importar, si el código ya existe se ACTUALIZA
// (nunca se duplica). En inventario la llave es el `sku`.
db.run(`CREATE TABLE IF NOT EXISTS precios (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL DEFAULT 'mano_obra',
  descripcion TEXT NOT NULL, codigo TEXT, costo REAL NOT NULL DEFAULT 0,
  precio REAL NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT, updated_at TEXT)`);
function decorarPrecio(p) { return { ...p, activo: p.activo === 1 }; }
app.get('/api/precios', requireAuth, (req, res) => {
  let q = 'SELECT * FROM precios';
  const p = [];
  if (req.query.tipo) { q += ' WHERE tipo = ?'; p.push(req.query.tipo); }
  q += ' ORDER BY tipo, descripcion';
  res.json(db.all(q, p).map(decorarPrecio));
});
app.post('/api/precios', requireAuth, (req, res) => {
  const b = req.body;
  const descripcion = String(b.descripcion || '').trim();
  if (!descripcion) return res.status(400).json({ error: 'La descripción es obligatoria' });
  const tipo = b.tipo === 'refaccion' ? 'refaccion' : 'mano_obra';
  const codigo = String(b.codigo || '').trim();
  if (codigo) {
    const dup = db.get('SELECT * FROM precios WHERE codigo = ?', [codigo]);
    if (dup) return res.status(400).json({ error: 'Ya existe un precio con ese código (se actualiza importando o editando, no se duplica)' });
  }
  const r = db.run('INSERT INTO precios (tipo, descripcion, codigo, costo, precio, categoria, activo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
    [tipo, descripcion, codigo, num(b.costo, 0), num(b.precio, 0), String(b.categoria || '').trim(), now(), now()]);
  res.json(decorarPrecio(db.get('SELECT * FROM precios WHERE id = ?', [r.lastInsertRowid])));
});
app.put('/api/precios/:id', requireAuth, (req, res) => {
  const p = db.get('SELECT * FROM precios WHERE id = ?', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Precio no encontrado' });
  const b = req.body;
  db.run('UPDATE precios SET tipo = ?, descripcion = ?, codigo = ?, costo = ?, precio = ?, categoria = ?, activo = ?, updated_at = ? WHERE id = ?',
    [b.tipo === 'refaccion' ? 'refaccion' : (b.tipo === 'mano_obra' ? 'mano_obra' : p.tipo),
     String(b.descripcion ?? p.descripcion).trim() || p.descripcion,
     b.codigo === undefined ? p.codigo : String(b.codigo).trim(),
     b.costo === undefined ? p.costo : num(b.costo, 0),
     b.precio === undefined ? p.precio : num(b.precio, 0),
     b.categoria === undefined ? (p.categoria || '') : String(b.categoria).trim(),
     b.activo === undefined ? p.activo : (b.activo ? 1 : 0), now(), p.id]);
  res.json(decorarPrecio(db.get('SELECT * FROM precios WHERE id = ?', [p.id])));
});
app.delete('/api/precios/:id', requireAuth, (req, res) => { db.run('DELETE FROM precios WHERE id = ?', [req.params.id]); res.json({ ok: true }); });

// Parser CSV sencillo: comas o punto y coma, comillas con "" escapadas,
// encabezado en la primera fila (nombres en minúsculas, sin acentos).
function parseCSV(texto) {
  const filas = [];
  let fila = [], campo = '', enComillas = false;
  const s = String(texto || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (enComillas) {
      if (c === '"') { if (s[i + 1] === '"') { campo += '"'; i++; } else enComillas = false; }
      else campo += c;
    } else if (c === '"') enComillas = true;
    else if (c === ',' || c === ';') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); campo = ''; filas.push(fila); fila = []; }
    else if (c !== '\r') campo += c;
  }
  fila.push(campo); filas.push(fila);
  const limpias = filas.filter((f) => f.some((c) => String(c).trim() !== ''));
  if (!limpias.length) return [];
  const norm = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const enc = limpias[0].map(norm);
  return limpias.slice(1).map((f) => { const o = {}; enc.forEach((k, idx) => { o[k] = String(f[idx] === undefined ? '' : f[idx]).trim(); }); return o; });
}
const numCSV = (v) => { const n = parseFloat(String(v === undefined ? '' : v).replace(/[$,\s]/g, '')); return isNaN(n) ? null : n; };
// Importar lista de precios. Columnas: tipo,descripcion,codigo,costo,precio
// (tipo: mano_obra|servicio|refaccion; codigo opcional pero recomendado:
// es la llave para actualizar sin duplicar).
app.post('/api/precios/importar', requireAuth, (req, res) => {
  const filas = parseCSV(req.body.csv);
  if (!filas.length) return res.status(400).json({ error: 'El CSV no trae filas (revisa el encabezado)' });
  let insertados = 0, actualizados = 0; const errores = [];
  filas.forEach((f, idx) => {
    const linea = idx + 2;
    const descripcion = String(f.descripcion || f.nombre || f.servicio || '').trim();
    const precio = numCSV(f.precio);
    if (!descripcion) { errores.push({ linea, error: 'Falta la descripción' }); return; }
    if (precio === null || precio < 0) { errores.push({ linea, error: 'Precio inválido o faltante' }); return; }
    const tipoRaw = String(f.tipo || '').trim().toLowerCase();
    const tipo = (tipoRaw === 'refaccion' || tipoRaw === 'refacción') ? 'refaccion' : 'mano_obra';
    const codigo = String(f.codigo || f.clave || f.sku || '').trim();
    const costo = numCSV(f.costo) || 0;
    const categoria = String(f.categoria || f.especialidad || '').trim();
    const existente = codigo ? db.get('SELECT * FROM precios WHERE codigo = ?', [codigo]) : null;
    if (existente) {
      db.run('UPDATE precios SET tipo = ?, descripcion = ?, costo = ?, precio = ?, categoria = ?, activo = 1, updated_at = ? WHERE id = ?', [tipo, descripcion, costo, precio, categoria || existente.categoria || '', now(), existente.id]);
      actualizados++;
    } else {
      db.run('INSERT INTO precios (tipo, descripcion, codigo, costo, precio, categoria, activo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)', [tipo, descripcion, codigo, costo, precio, categoria, now(), now()]);
      insertados++;
    }
  });
  res.json({ insertados, actualizados, errores, total_filas: filas.length });
});
// Carga inicial / actualización de inventario por CSV. Columnas:
// nombre,codigo,costo,precio,existencia,minimo,proveedor — el `codigo`
// es el SKU: si ya existe, actualiza (la existencia del CSV REEMPLAZA a la
// actual, pensada para la carga inicial) y registra el ajuste como
// movimiento de inventario «Carga inicial / importación».
app.post('/api/inventario/importar', requireAuth, (req, res) => {
  const filas = parseCSV(req.body.csv);
  if (!filas.length) return res.status(400).json({ error: 'El CSV no trae filas (revisa el encabezado)' });
  let insertados = 0, actualizados = 0; const errores = [];
  filas.forEach((f, idx) => {
    const linea = idx + 2;
    const nombre = String(f.nombre || f.descripcion || '').trim();
    if (!nombre) { errores.push({ linea, error: 'Falta el nombre' }); return; }
    const sku = String(f.codigo || f.sku || f.clave || '').trim();
    const costo = numCSV(f.costo), precio = numCSV(f.precio);
    const existencia = numCSV(f.existencia), minimo = numCSV(f.minimo);
    if (precio === null || precio < 0) { errores.push({ linea, error: 'Precio inválido o faltante' }); return; }
    const existente = sku ? db.get('SELECT * FROM inventario WHERE sku = ?', [sku]) : null;
    if (existente) {
      const nuevaExist = existencia === null ? Number(existente.existencia) : existencia;
      db.run('UPDATE inventario SET nombre = ?, costo = ?, precio = ?, existencia = ?, minimo = ?, proveedor = ? WHERE id = ?',
        [nombre, costo === null ? existente.costo : costo, precio, nuevaExist, minimo === null ? existente.minimo : minimo, String(f.proveedor || existente.proveedor || ''), existente.id]);
      if (nuevaExist !== Number(existente.existencia)) {
        db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, created_at) VALUES (?, ?, ?, ?, ?)',
          [existente.id, nuevaExist > Number(existente.existencia) ? 'entrada' : 'salida', Math.abs(nuevaExist - Number(existente.existencia)), 'Ajuste por importación CSV', now()]);
      }
      actualizados++;
    } else {
      const r = db.run('INSERT INTO inventario (nombre, sku, costo, precio, existencia, minimo, proveedor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [nombre, sku, costo || 0, precio, existencia || 0, minimo || 0, String(f.proveedor || ''), now()]);
      if ((existencia || 0) > 0) {
        db.run('INSERT INTO inventario_movimientos (inventario_id, tipo, cantidad, motivo, created_at) VALUES (?, ?, ?, ?, ?)',
          [Number(r.lastInsertRowid), 'entrada', existencia, 'Carga inicial por importación CSV', now()]);
      }
      insertados++;
    }
  });
  res.json({ insertados, actualizados, errores, total_filas: filas.length });
});

// ---- estaciones de trabajo (bahías / rampas) ----
// Catálogo editable de estaciones. Cada orden dentro del taller puede
// tener estación asignada (además del mecánico); los cambios se registran
// como movimientos. El tablero muestra la ocupación; el cierre incluye la
// estación donde pernocta cada vehículo. Al entregar o cancelar la orden,
// la estación se libera (queda registrado el movimiento).
db.run(`CREATE TABLE IF NOT EXISTS estaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL,
  activa INTEGER NOT NULL DEFAULT 1, created_at TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS estacion_movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, orden_id INTEGER NOT NULL,
  estacion_id INTEGER, tipo TEXT NOT NULL, nota TEXT,
  usuario TEXT, created_at TEXT)`);
try { db.run('ALTER TABLE ordenes ADD COLUMN estacion_id INTEGER'); } catch (e) { /* ya existe */ }
function decorarEstacion(e) {
  const ocup = db.get(`SELECT o.id AS orden_id, o.folio, o.estado, o.vehiculo_id, o.mecanico_id
    FROM ordenes o WHERE o.estacion_id = ? AND o.estado NOT IN ('entregado', 'cancelada') ORDER BY o.id LIMIT 1`, [e.id]);
  let detalle = null;
  if (ocup) {
    const veh = db.get('SELECT marca, modelo, anio, placas FROM vehiculos WHERE id = ?', [ocup.vehiculo_id]);
    const mec = ocup.mecanico_id ? db.get('SELECT nombre FROM mecanicos WHERE id = ?', [ocup.mecanico_id]) : null;
    detalle = { ...ocup, vehiculo_texto: veh ? `${veh.marca || ''} ${veh.modelo || ''} ${veh.anio || ''} · ${veh.placas || 'sin placas'}`.trim() : '', mecanico_nombre: mec ? mec.nombre : null };
  }
  let camara = null;
  try {
    const cam = db.get('SELECT id, nombre, url_snapshot FROM camaras WHERE estacion_id = ? AND activa = 1 ORDER BY id LIMIT 1', [e.id]);
    if (cam) camara = cam;
  } catch (err) { /* la columna puede no existir en bases muy viejas */ }
  return { ...e, activa: e.activa === 1, ocupada: !!ocup, orden_actual: detalle, camara };
}
app.get('/api/estaciones', requireAuth, (req, res) => res.json(db.all('SELECT * FROM estaciones ORDER BY nombre').map(decorarEstacion)));
app.post('/api/estaciones', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre de la estación es obligatorio (ej. Bahía 1, Rampa 2)' });
  if (db.get('SELECT id FROM estaciones WHERE nombre = ?', [nombre])) return res.status(400).json({ error: 'Ya existe una estación con ese nombre' });
  const r = db.run('INSERT INTO estaciones (nombre, activa, created_at) VALUES (?, 1, ?)', [nombre, now()]);
  res.json(decorarEstacion(db.get('SELECT * FROM estaciones WHERE id = ?', [r.lastInsertRowid])));
});
app.put('/api/estaciones/:id', requireAuth, (req, res) => {
  const e = db.get('SELECT * FROM estaciones WHERE id = ?', [req.params.id]);
  if (!e) return res.status(404).json({ error: 'Estación no encontrada' });
  db.run('UPDATE estaciones SET nombre = ?, activa = ? WHERE id = ?',
    [String(req.body.nombre ?? e.nombre).trim() || e.nombre, req.body.activa === undefined ? e.activa : (req.body.activa ? 1 : 0), e.id]);
  res.json(decorarEstacion(db.get('SELECT * FROM estaciones WHERE id = ?', [e.id])));
});
app.delete('/api/estaciones/:id', requireAuth, (req, res) => {
  const ocup = db.get("SELECT id FROM ordenes WHERE estacion_id = ? AND estado NOT IN ('entregado','cancelada')", [req.params.id]);
  if (ocup) return res.status(400).json({ error: 'La estación está ocupada por una orden activa; primero muévela o libérala' });
  db.run('DELETE FROM estaciones WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});
function registrarMovEstacion(ordenId, estacionId, tipo, req, nota) {
  db.run('INSERT INTO estacion_movimientos (orden_id, estacion_id, tipo, nota, usuario, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [ordenId, estacionId || null, tipo, nota || '', req && req.user ? req.user.username : '', now()]);
}
function asignarEstacion(orden, estacionId, req, nota) {
  const nueva = estacionId ? Number(estacionId) : null;
  if ((orden.estacion_id || null) === nueva) return;
  if (nueva) {
    const est = db.get('SELECT * FROM estaciones WHERE id = ?', [nueva]);
    if (!est) throw Object.assign(new Error('Estación no encontrada'), { status: 400 });
    const ocup = db.get("SELECT folio FROM ordenes WHERE estacion_id = ? AND estado NOT IN ('entregado','cancelada') AND id <> ?", [nueva, orden.id]);
    if (ocup) throw Object.assign(new Error(`La estación ${est.nombre} ya está ocupada por la orden ${ocup.folio}`), { status: 400 });
  }
  db.run('UPDATE ordenes SET estacion_id = ?, updated_at = ? WHERE id = ?', [nueva, now(), orden.id]);
  registrarMovEstacion(orden.id, nueva, nueva ? (orden.estacion_id ? 'cambio' : 'asignacion') : 'liberada', req, nota);
  orden.estacion_id = nueva;
}
function liberarEstacion(orden, req) {
  if (!orden.estacion_id) return;
  db.run('UPDATE ordenes SET estacion_id = NULL WHERE id = ?', [orden.id]);
  registrarMovEstacion(orden.id, orden.estacion_id, 'liberada', req, 'Orden ' + orden.estado);
  orden.estacion_id = null;
}
app.post('/api/ordenes/:id/estacion', requireAuth, (req, res) => {
  const o = db.get('SELECT * FROM ordenes WHERE id = ?', [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Orden no encontrada' });
  if (['entregado', 'cancelada'].includes(o.estado)) return res.status(400).json({ error: 'La orden ya está cerrada; no ocupa estación' });
  try { asignarEstacion(o, req.body.estacion_id ? Number(req.body.estacion_id) : null, req, req.body.nota); }
  catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  res.json(detalleOrden(db.get('SELECT * FROM ordenes WHERE id = ?', [o.id])));
});

// ---- especialidades de mecánicos y tipos de trabajo ----
// Catálogo editable de especialidades (semilla de Taller Carrillo:
// Suspensión y Mecánica general). Los precios y los renglones llevan
// `categoria` = tipo de trabajo (normalmente el nombre de una
// especialidad). Al asignar mecánico, la app sugiere primero a los de la
// especialidad del tipo de trabajo PREDOMINANTE de la orden.
db.run(`CREATE TABLE IF NOT EXISTS especialidades (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT UNIQUE NOT NULL, created_at TEXT)`);
for (const esp of ['Suspensión', 'Mecánica general']) {
  db.run('INSERT OR IGNORE INTO especialidades (nombre, created_at) VALUES (?, ?)', [esp, now()]);
}
try { db.run('ALTER TABLE mecanicos ADD COLUMN especialidad TEXT'); } catch (e) { /* ya existe */ }
try { db.run('ALTER TABLE precios ADD COLUMN categoria TEXT'); } catch (e) { /* ya existe */ }
try { db.run('ALTER TABLE orden_renglones ADD COLUMN categoria TEXT'); } catch (e) { /* ya existe */ }
try { db.run('ALTER TABLE cotizacion_renglones ADD COLUMN categoria TEXT'); } catch (e) { /* ya existe */ }
app.get('/api/especialidades', requireAuth, (req, res) => res.json(db.all('SELECT * FROM especialidades ORDER BY nombre')));
app.post('/api/especialidades', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre de la especialidad es obligatorio' });
  if (db.get('SELECT id FROM especialidades WHERE nombre = ?', [nombre])) return res.status(400).json({ error: 'Esa especialidad ya existe' });
  const r = db.run('INSERT INTO especialidades (nombre, created_at) VALUES (?, ?)', [nombre, now()]);
  res.json(db.get('SELECT * FROM especialidades WHERE id = ?', [r.lastInsertRowid]));
});
app.delete('/api/especialidades/:id', requireAuth, (req, res) => { db.run('DELETE FROM especialidades WHERE id = ?', [req.params.id]); res.json({ ok: true }); });
// Tipo de trabajo predominante de una orden: la categoría con MAYOR
// importe sumado entre sus renglones (sin categoría no cuenta).
function tipoPredominanteOrden(ordenId) {
  const rows = db.all(`SELECT categoria, SUM(cantidad * precio_unitario) AS imp FROM orden_renglones
    WHERE orden_id = ? AND categoria IS NOT NULL AND categoria <> '' GROUP BY categoria ORDER BY imp DESC`, [ordenId]);
  return rows.length ? rows[0].categoria : null;
}
// Mecánicos ordenados para asignar: primero los de la especialidad del
// tipo predominante (activos), luego el resto.
function mecanicosSugeridos(ordenId) {
  const pred = tipoPredominanteOrden(ordenId);
  const mecs = db.all('SELECT * FROM mecanicos WHERE activo = 1 ORDER BY nombre');
  const norm = (s) => String(s || '').trim().toLowerCase();
  return {
    tipo_predominante: pred,
    mecanicos: mecs.map((m) => ({ ...m, sugerido: !!pred && norm(m.especialidad) === norm(pred) }))
      .sort((a, b) => (b.sugerido - a.sugerido) || a.nombre.localeCompare(b.nombre)),
  };
}

// ---- ingresos y egresos (dinero) ----
app.get('/api/movimientos', requireAuth, (req, res) => {
  const mes = req.query.mes || hoyISO().slice(0, 7);
  let q = "SELECT * FROM movimientos WHERE substr(fecha, 1, 7) = ?";
  const p = [mes];
  if (req.query.tipo) { q += ' AND tipo = ?'; p.push(req.query.tipo); }
  q += ' ORDER BY fecha DESC, id DESC';
  const rows = db.all(q, p);
  res.json({
    mes, movimientos: rows,
    total_ingresos: round2(rows.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + Number(x.monto), 0)),
    total_egresos: round2(rows.filter((x) => x.tipo === 'egreso').reduce((a, x) => a + Number(x.monto), 0)),
  });
});
app.post('/api/movimientos', requireAuth, (req, res) => {
  const b = req.body;
  const tipo = b.tipo === 'egreso' ? 'egreso' : 'ingreso';
  const concepto = String(b.concepto || '').trim();
  if (!concepto) return res.status(400).json({ error: 'El concepto es obligatorio' });
  const monto = num(b.monto, 0);
  if (monto <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  const fecha = b.fecha && fechaValida(b.fecha) ? b.fecha : hoyISO();
  const id = registrarMovimientoDinero({ tipo, concepto, categoria: b.categoria || '', monto, metodo: b.metodo, orden_id: b.orden_id ? Number(b.orden_id) : null, cliente_id: b.cliente_id ? Number(b.cliente_id) : null, fecha });
  res.json(db.get('SELECT * FROM movimientos WHERE id = ?', [id]));
});
app.delete('/api/movimientos/:id', requireAuth, (req, res) => { db.run('DELETE FROM movimientos WHERE id = ?', [req.params.id]); res.json({ ok: true }); });
app.get('/api/dinero/corte', requireAuth, (req, res) => {
  const fecha = req.query.fecha && fechaValida(req.query.fecha) ? req.query.fecha : hoyISO();
  const rows = db.all('SELECT * FROM movimientos WHERE fecha = ? ORDER BY id', [fecha]);
  const porMetodo = {};
  for (const m of METODOS) porMetodo[m] = { ingresos: 0, egresos: 0 };
  for (const r of rows) porMetodo[r.metodo][r.tipo === 'ingreso' ? 'ingresos' : 'egresos'] += Number(r.monto);
  for (const m of METODOS) { porMetodo[m].ingresos = round2(porMetodo[m].ingresos); porMetodo[m].egresos = round2(porMetodo[m].egresos); }
  res.json({
    fecha, movimientos: rows, por_metodo: porMetodo,
    total_ingresos: round2(rows.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + Number(x.monto), 0)),
    total_egresos: round2(rows.filter((x) => x.tipo === 'egreso').reduce((a, x) => a + Number(x.monto), 0)),
  });
});

// ---- cobros y rastreo de pagos (cuentas por cobrar) ----
app.get('/api/cuentas', requireAuth, (req, res) => {
  res.json(db.all('SELECT * FROM cuentas ORDER BY id DESC').map(decorarCuenta));
});
app.post('/api/cuentas', requireAuth, (req, res) => {
  const b = req.body;
  const cliente = db.get('SELECT id FROM clientes WHERE id = ?', [Number(b.cliente_id)]);
  if (!cliente) return res.status(400).json({ error: 'Elige el cliente' });
  const total = num(b.total, 0);
  if (total <= 0) return res.status(400).json({ error: 'El total debe ser mayor a cero' });
  if (b.fecha_compromiso && !fechaValida(b.fecha_compromiso)) return res.status(400).json({ error: 'Fecha compromiso inválida' });
  const r = db.run('INSERT INTO cuentas (cliente_id, orden_id, cotizacion_id, total, fecha_compromiso, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [cliente.id, b.orden_id ? Number(b.orden_id) : null, b.cotizacion_id ? Number(b.cotizacion_id) : null, total, b.fecha_compromiso || null, now()]);
  res.json(decorarCuenta(db.get('SELECT * FROM cuentas WHERE id = ?', [r.lastInsertRowid])));
});
app.get('/api/cuentas/:id', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cuentas WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cuenta no encontrada' });
  const abonos = db.all('SELECT * FROM pagos WHERE cuenta_id = ? OR (cuenta_id IS NULL AND orden_id = ?) ORDER BY fecha, id', [c.id, c.orden_id || -1]);
  res.json({ cuenta: decorarCuenta(c), abonos });
});
app.post('/api/cuentas/:id/abonos', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM cuentas WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cuenta no encontrada' });
  const monto = num(req.body.monto, 0);
  if (monto <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  const antes = decorarCuenta(c);
  if (monto - antes.saldo > 0.005) return res.status(400).json({ error: `El abono ($${monto.toFixed(2)}) pasa del saldo ($${antes.saldo.toFixed(2)})` });
  const metodo = metodoValido(req.body.metodo);
  const fecha = req.body.fecha && fechaValida(req.body.fecha) ? req.body.fecha : hoyISO();
  const pagoId = registrarPago({ cuenta_id: c.id, orden_id: c.orden_id, cliente_id: c.cliente_id, monto, metodo, fecha, concepto: req.body.concepto || ('Abono ' + (antes.orden_folio || 'cuenta #' + c.id)) });
  registrarMovimientoDinero({ tipo: 'ingreso', concepto: 'Abono ' + (antes.orden_folio || 'cuenta #' + c.id), categoria: 'cobros', monto, metodo, orden_id: c.orden_id, cliente_id: c.cliente_id, fecha });
  res.json({ pago: db.get('SELECT * FROM pagos WHERE id = ?', [pagoId]), cuenta: decorarCuenta(db.get('SELECT * FROM cuentas WHERE id = ?', [c.id])) });
});

// ---- «Pagos pendientes»: vista encima de Cobros (todo lo por cobrar) ----
app.get('/api/pagos-pendientes', requireAuth, (req, res) => {
  const cuentas = db.all('SELECT * FROM cuentas ORDER BY fecha_compromiso ASC, id').map(decorarCuenta)
    .filter((c) => c.saldo > 0.005);
  res.json({
    cuentas,
    total_pendiente: round2(cuentas.reduce((a, c) => a + c.saldo, 0)),
    vencidos: cuentas.filter((c) => c.semaforo === 'vencido').length,
    por_vencer: cuentas.filter((c) => c.semaforo === 'por_vencer').length,
    al_corriente: cuentas.filter((c) => c.semaforo === 'al_corriente').length,
  });
});

// ---- conciliación de depósitos ----
app.get('/api/depositos', requireAuth, (req, res) => {
  const rows = db.all('SELECT * FROM depositos ORDER BY fecha DESC, id DESC');
  res.json(rows.map((d) => {
    const pago = d.pago_id ? db.get('SELECT * FROM pagos WHERE id = ?', [d.pago_id]) : null;
    return { ...d, conciliado: !!d.pago_id, pago, diferencia: pago ? round2(Number(d.monto) - Number(pago.monto)) : null };
  }));
});
app.post('/api/depositos', requireAuth, (req, res) => {
  const b = req.body;
  const monto = num(b.monto, 0);
  if (monto <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  const fecha = b.fecha && fechaValida(b.fecha) ? b.fecha : hoyISO();
  const r = db.run('INSERT INTO depositos (fecha, banco, monto, referencia, created_at) VALUES (?, ?, ?, ?, ?)',
    [fecha, b.banco || '', monto, b.referencia || '', now()]);
  res.json(db.get('SELECT * FROM depositos WHERE id = ?', [r.lastInsertRowid]));
});
app.post('/api/depositos/:id/casar', requireAuth, (req, res) => {
  const d = db.get('SELECT * FROM depositos WHERE id = ?', [req.params.id]);
  if (!d) return res.status(404).json({ error: 'Depósito no encontrado' });
  if (d.pago_id) return res.status(400).json({ error: 'Ese depósito ya está conciliado' });
  const pago = db.get('SELECT * FROM pagos WHERE id = ?', [Number(req.body.pago_id)]);
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  if (pago.deposito_id) return res.status(400).json({ error: 'Ese pago ya está casado con otro depósito' });
  db.run('UPDATE depositos SET pago_id = ? WHERE id = ?', [pago.id, d.id]);
  db.run('UPDATE pagos SET deposito_id = ? WHERE id = ?', [d.id, pago.id]);
  res.json({ deposito: db.get('SELECT * FROM depositos WHERE id = ?', [d.id]), pago: db.get('SELECT * FROM pagos WHERE id = ?', [pago.id]), diferencia: round2(Number(d.monto) - Number(pago.monto)) });
});
app.post('/api/depositos/:id/descasar', requireAuth, (req, res) => {
  const d = db.get('SELECT * FROM depositos WHERE id = ?', [req.params.id]);
  if (!d) return res.status(404).json({ error: 'Depósito no encontrado' });
  if (d.pago_id) db.run('UPDATE pagos SET deposito_id = NULL WHERE id = ?', [d.pago_id]);
  db.run('UPDATE depositos SET pago_id = NULL WHERE id = ?', [d.id]);
  res.json(db.get('SELECT * FROM depositos WHERE id = ?', [d.id]));
});
app.get('/api/conciliacion', requireAuth, (req, res) => {
  const depositosSinCasar = db.all('SELECT * FROM depositos WHERE pago_id IS NULL ORDER BY fecha, id');
  const pagosSinDeposito = db.all("SELECT p.*, c.nombre AS cliente_nombre FROM pagos p LEFT JOIN clientes c ON c.id = p.cliente_id WHERE p.deposito_id IS NULL AND p.metodo IN ('transferencia', 'tarjeta') ORDER BY p.fecha, p.id");
  const casados = db.all('SELECT d.*, p.monto AS pago_monto, p.concepto AS pago_concepto FROM depositos d JOIN pagos p ON p.id = d.pago_id ORDER BY d.fecha DESC, d.id DESC')
    .map((d) => ({ ...d, diferencia: round2(Number(d.monto) - Number(d.pago_monto)) }));
  res.json({
    depositos_sin_casar: depositosSinCasar, pagos_sin_deposito: pagosSinDeposito, casados,
    con_diferencia: casados.filter((x) => Math.abs(x.diferencia) > 0.005),
  });
});

// ---- entradas y salidas: bitácora de vehículos ----
app.get('/api/bitacora', requireAuth, (req, res) => {
  let q = 'SELECT * FROM bitacora_vehiculos';
  const conds = [], p = [];
  if (req.query.fecha) { conds.push('substr(entrada_at, 1, 10) = ?'); p.push(req.query.fecha); }
  if (req.query.vehiculo_id) { conds.push('vehiculo_id = ?'); p.push(Number(req.query.vehiculo_id)); }
  if (req.query.orden_id) { conds.push('orden_id = ?'); p.push(Number(req.query.orden_id)); }
  if (req.query.abierta === '1') conds.push('salida_at IS NULL');
  if (conds.length) q += ' WHERE ' + conds.join(' AND ');
  q += ' ORDER BY id DESC';
  res.json(db.all(q, p).map((b) => ({
    ...decorarBitacora(b),
    fotos: db.all('SELECT id, foto_path, created_at FROM fotos WHERE entidad = ? AND entidad_id = ? ORDER BY id', ['bitacora', b.id]),
  })));
});
app.post('/api/bitacora/entrada', requireAuth, (req, res) => {
  const b = req.body;
  const vehiculo = db.get('SELECT * FROM vehiculos WHERE id = ?', [Number(b.vehiculo_id)]);
  if (!vehiculo) return res.status(400).json({ error: 'Elige el vehículo' });
  if (entradaAbierta(vehiculo.id)) return res.status(400).json({ error: 'Ese vehículo ya está dentro del taller (tiene una entrada abierta)' });
  const errEm = checarEmergencia(req, b);
  if (errEm) return res.status(400).json({ error: errEm });
  const id = abrirEntrada({ vehiculo_id: vehiculo.id, orden_id: b.orden_id ? Number(b.orden_id) : null, km_entrada: b.km_entrada, nivel_gasolina: b.nivel_gasolina || '', recibe: b.recibe || req.user.username, emergencia: datosEmergencia(req, b) });
  res.json(decorarBitacora(db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [id])));
});
app.post('/api/bitacora/:id/salida', requireAuth, (req, res) => {
  const b = db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Registro no encontrado' });
  if (b.salida_at) return res.status(400).json({ error: 'Ese vehículo ya salió' });
  const errSat = validarSatisfaccion(req, req.body);
  if (errSat) return res.status(400).json({ error: errSat });
  const errEm = checarEmergencia(req, req.body);
  if (errEm) return res.status(400).json({ error: errEm });
  const errRet = validarRetiro(req.body);
  if (errRet) return res.status(400).json({ error: errRet });
  const emS = datosEmergencia(req, req.body);
  const retS = datosRetiro(req, req.body);
  db.run(`UPDATE bitacora_vehiculos SET salida_at = ?, km_salida = ?, entrega = ?, conformidad = ?,
      salida_emergencia = ?, salida_motivo = ?, salida_autorizo = ?,
      salida_explicacion = ?, salida_autorizo = ? WHERE id = ?`,
    [now(), req.body.km_salida === undefined || req.body.km_salida === '' ? null : num(req.body.km_salida), req.body.entrega || req.user.username, req.body.conformidad || '', emS.emergencia, emS.motivo, emS.autorizo, retS.explicacion, retS.autorizo, b.id]);
  const errAp = aplicarSatisfaccion(b.id, req, req.body);
  if (errAp) return res.status(400).json({ error: errAp });
  res.json(decorarBitacora(db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [b.id])));
});
app.post('/api/bitacora/:id/fotos', requireAuth, (req, res) => {
  const b = db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Registro no encontrado' });
  const p = guardarBase64(req.body.foto_base64, '.jpg');
  if (!p) return res.status(400).json({ error: 'Falta la foto' });
  const r = db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', b.id, p, now()]);
  res.json({ id: Number(r.lastInsertRowid), foto_path: p });
});

// ---- entradas y salidas: personal (mecánicos) ----
app.get('/api/personal', requireAuth, (req, res) => {
  const fecha = req.query.fecha && fechaValida(req.query.fecha) ? req.query.fecha : hoyISO();
  const regs = db.all('SELECT r.*, m.nombre AS mecanico_nombre FROM registro_personal r JOIN mecanicos m ON m.id = r.mecanico_id WHERE r.fecha = ? ORDER BY m.nombre', [fecha]);
  const mecanicos = db.all('SELECT * FROM mecanicos WHERE activo = 1 ORDER BY nombre').map((m) => {
    const reg = regs.find((x) => x.mecanico_id === m.id) || null;
    return { mecanico: m, registro: reg, estado: !reg ? 'sin_registro' : (reg.salida_at ? 'salio' : 'adentro') };
  });
  res.json({ fecha, registros: regs, mecanicos });
});
app.post('/api/personal/marcar', requireAuth, (req, res) => {
  const m = db.get('SELECT * FROM mecanicos WHERE id = ?', [Number(req.body.mecanico_id)]);
  if (!m) return res.status(400).json({ error: 'Mecánico no encontrado' });
  const tipo = req.body.tipo === 'salida' ? 'salida' : 'entrada';
  const fecha = hoyISO();
  let reg = db.get('SELECT * FROM registro_personal WHERE mecanico_id = ? AND fecha = ?', [m.id, fecha]);
  if (tipo === 'entrada') {
    if (reg && reg.entrada_at && !reg.salida_at) return res.status(400).json({ error: `${m.nombre} ya marcó entrada hoy` });
    if (!reg) {
      const r = db.run('INSERT INTO registro_personal (mecanico_id, fecha, entrada_at, created_at) VALUES (?, ?, ?, ?)', [m.id, fecha, now(), now()]);
      reg = db.get('SELECT * FROM registro_personal WHERE id = ?', [r.lastInsertRowid]);
    } else {
      db.run('UPDATE registro_personal SET entrada_at = ?, salida_at = NULL WHERE id = ?', [now(), reg.id]);
      reg = db.get('SELECT * FROM registro_personal WHERE id = ?', [reg.id]);
    }
  } else {
    if (!reg || !reg.entrada_at) return res.status(400).json({ error: `${m.nombre} no tiene entrada registrada hoy` });
    if (reg.salida_at) return res.status(400).json({ error: `${m.nombre} ya marcó salida hoy` });
    db.run('UPDATE registro_personal SET salida_at = ? WHERE id = ?', [now(), reg.id]);
    reg = db.get('SELECT * FROM registro_personal WHERE id = ?', [reg.id]);
  }
  res.json({ ...reg, mecanico_nombre: m.nombre });
});

// ---- cámaras (monitoreo ligado a entradas y salidas) ----
// Registro de cámaras del taller. Las principales son las de la PUERTA /
// ACCESO (es_acceso=1): la bitácora puede guardar la foto de ese momento
// como evidencia. La rejilla usa la URL de foto instantánea (snapshot) que
// la mayoría de los DVR (Hikvision, Dahua y similares) exponen; el video en
// vivo HLS/WebRTC es FASE 2 (ver README). Sin prometer RTSP en navegador.
db.run(`CREATE TABLE IF NOT EXISTS camaras (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, zona TEXT,
  url_snapshot TEXT, url_hls TEXT, es_acceso INTEGER NOT NULL DEFAULT 0,
  activa INTEGER NOT NULL DEFAULT 1, created_at TEXT)`);
app.get('/api/camaras', requireAuth, (req, res) => res.json(db.all('SELECT * FROM camaras ORDER BY es_acceso DESC, nombre').map(decorarCamara)));
// Cada cámara puede ligarse a una ESTACIÓN (además de la de acceso): la
// tarjeta de la estación en el tablero y la ficha de la orden muestran la
// foto actual de su cámara. Sin cámara ligada, simplemente no hay imagen.
try { db.run('ALTER TABLE camaras ADD COLUMN estacion_id INTEGER'); } catch (e) { /* ya existe */ }
function decorarCamara(c) {
  const est = c.estacion_id ? db.get('SELECT nombre FROM estaciones WHERE id = ?', [c.estacion_id]) : null;
  return { ...c, es_acceso: c.es_acceso === 1, activa: c.activa === 1, estacion_nombre: est ? est.nombre : null };
}
app.post('/api/camaras', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre de la cámara es obligatorio' });
  const r = db.run('INSERT INTO camaras (nombre, zona, url_snapshot, url_hls, es_acceso, estacion_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [nombre, req.body.zona || '', req.body.url_snapshot || '', req.body.url_hls || '', req.body.es_acceso ? 1 : 0, req.body.estacion_id ? Number(req.body.estacion_id) : null, now()]);
  res.json(decorarCamara(db.get('SELECT * FROM camaras WHERE id = ?', [r.lastInsertRowid])));
});
app.put('/api/camaras/:id', requireAuth, (req, res) => {
  const c = db.get('SELECT * FROM camaras WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cámara no encontrada' });
  const b = req.body;
  db.run('UPDATE camaras SET nombre = ?, zona = ?, url_snapshot = ?, url_hls = ?, es_acceso = ?, activa = ?, estacion_id = ? WHERE id = ?',
    [b.nombre ?? c.nombre, b.zona ?? c.zona, b.url_snapshot ?? c.url_snapshot, b.url_hls ?? c.url_hls,
     b.es_acceso === undefined ? c.es_acceso : (b.es_acceso ? 1 : 0), b.activa === undefined ? c.activa : (b.activa ? 1 : 0),
     b.estacion_id === undefined ? c.estacion_id : (b.estacion_id ? Number(b.estacion_id) : null), c.id]);
  res.json(decorarCamara(db.get('SELECT * FROM camaras WHERE id = ?', [c.id])));
});
app.delete('/api/camaras/:id', requireAuth, (req, res) => { db.run('DELETE FROM camaras WHERE id = ?', [req.params.id]); res.json({ ok: true }); });
// Foto actual de una cámara pedida DESDE el servidor. Ojo: en el despliegue
// real la app vive en la nube y el DVR en la red local del taller, así que
// esta ruta solo funciona si el servidor está en la misma red que el DVR.
// La rejilla de la tablet carga la URL de snapshot DIRECTAMENTE desde el
// navegador (misma WiFi) y las capturas de evidencia suben la imagen al
// servidor (ver leer-placa y capturar-camara). Esta ruta queda como apoyo
// para instalaciones locales.
app.get('/api/camaras/:id/foto', requireAuth, async (req, res) => {
  const c = db.get('SELECT * FROM camaras WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Cámara no encontrada' });
  if (!c.url_snapshot) return res.status(400).json({ error: 'Esta cámara no tiene URL de foto instantánea' });
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(c.url_snapshot, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return res.status(502).json({ error: 'La cámara respondió ' + r.status });
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  } catch (e) {
    res.status(502).json({ error: 'Sin señal de la cámara' });
  }
});
// «Capturar de cámara»: guarda la foto de la cámara de acceso de ese momento
// como evidencia de un movimiento de la bitácora. Como el servidor (nube) no
// alcanza el DVR local, lo normal es que la TABLET suba la imagen ya tomada
// (foto_base64, de la URL de snapshot cargada en su red o de su propia
// cámara). Sin foto subida, se intenta el fetch desde el servidor (solo
// viable si la app corriera dentro de la misma red local del taller).
app.post('/api/bitacora/:id/capturar-camara', requireAuth, async (req, res) => {
  const b = db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Registro no encontrado' });
  if (req.body.foto_base64) {
    const nombre = guardarBase64(req.body.foto_base64, '.jpg');
    if (!nombre) return res.status(400).json({ error: 'No se pudo guardar la foto' });
    const fr = db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', b.id, nombre, now()]);
    return res.json({ id: Number(fr.lastInsertRowid), foto_path: nombre, camara: req.body.camara_nombre || 'Cámara de la tablet' });
  }
  let cam = null;
  if (req.body.camara_id) cam = db.get('SELECT * FROM camaras WHERE id = ?', [Number(req.body.camara_id)]);
  if (!cam) cam = db.get('SELECT * FROM camaras WHERE es_acceso = 1 AND activa = 1 ORDER BY id LIMIT 1');
  if (!cam) return res.status(400).json({ error: 'No hay cámara de acceso registrada (márcala en Cámaras)' });
  if (!cam.url_snapshot) return res.status(400).json({ error: 'La cámara de acceso no tiene URL de foto instantánea' });
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(cam.url_snapshot, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return res.status(502).json({ error: 'La cámara respondió ' + r.status });
    const buf = Buffer.from(await r.arrayBuffer());
    const nombre = crypto.randomBytes(12).toString('hex') + '.jpg';
    fs.writeFileSync(path.join(UPLOAD_DIR, nombre), buf);
    const fr = db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', b.id, nombre, now()]);
    res.json({ id: Number(fr.lastInsertRowid), foto_path: nombre, camara: cam.nombre });
  } catch (e) {
    res.status(502).json({ error: 'Sin señal de la cámara de acceso' });
  }
});

// Configuración del horario de acceso: la lee cualquiera con sesión; solo
// el admin la cambia. Incluye si AHORA estamos en ventana y si la ventana
// acaba de terminar (para ofrecer el cierre del día).
app.get('/api/config/horario-acceso', requireAuth, (req, res) => {
  const cfg = configHorario();
  const ahora = horaLocalEn(now(), cfg.zona_horaria);
  const fin = minutosHHMM(cfg.fin);
  let minutosDesdeFin = ahora - fin;
  if (minutosDesdeFin < 0) minutosDesdeFin += 1440;
  res.json({
    ...cfg,
    en_ventana_ahora: dentroDeVentana(ahora, cfg),
    sugerir_cierre: !dentroDeVentana(ahora, cfg) && minutosDesdeFin >= 0 && minutosDesdeFin <= 180,
  });
});
// Nombre del negocio (encabezado, login, desglose, cierre). Lo lee
// cualquiera con sesión (y el login lo pide sin sesión vía /api/publico);
// solo el admin lo cambia.
app.get('/api/publico', (req, res) => res.json({ negocio: nombreNegocio() }));
app.get('/api/config/negocio', requireAuth, (req, res) => res.json({ negocio: nombreNegocio() }));
app.put('/api/config/negocio', requireAuth, requireAdmin, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return res.status(400).json({ error: 'El nombre del negocio no puede ir vacío' });
  setSetting('nombre_negocio', nombre);
  res.json({ negocio: nombreNegocio() });
});
// Acceso abierto (sin login): interruptor en Configuración. Lo lee
// cualquiera con acceso; solo el admin lo cambia (en acceso libre el
// usuario virtual es admin, así que Jan puede apagarlo desde la tablet).
app.get('/api/config/acceso', requireAuth, (req, res) => res.json({ acceso_abierto: accesoAbierto() }));
app.put('/api/config/acceso', requireAuth, requireAdmin, (req, res) => {
  setSetting('acceso_abierto', req.body.acceso_abierto ? '1' : '0');
  res.json({ acceso_abierto: accesoAbierto() });
});
app.put('/api/config/horario-acceso', requireAuth, requireAdmin, (req, res) => {
  const { inicio, fin, zona_horaria } = req.body;
  const hhmm = /^\d{2}:\d{2}$/;
  if (!hhmm.test(String(inicio || '')) || !hhmm.test(String(fin || ''))) return res.status(400).json({ error: 'Las horas van en formato HH:MM' });
  setSetting('horario_inicio', inicio); setSetting('horario_fin', fin);
  if (zona_horaria) setSetting('zona_horaria', String(zona_horaria));
  res.json(configHorario());
});

// ---- cierre del día (reporte diario del taller, guardado por fecha) ----
db.run(`CREATE TABLE IF NOT EXISTS cierres (
  id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT UNIQUE NOT NULL,
  datos TEXT NOT NULL, generado_por TEXT, created_at TEXT)`);
function construirCierre(fecha) {
  const entraron = db.all('SELECT * FROM bitacora_vehiculos WHERE substr(entrada_at, 1, 10) = ? ORDER BY entrada_at', [fecha])
    .map((b) => ({ ...decorarBitacora(b), fotos: db.all('SELECT id, foto_path FROM fotos WHERE entidad = ? AND entidad_id = ? ORDER BY id', ['bitacora', b.id]) }));
  const salieron = db.all('SELECT * FROM bitacora_vehiculos WHERE substr(salida_at, 1, 10) = ? ORDER BY salida_at', [fecha])
    .map((b) => ({ ...decorarBitacora(b), fotos: db.all('SELECT id, foto_path FROM fotos WHERE entidad = ? AND entidad_id = ? ORDER BY id', ['bitacora', b.id]) }));
  const pernoctan = db.all(`SELECT * FROM bitacora_vehiculos
    WHERE substr(entrada_at, 1, 10) <= ? AND (salida_at IS NULL OR substr(salida_at, 1, 10) > ?) ORDER BY entrada_at`, [fecha, fecha])
    .map((b) => {
      const d = decorarBitacora(b);
      const dias = Math.floor((new Date(fecha + 'T00:00:00Z') - new Date(String(b.entrada_at).slice(0, 10) + 'T00:00:00Z')) / 86400000);
      const orden = b.orden_id ? db.get('SELECT folio, estado, estacion_id FROM ordenes WHERE id = ?', [b.orden_id]) : null;
      const est = orden && orden.estacion_id ? db.get('SELECT nombre FROM estaciones WHERE id = ?', [orden.estacion_id]) : null;
      return { ...d, dias_estancia: dias, orden_estado: orden ? orden.estado : null, estacion_nombre: est ? est.nombre : null };
    });
  const personalDentro = db.all(`SELECT r.*, m.nombre AS mecanico_nombre FROM registro_personal r
    JOIN mecanicos m ON m.id = r.mecanico_id WHERE r.fecha = ? AND r.entrada_at IS NOT NULL AND r.salida_at IS NULL ORDER BY m.nombre`, [fecha]);
  const personal = db.all(`SELECT r.*, m.nombre AS mecanico_nombre FROM registro_personal r
    JOIN mecanicos m ON m.id = r.mecanico_id WHERE r.fecha = ? ORDER BY m.nombre`, [fecha]);
  const movs = db.all('SELECT * FROM movimientos WHERE fecha = ?', [fecha]);
  // Emergencias del día: movimientos fuera de horario, en su propia sección.
  const emergencias = [];
  for (const b of db.all('SELECT * FROM bitacora_vehiculos ORDER BY entrada_at')) {
    const d = decorarBitacora(b);
    if (b.entrada_emergencia && String(b.entrada_at).slice(0, 10) === fecha) {
      emergencias.push({ tipo: 'entrada', hora: b.entrada_at, motivo: b.entrada_motivo || '', autorizo: b.entrada_autorizo || '', ...d });
    }
    if (b.salida_emergencia && b.salida_at && String(b.salida_at).slice(0, 10) === fecha) {
      emergencias.push({ tipo: 'salida', hora: b.salida_at, motivo: b.salida_motivo || '', autorizo: b.salida_autorizo || '', ...d });
    }
  }
  emergencias.sort((a, b2) => String(a.hora).localeCompare(String(b2.hora)));
  // Retiros del día con su explicación obligatoria y quién autorizó.
  const retiros = salieron.map((b) => ({
    vehiculo_texto: b.vehiculo_texto, cliente_nombre: b.cliente_nombre, orden_folio: b.orden_folio,
    salida_at: b.salida_at, explicacion: b.salida_explicacion || '', autorizo: b.salida_autorizo || '',
    trabajo_inconcluso: b.orden_id ? (() => { const o = db.get('SELECT estado FROM ordenes WHERE id = ?', [b.orden_id]); return o ? o.estado !== 'entregado' : false; })() : false,
  }));
  return {
    fecha, negocio: nombreNegocio(), entraron, salieron, pernoctan, emergencias, retiros, personal_dentro: personalDentro, personal,
    resumen_dinero: {
      ingresos: round2(movs.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + Number(x.monto), 0)),
      egresos: round2(movs.filter((x) => x.tipo === 'egreso').reduce((a, x) => a + Number(x.monto), 0)),
    },
  };
}
app.get('/api/cierre', requireAuth, (req, res) => {
  const fecha = req.query.fecha && fechaValida(req.query.fecha) ? req.query.fecha : hoyISO();
  const guardado = db.get('SELECT * FROM cierres WHERE fecha = ?', [fecha]);
  if (guardado) return res.json({ fecha, guardado: true, generado_por: guardado.generado_por, created_at: guardado.created_at, reporte: JSON.parse(guardado.datos) });
  res.json({ fecha, guardado: false, reporte: construirCierre(fecha) });
});
app.post('/api/cierre/generar', requireAuth, (req, res) => {
  const fecha = req.body.fecha && fechaValida(req.body.fecha) ? req.body.fecha : hoyISO();
  const reporte = construirCierre(fecha);
  db.run('INSERT INTO cierres (fecha, datos, generado_por, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(fecha) DO UPDATE SET datos = excluded.datos, generado_por = excluded.generado_por, created_at = excluded.created_at',
    [fecha, JSON.stringify(reporte), req.user.username, now()]);
  res.json({ fecha, guardado: true, generado_por: req.user.username, reporte });
});
app.get('/api/cierre/historial', requireAuth, (req, res) => {
  res.json(db.all('SELECT fecha, generado_por, created_at FROM cierres ORDER BY fecha DESC'));
});

// ---- tablero ----
app.get('/api/tablero', requireAuth, (req, res) => {
  const hoy = hoyISO();
  const mes = hoy.slice(0, 7);
  const porEstado = {};
  for (const e of ESTADOS_ORDEN) {
    const r = db.get('SELECT COUNT(*) AS n FROM ordenes WHERE estado = ?', [e]);
    porEstado[e] = r ? r.n : 0;
  }
  const enTaller = db.all('SELECT * FROM bitacora_vehiculos WHERE salida_at IS NULL ORDER BY entrada_at').map(decorarBitacora);
  const entraronHoy = db.get('SELECT COUNT(*) AS n FROM bitacora_vehiculos WHERE substr(entrada_at, 1, 10) = ?', [hoy]).n;
  const salieronHoy = db.get('SELECT COUNT(*) AS n FROM bitacora_vehiculos WHERE substr(salida_at, 1, 10) = ?', [hoy]).n;
  const cerradas = db.all("SELECT entrada_at, salida_at FROM bitacora_vehiculos WHERE salida_at IS NOT NULL");
  const estanciaProm = cerradas.length
    ? round2(cerradas.reduce((a, b) => a + (new Date(b.salida_at) - new Date(b.entrada_at)) / 3600000, 0) / cerradas.length) : 0;
  const movs = db.all("SELECT * FROM movimientos WHERE substr(fecha, 1, 7) = ?", [mes]);
  const pendientes = db.all('SELECT * FROM cuentas').map(decorarCuenta).filter((c) => c.saldo > 0.005);
  res.json({
    fecha: hoy,
    ordenes_por_estado: porEstado,
    en_taller: enTaller, en_taller_total: enTaller.length,
    entraron_hoy: entraronHoy, salieron_hoy: salieronHoy,
    estancia_promedio_horas: estanciaProm,
    ingresos_mes: round2(movs.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + Number(x.monto), 0)),
    egresos_mes: round2(movs.filter((x) => x.tipo === 'egreso').reduce((a, x) => a + Number(x.monto), 0)),
    total_por_cobrar: round2(pendientes.reduce((a, c) => a + c.saldo, 0)),
    pagos_vencidos: pendientes.filter((c) => c.semaforo === 'vencido').length,
    pagos_por_vencer: pendientes.filter((c) => c.semaforo === 'por_vencer').length,
    inventario_bajo_minimo: db.get('SELECT COUNT(*) AS n FROM inventario WHERE existencia <= minimo').n,
    estaciones: db.all('SELECT * FROM estaciones WHERE activa = 1 ORDER BY nombre').map(decorarEstacion),
  });
});

// ---- reportes ----
app.get('/api/reportes/mes', requireAuth, (req, res) => {
  const mes = req.query.mes || hoyISO().slice(0, 7);
  const movs = db.all("SELECT * FROM movimientos WHERE substr(fecha, 1, 7) = ?", [mes]);
  const ingresos = round2(movs.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + Number(x.monto), 0));
  const egresos = round2(movs.filter((x) => x.tipo === 'egreso').reduce((a, x) => a + Number(x.monto), 0));
  const ordenesMes = db.all("SELECT * FROM ordenes WHERE substr(created_at, 1, 7) = ?", [mes]);
  const entregadas = db.all("SELECT * FROM ordenes WHERE estado = 'entregado' AND substr(entregada_at, 1, 7) = ?", [mes]);
  res.json({
    mes, ingresos, egresos, diferencia: round2(ingresos - egresos),
    ordenes_creadas: ordenesMes.length, ordenes_entregadas: entregadas.length,
    facturado_entregado: round2(entregadas.reduce((a, o) => a + totalOrden(o.id), 0)),
  });
});
app.get('/api/reportes/mecanicos', requireAuth, (req, res) => {
  const mes = req.query.mes || hoyISO().slice(0, 7);
  let mecs = db.all('SELECT * FROM mecanicos ORDER BY nombre');
  if (req.query.especialidad) mecs = mecs.filter((m) => String(m.especialidad || '').trim().toLowerCase() === String(req.query.especialidad).trim().toLowerCase());
  const rows = mecs.map((m) => {
    const entregadas = db.all("SELECT id FROM ordenes WHERE mecanico_id = ? AND estado = 'entregado' AND substr(entregada_at, 1, 7) = ?", [m.id, mes]);
    let manoObra = 0;
    for (const o of entregadas) {
      const r = db.get("SELECT COALESCE(SUM(cantidad * precio_unitario),0) AS t FROM orden_renglones WHERE orden_id = ? AND tipo = 'mano_obra' AND hecho = 1", [o.id]);
      manoObra += r ? r.t : 0;
    }
    const activas = db.get("SELECT COUNT(*) AS n FROM ordenes WHERE mecanico_id = ? AND estado NOT IN ('entregado', 'cancelada')", [m.id]).n;
    return { mecanico: m, ordenes_entregadas: entregadas.length, mano_obra_generada: round2(manoObra), ordenes_activas: activas };
  });
  res.json({ mes, mecanicos: rows });
});
app.get('/api/reportes/clientes', requireAuth, (req, res) => {
  const rows = db.all('SELECT * FROM clientes ORDER BY nombre').map((c) => {
    const ordenes = db.all('SELECT id FROM ordenes WHERE cliente_id = ?', [c.id]);
    const totalOrdenes = round2(ordenes.reduce((a, o) => a + totalOrden(o.id), 0));
    const cuentas = db.all('SELECT * FROM cuentas WHERE cliente_id = ?', [c.id]).map(decorarCuenta);
    return {
      cliente: c, num_ordenes: ordenes.length, total_ordenes: totalOrdenes,
      saldo_pendiente: round2(cuentas.reduce((a, x) => a + x.saldo, 0)),
    };
  });
  res.json(rows);
});
app.get('/api/export/dinero', requireAuth, (req, res) => {
  const mes = req.query.mes || hoyISO().slice(0, 7);
  const rows = db.all("SELECT * FROM movimientos WHERE substr(fecha, 1, 7) = ? ORDER BY fecha, id", [mes]);
  const esc = (v) => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
  const lineas = [['ID', 'Fecha', 'Tipo', 'Concepto', 'Categoría', 'Método', 'Monto'].join(',')];
  for (const m of rows) lineas.push([m.id, m.fecha, m.tipo, m.concepto, m.categoria || '', m.metodo, Number(m.monto).toFixed(2)].map(esc).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="dinero-${mes}.csv"`);
  res.send('﻿' + lineas.join('\r\n'));
});

// ---- lectura de PLACA desde la cámara de acceso (asistida) ----
// Flujo: la app toma la foto actual de la cámara de acceso, el servidor
// intenta leer la placa con Tesseract y PROPONE un texto; la persona en la
// tablet lo CONFIRMA o lo CORRIGE. Nunca se guarda una placa sin
// confirmación humana: la precisión depende de la cámara y la luz. Un LPR
// 100% automático desatendido requeriría una cámara LPR dedicada (fase 2).
const { execFile } = require('child_process');
let tesseractOk = null;
function revisarTesseract(cb) {
  if (tesseractOk !== null) return cb(tesseractOk);
  execFile('which', ['tesseract'], (err) => { tesseractOk = !err; cb(tesseractOk); });
}
const normalizarPlaca = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function proponerPlaca(textoOCR) {
  const limpio = normalizarPlaca(textoOCR);
  if (!limpio) return '';
  const patrones = [/[A-Z]{3}\d{4}/, /[A-Z]{3}\d{3}[A-Z]/, /\d{3}[A-Z]{3}/, /[A-Z]{3}\d{3}/, /[A-Z]{2}\d{4}[A-Z]?/, /[A-Z0-9]{6,8}/];
  for (const p of patrones) { const m = limpio.match(p); if (m) return m[0]; }
  return '';
}
function leerPlacaConOCR(rutaFoto, cb) {
  revisarTesseract((ok) => {
    if (!ok) return cb({ disponible: false, placa: '', texto: '' });
    execFile('tesseract', [rutaFoto, 'stdout', '-l', 'eng', '--psm', '6', '-c', 'tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'],
      { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        if (err) return cb({ disponible: true, placa: '', texto: '' });
        const texto = stdout || '';
        const placa = proponerPlaca(texto);
        if (placa) return cb({ disponible: true, placa, texto });
        execFile('tesseract', [rutaFoto, 'stdout', '-l', 'eng', '--psm', '11', '-c', 'tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'],
          { maxBuffer: 4 * 1024 * 1024 }, (err2, stdout2) => {
            const texto2 = stdout2 || '';
            cb({ disponible: true, placa: proponerPlaca(texto2), texto: texto + '\n' + texto2 });
          });
      });
  });
}
async function fotoCamaraAcceso(camaraId) {
  let cam = null;
  if (camaraId) cam = db.get('SELECT * FROM camaras WHERE id = ?', [Number(camaraId)]);
  if (!cam) cam = db.get('SELECT * FROM camaras WHERE es_acceso = 1 AND activa = 1 ORDER BY id LIMIT 1');
  if (!cam) throw new Error('No hay cámara de acceso registrada (márcala en Cámaras)');
  if (!cam.url_snapshot) throw new Error('La cámara de acceso no tiene URL de foto instantánea');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  const r = await fetch(cam.url_snapshot, { signal: ctrl.signal });
  clearTimeout(t);
  if (!r.ok) throw new Error('La cámara respondió ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  const nombre = crypto.randomBytes(12).toString('hex') + '.jpg';
  fs.writeFileSync(path.join(UPLOAD_DIR, nombre), buf);
  return { nombre, camara: cam };
}
// Toma la foto de la cámara de acceso y propone la placa leída (sin guardar
// el registro aún). ARQUITECTURA: la app corre en la NUBE y el DVR está en
// la red LOCAL del taller, así que el servidor NO puede alcanzar la cámara.
// La foto la obtiene la TABLET (mismo WiFi que el DVR, o con su propia
// cámara como respaldo) y la SUBE aquí en foto_base64; el OCR y la evidencia
// viven en el servidor. Solo si no se manda foto se intenta el fetch desde
// el servidor (útil únicamente si la app corriera en la misma red local).
app.post('/api/bitacora/leer-placa', requireAuth, async (req, res) => {
  try {
    let nombre, camaraNombre = 'Cámara de la tablet';
    if (req.body.foto_base64) {
      nombre = guardarBase64(req.body.foto_base64, '.jpg');
      if (!nombre) return res.status(400).json({ error: 'No se pudo guardar la foto' });
      if (req.body.camara_id) { const c = db.get('SELECT nombre FROM camaras WHERE id = ?', [Number(req.body.camara_id)]); if (c) camaraNombre = c.nombre; }
    } else {
      const r = await fotoCamaraAcceso(req.body.camara_id);
      nombre = r.nombre; camaraNombre = r.camara.nombre;
    }
    leerPlacaConOCR(path.join(UPLOAD_DIR, nombre), (ocr) => {
      res.json({ foto_path: nombre, camara: camaraNombre, placa_propuesta: ocr.placa || '', ocr_disponible: ocr.disponible });
    });
  } catch (e) {
    res.status(502).json({ error: e.message || 'Sin señal de la cámara de acceso' });
  }
});
function buscarVehiculoPorPlaca(placa) {
  const buscada = normalizarPlaca(placa);
  if (!buscada) return null;
  const todos = db.all("SELECT * FROM vehiculos WHERE placas IS NOT NULL AND placas <> ''");
  return todos.find((v) => normalizarPlaca(v.placas) === buscada) || null;
}
function clientePorAsignar() {
  let c = db.get("SELECT * FROM clientes WHERE nombre = 'Por asignar (registro rápido)'");
  if (!c) {
    const r = db.run('INSERT INTO clientes (nombre, telefono, correo, notas, created_at) VALUES (?, ?, ?, ?, ?)',
      ['Por asignar (registro rápido)', '', '', 'Creado automáticamente por registros rápidos de placa; completar los datos del cliente.', now()]);
    c = db.get('SELECT * FROM clientes WHERE id = ?', [r.lastInsertRowid]);
  }
  return c;
}
// Entrada con placa CONFIRMADA por la persona: si el vehículo existe, la
// entrada se liga a su ficha; si no, se crea el vehículo rápido (placa+foto)
// pendiente de completar cliente/datos. La foto queda como evidencia.
app.post('/api/bitacora/entrada-placa', requireAuth, (req, res) => {
  const placa = normalizarPlaca(req.body.placa);
  if (!placa) return res.status(400).json({ error: 'Confirma la placa antes de registrar' });
  let vehiculo = buscarVehiculoPorPlaca(placa);
  let creadoRapido = false;
  if (!vehiculo) {
    const c = clientePorAsignar();
    const r = db.run('INSERT INTO vehiculos (cliente_id, marca, modelo, placas, created_at) VALUES (?, ?, ?, ?, ?)', [c.id, '', '', placa, now()]);
    vehiculo = db.get('SELECT * FROM vehiculos WHERE id = ?', [r.lastInsertRowid]);
    creadoRapido = true;
  }
  if (entradaAbierta(vehiculo.id)) return res.status(400).json({ error: 'Ese vehículo ya está dentro del taller' });
  const errEm = checarEmergencia(req, req.body);
  if (errEm) return res.status(400).json({ error: errEm });
  const id = abrirEntrada({ vehiculo_id: vehiculo.id, orden_id: req.body.orden_id ? Number(req.body.orden_id) : null, km_entrada: req.body.km_entrada, nivel_gasolina: req.body.nivel_gasolina || '', recibe: req.body.recibe || req.user.username, emergencia: datosEmergencia(req, req.body) });
  if (req.body.foto_path) {
    db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', id, String(req.body.foto_path), now()]);
  }
  res.json({ bitacora: decorarBitacora(db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [id])), vehiculo: decorarVehiculo(vehiculo), creado_rapido: creadoRapido });
});
// Salida con placa: busca el vehículo por placa y cierra su registro abierto.
app.post('/api/bitacora/salida-placa', requireAuth, (req, res) => {
  const placa = normalizarPlaca(req.body.placa);
  if (!placa) return res.status(400).json({ error: 'Confirma la placa antes de registrar' });
  const vehiculo = buscarVehiculoPorPlaca(placa);
  if (!vehiculo) return res.status(404).json({ error: 'No hay ningún vehículo con esa placa' });
  const abierta = entradaAbierta(vehiculo.id);
  if (!abierta) return res.status(400).json({ error: 'Ese vehículo no tiene una entrada abierta' });
  const errSat = validarSatisfaccion(req, req.body);
  if (errSat) return res.status(400).json({ error: errSat });
  const errEm = checarEmergencia(req, req.body);
  if (errEm) return res.status(400).json({ error: errEm });
  const errRet = validarRetiro(req.body);
  if (errRet) return res.status(400).json({ error: errRet });
  cerrarEntrada(vehiculo.id, { km_salida: req.body.km_salida, entrega: req.body.entrega || req.user.username, conformidad: req.body.conformidad || '', emergencia: datosEmergencia(req, req.body), retiro: datosRetiro(req, req.body) });
  const errAp = aplicarSatisfaccion(abierta.id, req, req.body);
  if (errAp) return res.status(400).json({ error: errAp });
  if (req.body.foto_path) {
    db.run('INSERT INTO fotos (entidad, entidad_id, foto_path, created_at) VALUES (?, ?, ?, ?)', ['bitacora', abierta.id, String(req.body.foto_path), now()]);
  }
  res.json({ bitacora: decorarBitacora(db.get('SELECT * FROM bitacora_vehiculos WHERE id = ?', [abierta.id])), vehiculo: decorarVehiculo(vehiculo) });
});

app.listen(PORT, () => console.log(`Control Total — Taller Mecánico en puerto ${PORT} (db: ${path.join(DATA_DIR, 'taller.db')})`));

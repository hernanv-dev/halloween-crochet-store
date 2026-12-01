/* ================================================
   DÍAS HÁBILES Y FESTIVOS DE COLOMBIA
   Un día hábil es de lunes a viernes y no festivo (los días hábiles de
   la ley): así se cuentan los plazos de elaboración y entrega.
   Excepción: lo que se cuenta desde un día entre el 11 y el 16 de
   noviembre de 2026 (SABADOS_HABILES_DESDE / _HASTA) incluye los
   sábados, porque así se les prometió a esas clientas.
   La Entrega Inmediata sí se despacha los sábados (hasta las 12:00 m.):
   eso es un «día de despacho» (esDiaDeDespacho), no un día hábil.
   La tienda cuenta igual en el navegador (js/public/utils.js,
   CALENDARIO DE LA TIENDA).
   Los festivos se calculan solos para cualquier año:

     - fijos: 1 de enero, 1 de mayo, 20 de julio, 7 de agosto,
       8 de diciembre y 25 de diciembre;
     - los que se pasan al lunes siguiente (Ley Emiliani): Reyes, San
       José, San Pedro y San Pablo, la Asunción, el Día de la Raza,
       Todos los Santos y la Independencia de Cartagena;
     - los que dependen de la Pascua: Jueves y Viernes Santo, la
       Ascensión, el Corpus Christi y el Sagrado Corazón.

   Todas las fechas se manejan a mediodía, para que nunca se corran de
   día por la hora.
================================================ */
function dia(anio, mes, numero) {
    return new Date(anio, mes - 1, numero, 12, 0, 0, 0);
}

/* La misma fecha, sin hora (a mediodía) */
function soloFecha(fecha) {
    const f = new Date(fecha);
    return dia(f.getFullYear(), f.getMonth() + 1, f.getDate());
}

/* El día del calendario en Colombia de un instante cualquiera (un
   pedido, "ahora"). Así el resultado es el mismo sin importar la zona
   horaria del computador o del servidor donde corra la tienda. */
const calendarioColombia = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit"
});

function diaEnColombia(instante) {
    const [anio, mes, numero] = calendarioColombia.format(new Date(instante)).split("-").map(Number);
    return dia(anio, mes, numero);
}

function sumarDias(fecha, dias) {
    const f = soloFecha(fecha);
    f.setDate(f.getDate() + dias);
    return f;
}

/* "2026-10-12" */
function clave(fecha) {
    const f = new Date(fecha);
    const mes = String(f.getMonth() + 1).padStart(2, "0");
    const d   = String(f.getDate()).padStart(2, "0");
    return `${f.getFullYear()}-${mes}-${d}`;
}

/* Domingo de Pascua (cálculo de Meeus, Jones y Butcher) */
function pascua(anio) {
    const a = anio % 19;
    const b = Math.floor(anio / 100);
    const c = anio % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes    = Math.floor((h + l - 7 * m + 114) / 31);
    const numero = ((h + l - 7 * m + 114) % 31) + 1;
    return dia(anio, mes, numero);
}

/* Si no cae lunes, se pasa al lunes siguiente */
function alLunes(fecha) {
    const diaSemana = fecha.getDay();            // 0 = domingo, 1 = lunes
    if (diaSemana === 1) return fecha;
    return sumarDias(fecha, diaSemana === 0 ? 1 : 8 - diaSemana);
}

const festivosPorAnio = new Map();

function festivosDe(anio) {
    if (festivosPorAnio.has(anio)) return festivosPorAnio.get(anio);

    const domingoDePascua = pascua(anio);
    const fechas = [
        dia(anio, 1, 1), dia(anio, 5, 1), dia(anio, 7, 20),
        dia(anio, 8, 7), dia(anio, 12, 8), dia(anio, 12, 25),

        alLunes(dia(anio, 1, 6)),  alLunes(dia(anio, 3, 19)), alLunes(dia(anio, 6, 29)),
        alLunes(dia(anio, 8, 15)), alLunes(dia(anio, 10, 12)), alLunes(dia(anio, 11, 1)),
        alLunes(dia(anio, 11, 11)),

        sumarDias(domingoDePascua, -3), sumarDias(domingoDePascua, -2),
        sumarDias(domingoDePascua, 43), sumarDias(domingoDePascua, 64), sumarDias(domingoDePascua, 71)
    ];

    const festivos = new Set(fechas.map(clave));
    festivosPorAnio.set(anio, festivos);
    return festivos;
}

function esFestivo(fecha) {
    const f = new Date(fecha);
    return festivosDe(f.getFullYear()).has(clave(f));
}

/* Del 11 al 16 de noviembre de 2026 los plazos se contaron con los
   sábados (lo que se les prometió a esas clientas); antes y después,
   de lunes a viernes */
const SABADOS_HABILES_DESDE = dia(2026, 11, 11);
const SABADOS_HABILES_HASTA = dia(2026, 11, 16);

/* ¿Lo que se cuenta a partir de esta fecha incluye los sábados? */
function cuentaSabados(inicio) {
    const f = soloFecha(inicio);
    return f >= SABADOS_HABILES_DESDE && f <= SABADOS_HABILES_HASTA;
}

function esDiaHabil(fecha, conSabados = cuentaSabados(fecha)) {
    const diaSemana = new Date(fecha).getDay();
    if (diaSemana === 0 || esFestivo(fecha)) return false;
    return diaSemana !== 6 || conSabados;
}

/* La fecha misma si es hábil; si no, el siguiente día hábil */
function proximoDiaHabil(fecha, conSabados = cuentaSabados(fecha)) {
    let f = soloFecha(fecha);
    while (!esDiaHabil(f, conSabados)) f = sumarDias(f, 1);
    return f;
}

/* La fecha que queda "n" días hábiles después (el día de partida no cuenta).
   Con o sin sábados según el día de partida (ver SABADOS_HABILES_DESDE / _HASTA) */
function sumarDiasHabiles(fecha, n, conSabados = cuentaSabados(fecha)) {
    let f = soloFecha(fecha);
    let faltan = Math.max(0, Math.floor(n));
    while (faltan > 0) {
        f = sumarDias(f, 1);
        if (esDiaHabil(f, conSabados)) faltan--;
    }
    return f;
}

/* Cuántos días hábiles hay después de "desde" y hasta "hasta" (incluido).
   Si "hasta" no es posterior, devuelve 0. */
function diasHabilesEntre(desde, hasta, conSabados = cuentaSabados(desde)) {
    const fin = soloFecha(hasta);
    let f = soloFecha(desde);
    let total = 0;
    while (f < fin) {
        f = sumarDias(f, 1);
        if (esDiaHabil(f, conSabados)) total++;
    }
    return total;
}

/* ---------- Días de despacho (Entrega Inmediata) ----------
   La tienda le entrega a la transportadora de lunes a sábado, sin
   domingos ni festivos (corte: de lunes a viernes 4:00 p. m., los
   sábados 12:00 m.), aunque el sábado no sea día hábil. Los sábados se
   despacha desde el 11 de noviembre de 2026 (antes, de lunes a viernes) */
function esDiaDeDespacho(fecha) {
    const diaSemana = new Date(fecha).getDay();
    if (diaSemana === 0 || esFestivo(fecha)) return false;
    return diaSemana !== 6 || soloFecha(fecha) >= SABADOS_HABILES_DESDE;
}

/* El primer día de despacho DESPUÉS de esta fecha */
function siguienteDiaDeDespacho(fecha) {
    let f = sumarDias(fecha, 1);
    while (!esDiaDeDespacho(f)) f = sumarDias(f, 1);
    return f;
}

module.exports = {
    soloFecha,
    diaEnColombia,
    sumarDias,
    clave,
    pascua,
    festivosDe,
    esFestivo,
    SABADOS_HABILES_DESDE,
    SABADOS_HABILES_HASTA,
    cuentaSabados,
    esDiaHabil,
    proximoDiaHabil,
    sumarDiasHabiles,
    diasHabilesEntre,
    esDiaDeDespacho,
    siguienteDiaDeDespacho
};
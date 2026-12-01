/* ================================================
   CAPACIDAD DE TEJIDO — los cálculos
   Compara las horas de tejido que hay en cola con las horas que el
   equipo puede tejer, y responde:

     - cuántas horas hay por tejer, y en cuánto tiempo se vacía la cola;
     - si un pedido que entre hoy alcanza a salir dentro del plazo que
       promete la tienda (semáforo verde, amarillo o rojo);
     - si no alcanza: cuántas horas faltan, cuántas horas de más por día
       de tejido harían falta y a cuántas personas equivalen;
     - qué pedidos, al ritmo actual, no saldrían a tiempo;
     - cuántas horas de tejido han entrado por semana en el último mes.

   Supuestos (son estimaciones, no promesas):
     · los pedidos se tejen en el orden en que se pagaron;
     · todas las personas tejen de todo;
     · se teje los días de la semana marcados en los ajustes;
     · se empieza a contar desde mañana (lo que falte de hoy no suma);
     · un pedido cuenta completo hasta que pasa a "Terminado";
     · las prendas de Entrega Inmediata no suman: ya están hechas.

   Este archivo no toca la base de datos: recibe los datos ya leídos.
================================================ */
const {
    soloFecha,
    diaEnColombia,
    sumarDias,
    clave,
    proximoDiaHabil,
    sumarDiasHabiles,
    diasHabilesEntre
} = require("./diasHabiles");

/* Estados en los que un pedido todavía tiene trabajo de tejido por hacer */
const ESTADOS_POR_TEJER = ["pedido_recibido", "pago_confirmado", "materiales_recolectados", "en_tejido"];

/* El semáforo pasa a amarillo cuando un pedido nuevo usaría más de esta
   parte del plazo: nadie teje el 100 % de las horas que planea */
const PARTE_DEL_PLAZO_PARA_AMARILLO = 0.7;

const DIAS_DE_TENDENCIA = 28;
const TOPE_DE_DIAS      = 3650;     // para que ningún cálculo se quede dando vueltas

function redondear(numero, decimales = 1) {
    const factor = Math.pow(10, decimales);
    return Math.round((Number(numero) || 0) * factor) / factor;
}

/* Día de la semana como en los ajustes: 1 = lunes ... 7 = domingo */
function diaDeLaSemana(fecha) {
    const d = new Date(fecha).getDay();
    return d === 0 ? 7 : d;
}

/* "1,2,3,4,5" → [1, 2, 3, 4, 5] */
function leerDiasDeTejido(texto) {
    const dias = String(texto || "")
        .split(",")
        .map(d => parseInt(d, 10))
        .filter(d => Number.isInteger(d) && d >= 1 && d <= 7);
    return [...new Set(dias)].sort((a, b) => a - b);
}

/* ================================================
   HORAS DE CADA PRENDA
   Si un producto todavía no tiene horas, se estima con el promedio de
   su categoría (o el de toda la tienda) y se avisa: es mejor una cola
   estimada que una cola que parezca más corta de lo que es.
================================================ */
function prepararHoras(productos) {
    const conHoras = productos.filter(p => p.horas_tejido > 0 && !p.entrega_inmediata);

    const promedio = (lista) => lista.length
        ? lista.reduce((suma, p) => suma + p.horas_tejido, 0) / lista.length
        : null;

    const promedioGeneral   = promedio(conHoras);
    const promedioCategoria = new Map();
    for (const p of conHoras) {
        if (!promedioCategoria.has(p.id_categoria)) {
            promedioCategoria.set(p.id_categoria, promedio(conHoras.filter(o => o.id_categoria === p.id_categoria)));
        }
    }

    const porId = new Map(productos.map(p => [p.id_producto, p]));

    /* Devuelve { horas, estimada } para una unidad de ese producto */
    function horasDe(idProducto) {
        const producto = porId.get(idProducto);
        if (!producto) return { horas: promedioGeneral || 0, estimada: true };
        if (producto.entrega_inmediata) return { horas: 0, estimada: false };
        if (producto.horas_tejido > 0)  return { horas: producto.horas_tejido, estimada: false };
        const estimado = promedioCategoria.get(producto.id_categoria) ?? promedioGeneral ?? 0;
        return { horas: estimado, estimada: true };
    }

    /* La "prenda promedio": con ella se estima un pedido que entre hoy.
       Solo cuentan las prendas que están a la venta. */
    const enTienda = conHoras.filter(p => p.en_tienda);
    const prendaPromedio = promedio(enTienda.length ? enTienda : conHoras);

    return { horasDe, prendaPromedio, hayHoras: conHoras.length > 0 };
}

/* ================================================
   EL CALENDARIO DE TEJIDO
================================================ */
/* La fecha del "n"-ésimo día de tejido contando desde mañana */
function fechaDelDiaDeTejido(hoy, n, diasTejido) {
    let fecha = soloFecha(hoy);
    if (n <= 0) return fecha;
    let faltan = n;
    for (let i = 0; i < TOPE_DE_DIAS && faltan > 0; i++) {
        fecha = sumarDias(fecha, 1);
        if (diasTejido.includes(diaDeLaSemana(fecha))) faltan--;
    }
    return fecha;
}

/* Cuántos días de tejido hay desde mañana hasta "hasta" (incluido) */
function diasDeTejidoHasta(hoy, hasta, diasTejido) {
    const fin = soloFecha(hasta);
    let fecha = soloFecha(hoy);
    let total = 0;
    for (let i = 0; i < TOPE_DE_DIAS && fecha < fin; i++) {
        fecha = sumarDias(fecha, 1);
        if (diasTejido.includes(diaDeLaSemana(fecha))) total++;
    }
    return total;
}

/* ================================================
   LO QUE HACE FALTA PARA CUMPLIR
   Cada pedido (y el pedido nuevo que podría entrar hoy) es un compromiso:
   "de aquí a tal fecha tienen que estar tejidas tantas horas".
   Si al ritmo actual no alcanza, se calcula:

     horas           — las horas de tejido que faltan en total
     horas_extra_dia — cuántas horas de más por día de tejido, entre
                       todas, cubren el compromiso más apretado
     hasta           — hasta qué fecha habría que sostener ese ritmo

   Los pedidos que ya pasaron su fecha no entran: no hay horas extra
   que los devuelvan a tiempo. Esos se avisan aparte.
================================================ */
function calcularFaltante(compromisos, horasPorDia, diasPorSemana, activas, horasSemana) {
    let horas = 0, ritmo = 0, hasta = null, dias = 0;

    for (const c of compromisos) {
        if (c.dias <= 0) continue;
        const deficit = c.horas - horasPorDia * c.dias;
        if (deficit > horas) horas = deficit;

        const extraPorDia = c.horas / c.dias - horasPorDia;
        if (extraPorDia > ritmo) {
            ritmo = extraPorDia;
            hasta = c.limite;
            dias  = c.dias;
        }
    }

    if (horas < 0.05) return null;

    const extraSemana     = ritmo * diasPorSemana;
    const promedioPersona = activas > 0 ? horasSemana / activas : 0;

    return {
        horas:                          redondear(horas),
        horas_extra_dia:                redondear(ritmo),
        horas_extra_dia_por_persona:    activas > 0 ? redondear(ritmo / activas) : null,
        horas_extra_semana:             redondear(extraSemana),
        personas_equivalentes:          promedioPersona > 0 ? redondear(extraSemana / promedioPersona) : null,
        horas_semana_persona_promedio:  redondear(promedioPersona),
        hasta:                          clave(hasta),
        dias_de_tejido:                 dias
    };
}

/* ================================================
   EL TABLERO
   hoy       — el momento actual
   ajustes   — { dias_promesa, dias_envio, dias_tejido: "1,2,3,4,5",
                 dias_promesa_hoy (opcional: la promesa de hoy, si está extendida) }
   personas  — [{ nombre, horas_semana, activa }]
   productos — [{ id_producto, id_categoria, horas_tejido, entrega_inmediata, en_tienda }]
   pedidos   — pedidos por tejer: [{ id_pedido, codigo, cliente, estado, creado, lineas: [{ id_producto, cantidad }] }]
   recientes — líneas de los pedidos de los últimos 28 días: [{ id_producto, cantidad }]

   Las fechas del resultado van como texto "AAAA-MM-DD".
================================================ */
function calcularTablero({ hoy, ajustes, personas, productos, pedidos, recientes }) {
    hoy = diaEnColombia(hoy);

    const diasTejido   = leerDiasDeTejido(ajustes.dias_tejido);
    const plazoTejido  = Math.max(1, ajustes.dias_promesa - ajustes.dias_envio);   // días hábiles para tejer y despachar
    /* Un pedido que entre hoy se mide con la promesa de hoy (puede estar
       extendida); si no se sabe, con la normal */
    const promesaHoy   = Number(ajustes.dias_promesa_hoy) > 0 ? Number(ajustes.dias_promesa_hoy) : ajustes.dias_promesa;
    const plazoNuevo   = Math.max(1, promesaHoy - ajustes.dias_envio);
    const activas      = personas.filter(p => p.activa && p.horas_semana > 0);
    const horasSemana  = activas.reduce((suma, p) => suma + p.horas_semana, 0);
    const horasPorDia  = diasTejido.length > 0 ? horasSemana / diasTejido.length : 0;
    const hayCapacidad = horasPorDia > 0;

    const { horasDe, prendaPromedio, hayHoras } = prepararHoras(productos);

    /* ---------- La cola, en el orden en que se pagaron ---------- */
    let horasAcumuladas  = 0;
    let prendasEnCola    = 0;
    let prendasEstimadas = 0;
    const compromisos    = [];

    const cola = [...pedidos]
        .sort((a, b) => (new Date(a.creado) - new Date(b.creado)) || (a.id_pedido - b.id_pedido))
        .map(pedido => {
            let horas = 0, prendas = 0, estimadas = 0;
            for (const linea of pedido.lineas) {
                const cantidad = Math.max(0, parseInt(linea.cantidad) || 0);
                const dato     = horasDe(linea.id_producto);
                if (dato.horas <= 0 && !dato.estimada) continue;        // Entrega Inmediata: ya está hecha
                horas   += dato.horas * cantidad;
                prendas += cantidad;
                if (dato.estimada) estimadas += cantidad;
            }
            return { ...pedido, horas, prendas, estimadas };
        })
        .filter(pedido => pedido.prendas > 0)
        .map(pedido => {
            horasAcumuladas  += pedido.horas;
            prendasEnCola    += pedido.prendas;
            prendasEstimadas += pedido.estimadas;

            /* Último día para despacharlo y cumplirle a la clienta: con el
               plazo con el que se vendió, si lo tiene guardado */
            const plazoDelPedido = pedido.promesa_max
                ? Math.max(1, pedido.promesa_max - ajustes.dias_envio)
                : plazoTejido;
            const limite  = sumarDiasHabiles(diaEnColombia(pedido.creado), plazoDelPedido);
            const vencido = limite < hoy;

            let despacho = null, diasTarde = 0;
            if (hayCapacidad) {
                const lista = fechaDelDiaDeTejido(hoy, Math.ceil(horasAcumuladas / horasPorDia - 1e-9), diasTejido);
                despacho    = proximoDiaHabil(lista);
                diasTarde   = diasHabilesEntre(limite, despacho);
                compromisos.push({ horas: horasAcumuladas, dias: diasDeTejidoHasta(hoy, limite, diasTejido), limite });
            }

            return {
                id_pedido:  pedido.id_pedido,
                codigo:     pedido.codigo,
                cliente:    pedido.cliente,
                estado:     pedido.estado,
                creado:     pedido.creado,
                horas:      redondear(pedido.horas),
                prendas:    pedido.prendas,
                estimadas:  pedido.estimadas,
                limite:     clave(limite),
                vencido,
                despacho:   despacho ? clave(despacho) : null,
                dias_tarde: diasTarde
            };
        });

    const horasEnCola = horasAcumuladas;
    const enRiesgo    = cola.filter(p => p.dias_tarde > 0 || p.vencido);

    /* ---------- Cuándo se vacía la cola ---------- */
    let colaLibre = null, diasParaVaciar = null;
    if (hayCapacidad) {
        colaLibre      = horasEnCola > 0
            ? proximoDiaHabil(fechaDelDiaDeTejido(hoy, Math.ceil(horasEnCola / horasPorDia - 1e-9), diasTejido))
            : hoy;
        diasParaVaciar = diasHabilesEntre(hoy, colaLibre);
    }

    /* ---------- Un pedido que entre hoy ----------
       Cuántos días hábiles habría que prometerle para cumplir. De aquí
       sale la promesa de entrega que ve la tienda (utils/promesaEntrega.js). */
    let pedidoNuevo = null;
    if (hayCapacidad && hayHoras) {
        const horasConNuevo = horasEnCola + prendaPromedio;
        const despacho      = proximoDiaHabil(fechaDelDiaDeTejido(hoy, Math.ceil(horasConNuevo / horasPorDia - 1e-9), diasTejido));
        const diasHabiles   = diasHabilesEntre(hoy, despacho);
        const limite        = sumarDiasHabiles(hoy, plazoNuevo);

        compromisos.push({ horas: horasConNuevo, dias: diasDeTejidoHasta(hoy, limite, diasTejido), limite });

        pedidoNuevo = {
            horas_prenda_promedio: redondear(prendaPromedio),
            despacho:              clave(despacho),
            dias_habiles:          diasHabiles,
            dentro_del_plazo:      diasHabiles <= plazoNuevo,
            /* Lo que habría que prometer hoy para cumplir: tejido + envío */
            dias_que_habria_que_prometer: diasHabiles + ajustes.dias_envio,
            uso_del_plazo:         redondear(diasHabiles / plazoNuevo, 2)
        };
    }

    const faltante = hayCapacidad
        ? calcularFaltante(compromisos, horasPorDia, diasTejido.length, activas.length, horasSemana)
        : null;

    /* ---------- Semáforo ---------- */
    let nivel;
    if (!hayHoras)                           nivel = "sin_horas";       // ningún producto tiene horas todavía
    else if (!hayCapacidad)                  nivel = "sin_capacidad";   // nadie teje, o ningún día marcado
    else if (enRiesgo.length > 0)            nivel = "rojo";
    else if (!pedidoNuevo.dentro_del_plazo)  nivel = "rojo";
    else if (pedidoNuevo.uso_del_plazo > PARTE_DEL_PLAZO_PARA_AMARILLO) nivel = "amarillo";
    else                                     nivel = "verde";

    /* ---------- Tendencia: lo que ha entrado en el último mes ---------- */
    let horasRecientes = 0, prendasRecientes = 0;
    for (const linea of recientes) {
        const cantidad = Math.max(0, parseInt(linea.cantidad) || 0);
        const dato     = horasDe(linea.id_producto);
        if (dato.horas <= 0) continue;
        horasRecientes   += dato.horas * cantidad;
        prendasRecientes += cantidad;
    }
    const semanas           = DIAS_DE_TENDENCIA / 7;
    const horasEntranSemana = horasRecientes / semanas;

    return {
        nivel,
        hoy: clave(hoy),
        plazo: {
            dias_promesa: ajustes.dias_promesa,
            dias_envio:   ajustes.dias_envio,
            dias_tejido:  plazoTejido,
            /* El de un pedido que entre hoy, con la promesa de hoy */
            dias_promesa_hoy: promesaHoy,
            dias_tejido_hoy:  plazoNuevo
        },
        capacidad: {
            personas_activas: activas.length,
            horas_semana:     redondear(horasSemana),
            horas_por_dia:    redondear(horasPorDia),
            dias_tejido:      diasTejido
        },
        cola: {
            horas:             redondear(horasEnCola),
            prendas:           prendasEnCola,
            pedidos:           cola.length,
            prendas_estimadas: prendasEstimadas,
            se_vacia_el:       colaLibre ? clave(colaLibre) : null,
            dias_habiles:      diasParaVaciar
        },
        pedido_nuevo: pedidoNuevo,
        faltante,
        en_riesgo:    enRiesgo,
        pedidos:      cola,
        tendencia: {
            dias:             DIAS_DE_TENDENCIA,
            prendas:          prendasRecientes,
            horas_por_semana: redondear(horasEntranSemana),
            uso:              horasSemana > 0 ? redondear(horasEntranSemana / horasSemana, 2) : null
        }
    };
}

module.exports = {
    ESTADOS_POR_TEJER,
    DIAS_DE_TENDENCIA,
    leerDiasDeTejido,
    calcularTablero
};

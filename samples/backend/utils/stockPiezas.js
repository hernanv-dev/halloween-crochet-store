/* ================================================
   STOCK DE LAS PIEZAS DE ENTREGA INMEDIATA — fase 5 del inventario
   Las unidades de una pieza (productos.stock) solo cambian aquí, y cada
   cambio queda en el historial (movimientos_inventario, tipo_item
   "pieza"), siempre dentro de la transacción de quien llama:

     moverPieza          — suma o resta unidades y lo anota
     anotarPiezaNueva    — la pieza se acaba de crear con unidades: su primer movimiento

   Lo usan la creación del pedido (venta), cancelar y reabrir un pedido,
   Gestión de productos (pieza nueva) e Inventario → Piezas (a mano).
================================================ */
const Productos = require("../models/productos");
const { MovimientoInventario } = require("../models/inventario");
const { diaEnColombia, clave } = require("./diasHabiles");

function hoyEnColombia() {
    return clave(diaEnColombia(new Date()));
}

/* ------------------------------------------------
   moverPieza(idProducto, opciones)
     cantidad    — con signo: + entran, − salen
     motivo      — uno de MOTIVOS_PIEZA (utils/piezas.js)
     idPedido, nota, usuario, valor, fecha — lo que se anota con el movimiento
     transaction — obligatoria
   Nunca deja la pieza por debajo de 0 unidades: si salen más de las que
   hay, sale lo que había (y eso es lo que se anota).
   Devuelve { antes, saldo, cambio, nombre }; cambio 0 = no se anotó nada.
------------------------------------------------ */
async function moverPieza(idProducto, { cantidad, motivo, idPedido = null, nota = null, usuario = null, valor = null, fecha = null, transaction }) {
    if (!transaction) throw new Error("moverPieza() debe ejecutarse dentro de una transacción");

    const producto = await Productos.findByPk(idProducto, {
        attributes:  ["idProducto", "nombreProducto", "stock"],
        transaction,
        lock:        transaction.LOCK.UPDATE
    });
    if (!producto) return { antes: 0, saldo: 0, cambio: 0, nombre: null };

    const antes  = Math.max(Number(producto.stock) || 0, 0);
    const saldo  = Math.max(antes + (Number(cantidad) || 0), 0);
    const cambio = saldo - antes;
    if (cambio === 0) return { antes, saldo, cambio, nombre: producto.nombreProducto };

    await Productos.update({ stock: saldo }, { where: { idProducto }, transaction });
    await MovimientoInventario.create({
        tipo_item:     "pieza",
        id_item:       idProducto,
        motivo,
        cantidad:      cambio,
        saldo,
        valor:         valor === null || valor === undefined ? null : Math.round(Number(valor) * 100) / 100,
        id_pedido:     idPedido,
        nota:          nota ? String(nota).slice(0, 200) : null,
        usuario_admin: usuario || null,
        fecha:         fecha || hoyEnColombia()
    }, { transaction });

    return { antes, saldo, cambio, nombre: producto.nombreProducto };
}

/* La pieza se acaba de crear con sus unidades (Gestión de productos):
   queda anotado como su primer movimiento */
async function anotarPiezaNueva(idProducto, unidades, { usuario = null, transaction } = {}) {
    if (!(unidades > 0)) return null;
    return MovimientoInventario.create({
        tipo_item:     "pieza",
        id_item:       idProducto,
        motivo:        "nueva",
        cantidad:      unidades,
        saldo:         unidades,
        nota:          "Pieza nueva",
        usuario_admin: usuario || null,
        fecha:         hoyEnColombia()
    }, { transaction });
}

module.exports = { moverPieza, anotarPiezaNueva };
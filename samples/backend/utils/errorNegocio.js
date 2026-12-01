/* ================================================
   ERROR DE NEGOCIO
   Un error "esperado": datos inválidos, pieza sin stock, pieza
   apartada, pago no aprobado... Su mensaje está escrito para la
   clienta y es seguro mostrárselo tal cual.
   Cualquier otro error es un fallo inesperado del servidor, y su
   detalle nunca se le muestra a quien compra.
================================================ */
class ErrorNegocio extends Error {
    constructor(mensaje, codigo = null) {
        super(mensaje);
        this.name   = "ErrorNegocio";
        this.codigo = codigo;   // p. ej. "apartada" o "agotada"
    }
}

module.exports = ErrorNegocio;
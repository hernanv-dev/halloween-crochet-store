/* Convierte un texto libre en un slug seguro para URLs y nombres de carpeta:
   minúsculas, sin tildes, solo letras/números y guiones. La usan tanto
   productos.controller.js (slug del producto) como categorias.controller.js
   (carpeta de la categoría) — una sola fuente de verdad. */
function slugificar(texto) {
    return String(texto)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

module.exports = { slugificar };
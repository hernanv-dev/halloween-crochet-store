const { Op }          = require("sequelize");
const Categoria       = require("../models/categorias");
const Productos       = require("../models/productos");
const { slugificar }  = require("../utils/slugificar");
const { TIPOS_TALLA, esTipoDeTalla } = require("../utils/recetas");

/* ---------- FALLO INESPERADO ----------
   El detalle del error queda en el registro del servidor; a quien llama
   solo le llega un mensaje claro (el mensaje interno puede revelar
   detalles de la base de datos o del código). */
function falloInesperado(res, accion, err) {
    console.error(`Error al ${accion}:`, err);
    return res.status(500).json({ success: false, message: `No se pudo ${accion}. Intenta de nuevo.` });
}

/* ---------- GENERAR CARPETA (SLUG) ÚNICA ---------- */
async function generarCarpetaUnica(nombre) {
    const base = slugificar(nombre);
    let candidato = base;
    let sufijo = 1;
    while (await Categoria.findOne({ where: { carpeta: candidato } })) {
        sufijo++;
        candidato = `${base}-${sufijo}`;
    }
    return candidato;
}

/* ---------- LISTAR (PÚBLICO) — solo activas, para la tienda ---------- */
exports.listar = async (req, res) => {
    try {
        const categorias = await Categoria.findAll({
            where: { activa: 1 },
            order: [["orden", "ASC"]]
        });
        return res.status(200).json(categorias);
    } catch (err) {
        return falloInesperado(res, "listar las categorías", err);
    }
};

/* ---------- LISTAR (ADMIN) — todas, con conteo de productos ---------- */
exports.listarAdmin = async (req, res) => {
    try {
        const categorias = await Categoria.findAll({
            order: [["orden", "ASC"]],
            include: [{ model: Productos, as: "productos", attributes: ["idProducto"] }]
        });

        const conConteo = categorias.map(c => {
            const data = c.toJSON();
            data.cantidadProductos = data.productos.length;
            delete data.productos;
            return data;
        });

        return res.status(200).json(conConteo);
    } catch (err) {
        return falloInesperado(res, "listar las categorías", err);
    }
};

/* ---------- CREAR ---------- */
exports.crear = async (req, res) => {
    try {
        const { nombre, tipoTalla, guiaTallas } = req.body || {};

        if (!nombre || typeof nombre !== "string" || !nombre.trim()) {
            return res.status(400).json({ message: "El nombre de la categoría es obligatorio" });
        }
        if (nombre.trim().length > 100) {
            return res.status(400).json({ message: "El nombre es demasiado largo" });
        }
        /* Sin el tipo de tallas, la tienda no sabría qué tallas mostrar y
           nadie podría comprar sus prendas */
        if (!esTipoDeTalla(tipoTalla)) {
            return res.status(400).json({ message: "Escoge qué tallas tienen las prendas de esta categoría" });
        }
        /* La guía de tallas de su ficha: si no llega, la que va con sus tallas */
        if (guiaTallas !== undefined && !Categoria.esGuiaDeTallas(guiaTallas)) {
            return res.status(400).json({ message: "Escoge qué guía de tallas muestra la ficha de sus prendas" });
        }

        const existente = await Categoria.findOne({ where: { nombre: nombre.trim() } });
        if (existente) {
            return res.status(400).json({ message: "Ya existe una categoría con ese nombre" });
        }

        const carpeta = await generarCarpetaUnica(nombre.trim());
        const ultima  = await Categoria.findOne({ order: [["orden", "DESC"]] });
        const orden   = ultima ? (ultima.orden || 0) + 1 : 1;

        const nuevaCategoria = await Categoria.create({
            nombre: nombre.trim(),
            carpeta,
            tipoTalla,
            guiaTallas: guiaTallas !== undefined ? guiaTallas : Categoria.guiaSugerida(tipoTalla),
            activa: 1,
            orden
        });

        return res.status(201).json({ success: true, categoria: nuevaCategoria });
    } catch (err) {
        return falloInesperado(res, "crear la categoría", err);
    }
};

/* ---------- ACTUALIZAR: EL NOMBRE, EL TIPO DE TALLAS Y LA GUÍA ----------
   { nombre?, tipoTalla?, guiaTallas?, confirmar? }
   La carpeta NUNCA se regenera al renombrar: ya tiene fotos guardadas
   físicamente en esa ruta, y cambiarla las dejaría huérfanas.
   Cambiar el tipo de tallas de una categoría que ya tiene prendas por
   encargo cambia sus tallas en la tienda y en las recetas (las tallas
   nuevas quedan por llenar): se pide confirmarlo (confirmar: true). */
exports.actualizar = async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, tipoTalla, guiaTallas, confirmar } = req.body || {};

        const categoria = await Categoria.findByPk(id);
        if (!categoria) return res.status(404).json({ message: "Categoría no encontrada" });

        const cambios = {};

        if (nombre !== undefined) {
            if (typeof nombre !== "string" || !nombre.trim()) {
                return res.status(400).json({ message: "El nombre de la categoría es obligatorio" });
            }
            if (nombre.trim().length > 100) {
                return res.status(400).json({ message: "El nombre es demasiado largo" });
            }
            const existente = await Categoria.findOne({
                where: { nombre: nombre.trim(), idCategoria: { [Op.ne]: id } }
            });
            if (existente) {
                return res.status(400).json({ message: "Ya existe otra categoría con ese nombre" });
            }
            cambios.nombre = nombre.trim();
        }

        if (tipoTalla !== undefined) {
            if (!esTipoDeTalla(tipoTalla)) {
                return res.status(400).json({ message: "Escoge qué tallas tienen las prendas de esta categoría" });
            }
            if (tipoTalla !== categoria.tipoTalla) {
                const prendas = await Productos.count({ where: { idCategoria: id, entrega_inmediata: 0 } });
                if (prendas > 0 && confirmar !== true) {
                    return res.status(409).json({
                        success: false,
                        codigo:  "confirmar_tipo",
                        prendas,
                        message: `«${categoria.nombre}» tiene ${prendas === 1 ? "1 prenda" : `${prendas} prendas`}. ` +
                                 `Si sus tallas pasan a ser «${TIPOS_TALLA[tipoTalla]}», la tienda mostrará esas tallas y en sus recetas ` +
                                 "las tallas nuevas quedarán por llenar (los gramos de las tallas que ya no existen dejan de usarse)."
                    });
                }
                cambios.tipoTalla = tipoTalla;
            }
        }

        /* La guía de tallas solo cambia qué imagen ve la clienta en la ficha:
           no toca tallas ni recetas, así que no hace falta confirmarlo */
        if (guiaTallas !== undefined) {
            if (!Categoria.esGuiaDeTallas(guiaTallas)) {
                return res.status(400).json({ message: "Escoge qué guía de tallas muestra la ficha de sus prendas" });
            }
            if (guiaTallas !== categoria.guiaTallas) cambios.guiaTallas = guiaTallas;
        }

        if (nombre === undefined && tipoTalla === undefined && guiaTallas === undefined) {
            return res.status(400).json({ message: "No llegó nada para cambiar" });
        }

        if (Object.keys(cambios).length > 0) await categoria.update(cambios);
        return res.json({ success: true, categoria });
    } catch (err) {
        return falloInesperado(res, "actualizar la categoría", err);
    }
};

/* ---------- OCULTAR — oculta la categoría Y sus productos hoy activos ---------- */
exports.ocultar = async (req, res) => {
    try {
        const { id } = req.params;
        const categoria = await Categoria.findByPk(id);
        if (!categoria) return res.status(404).json({ message: "Categoría no encontrada" });

        await categoria.update({ activa: 0 });

        /* Solo marcamos oculto_por_categoria=1 en los productos que estaban
           ACTIVOS justo ahora — así, al mostrar la categoría de nuevo,
           reactivamos exactamente estos y no tocamos productos que ya
           habías desactivado tú manualmente por tu cuenta antes de esto. */
        await Productos.update(
            { activo: 0, oculto_por_categoria: 1 },
            { where: { idCategoria: id, activo: 1 } }
        );

        return res.json({ success: true, mensaje: "Categoría y sus productos ocultados de la tienda" });
    } catch (err) {
        return falloInesperado(res, "ocultar la categoría", err);
    }
};

/* ---------- MOSTRAR — reactiva la categoría y SOLO los productos que ella ocultó ---------- */
exports.mostrar = async (req, res) => {
    try {
        const { id } = req.params;
        const categoria = await Categoria.findByPk(id);
        if (!categoria) return res.status(404).json({ message: "Categoría no encontrada" });

        await categoria.update({ activa: 1 });

        await Productos.update(
            { activo: 1, oculto_por_categoria: 0 },
            { where: { idCategoria: id, oculto_por_categoria: 1 } }
        );

        return res.json({ success: true, mensaje: "Categoría y sus productos vuelven a estar visibles" });
    } catch (err) {
        return falloInesperado(res, "mostrar la categoría", err);
    }
};

/* ---------- ELIMINAR DEFINITIVAMENTE — solo si ningún producto la usa ---------- */
exports.eliminar = async (req, res) => {
    try {
        const { id } = req.params;
        const categoria = await Categoria.findByPk(id);
        if (!categoria) return res.status(404).json({ message: "Categoría no encontrada" });

        const tieneProductos = await Productos.findOne({ where: { idCategoria: id } });
        if (tieneProductos) {
            return res.status(400).json({
                message: "Esta categoría tiene productos asociados (activos o desactivados) y no se puede eliminar. Muévelos a otra categoría o elimínalos primero."
            });
        }

        await categoria.destroy();
        return res.json({ success: true });
    } catch (err) {
        return falloInesperado(res, "eliminar la categoría", err);
    }
};
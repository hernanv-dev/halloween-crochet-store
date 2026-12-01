const { DataTypes } = require("sequelize");
const sequelize = require("../database");

const Categoria = sequelize.define(
    "Categoria",
    {
        idCategoria: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: "id_categoria"
        },
        nombre: {
            type: DataTypes.STRING(100),
            allowNull: false,
            unique: true
        },
        carpeta: {
            type: DataTypes.STRING(100),
            allowNull: false,
            unique: true
        },
        /* Qué tallas muestra la tienda para sus prendas (utils/recetas.js,
           TIPOS_TALLA): bikini, letras, unica o ninguna */
        tipoTalla: {
            type: DataTypes.ENUM("bikini", "letras", "unica", "ninguna"),
            allowNull: false,
            defaultValue: "ninguna",
            field: "tipo_talla"
        },
        /* Qué imagen de la guía de tallas muestra la ficha de sus prendas:
           ambas (top y panty), top, panty o ninguna (Categoria.GUIAS_TALLA) */
        guiaTallas: {
            type: DataTypes.ENUM("ambas", "top", "panty", "ninguna"),
            allowNull: false,
            defaultValue: "ambas",
            field: "guia_tallas"
        },
        activa: {
            type: DataTypes.TINYINT,
            allowNull: false,
            defaultValue: 1
        },
        orden: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        }
    },
    {
        tableName: "categorias",
        timestamps: true,
        createdAt: "created_at",
        updatedAt: "updated_at"
    }
);

/* Map id de la categoría → su tipo de tallas, de todas las categorías
   (también las ocultas: un pedido viejo puede ser de una de ellas) */
Categoria.tiposDeTalla = async function ({ transaction } = {}) {
    const filas = await Categoria.findAll({ attributes: ["idCategoria", "tipoTalla"], raw: true, transaction });
    return new Map(filas.map(c => [Number(c.idCategoria), c.tipoTalla]));
};

/* Las guías de tallas que puede mostrar la ficha de una prenda */
Categoria.GUIAS_TALLA = ["ambas", "top", "panty", "ninguna"];
Categoria.esGuiaDeTallas = (valor) => Categoria.GUIAS_TALLA.includes(valor);

/* La guía que se sugiere para una categoría nueva, según sus tallas:
   talla única o sin tallas → sin guía; las demás → top y panty */
Categoria.guiaSugerida = (tipoTalla) =>
    (tipoTalla === "unica" || tipoTalla === "ninguna") ? "ninguna" : "ambas";

/* Map id de la categoría → { tipoTalla, guiaTallas } (para la ficha) */
Categoria.datosDeTalla = async function ({ transaction } = {}) {
    const filas = await Categoria.findAll({ attributes: ["idCategoria", "tipoTalla", "guiaTallas"], raw: true, transaction });
    return new Map(filas.map(c => [Number(c.idCategoria), { tipoTalla: c.tipoTalla, guiaTallas: c.guiaTallas }]));
};

module.exports = Categoria;
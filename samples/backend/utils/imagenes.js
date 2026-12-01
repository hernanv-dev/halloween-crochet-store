/* ================================================
   FOTOS LIVIANAS — Halloween Crochet Colombia

   Toda foto que se sube desde el panel (prendas, miniaturas, probador,
   colores, banners) pasa por aquí antes de guardarse:
     - se revisa que de verdad sea una imagen (no basta el nombre);
     - se endereza (las fotos del celular traen la orientación aparte);
     - se reduce a un tamaño máximo razonable (una foto de 4000 px pesa
       5 MB; la misma a 1600 px se ve igual de nítida en cualquier pantalla);
     - se guarda en WebP, que pesa mucho menos que JPG o PNG con la misma
       calidad, y conserva la transparencia (fotos del probador);
     - se le quitan los datos ocultos del celular (ubicación GPS, modelo…).

   Algunas fotos llevan además una versión "-tarjeta" más pequeña, para
   las tarjetas de producto y las miniaturas: una tarjeta mide unos 300 px,
   no necesita la foto grande. La tienda la pide así:
       img/productos/tops/12/principal-1730000000000.webp          ← la grande
       img/productos/tops/12/principal-1730000000000-tarjeta.webp  ← la pequeña
================================================ */
const fs    = require("fs");
const path  = require("path");
const sharp = require("sharp");

/* En Windows, la caché de sharp deja bloqueados los archivos originales
   y luego no se pueden borrar (EPERM). Sin caché, se liberan al terminar. */
sharp.cache(false);

const PIXELES_MAXIMOS = 50 * 1000 * 1000;   /* una foto de 50 megapíxeles ya es absurda */
const FORMATOS_ACEPTADOS = ["jpeg", "png", "webp"];
const SUFIJO_TARJETA = "-tarjeta";

/* Cómo se guarda cada tipo de foto
     lado     — el lado más largo, máximo (nunca se agranda una foto pequeña)
     calidad  — calidad WebP (80 se ve igual que el original a simple vista)
     tarjeta  — ancho de la versión pequeña (si lleva) */
const PERFILES = {
    prenda:  { lado: 1600, calidad: 80, tarjeta: 600 },
    tryon:   { lado: 1600, calidad: 85, tarjeta: null },
    color:   { lado: 400,  calidad: 80, tarjeta: null },
    banner:  { lado: 2000, calidad: 80, tarjeta: 800 },
    /* Las reseñas ya se guardan así al enviarlas (resenas.controller.js);
       este perfil es para convertir las fotos viejas */
    resena:  { lado: 1600, calidad: 82, tarjeta: null }
};

class FotoInvalida extends Error {}

/* La URL de la versión pequeña de una foto ya optimizada */
function urlTarjeta(url) {
    return String(url || "").replace(/\.webp$/i, `${SUFIJO_TARJETA}.webp`);
}

/* Convierte el archivo subido (origen) en `${destinoSinExtension}.webp`
   (y su versión -tarjeta si el perfil la lleva). Devuelve las rutas
   creadas. Si el archivo no es una imagen de verdad, lanza FotoInvalida
   (el mensaje se le puede mostrar a quien la subió). El origen NO se
   borra aquí: lo borra quien llama, pase lo que pase. */
async function optimizarFoto(origen, destinoSinExtension, nombrePerfil) {
    const perfil = PERFILES[nombrePerfil];
    if (!perfil) throw new Error(`Perfil de foto desconocido: ${nombrePerfil}`);

    const leer = () => sharp(origen, { limitInputPixels: PIXELES_MAXIMOS, failOn: "error" });

    let formato;
    try {
        formato = (await leer().metadata()).format;
    } catch (error) {
        throw new FotoInvalida(/pixel/i.test(error.message || "")
            ? "La foto es demasiado grande (más de 50 megapíxeles). Usa una más pequeña."
            : "No se pudo leer la foto. Prueba con otra imagen (JPG, PNG o WEBP).");
    }
    if (!FORMATOS_ACEPTADOS.includes(formato)) {
        throw new FotoInvalida("La foto debe ser una imagen JPG, PNG o WEBP");
    }

    await fs.promises.mkdir(path.dirname(destinoSinExtension), { recursive: true });
    const grande  = `${destinoSinExtension}.webp`;
    const pequena = perfil.tarjeta ? `${destinoSinExtension}${SUFIJO_TARJETA}.webp` : null;
    const creadas = [];

    try {
        await leer()
            .rotate()
            .resize(perfil.lado, perfil.lado, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: perfil.calidad, alphaQuality: 90, effort: 4 })
            .toFile(grande);
        creadas.push(grande);

        if (pequena) {
            await leer()
                .rotate()
                .resize(perfil.tarjeta, perfil.tarjeta * 2, { fit: "inside", withoutEnlargement: true })
                .webp({ quality: perfil.calidad, alphaQuality: 90, effort: 4 })
                .toFile(pequena);
            creadas.push(pequena);
        }
    } catch (error) {
        for (const ruta of creadas) await fs.promises.unlink(ruta).catch(() => {});
        throw new FotoInvalida("No se pudo procesar la foto. Prueba con otra imagen (JPG, PNG o WEBP).");
    }

    return { grande, pequena };
}

/* Borra un archivo y, si existen, su versión -tarjeta y las versiones
   para celular (-movil, -pantalla) que se crearon unos días en noviembre
   de 2026 y ya no se usan */
function borrarConTarjeta(ruta) {
    if (!ruta) return;
    const versiones = [SUFIJO_TARJETA, "-movil", "-pantalla"]
        .map(sufijo => ruta.replace(/\.webp$/i, `${sufijo}.webp`))
        .filter(archivo => archivo !== ruta);
    for (const archivo of [ruta, ...versiones]) {
        try {
            if (archivo && fs.existsSync(archivo)) fs.unlinkSync(archivo);
        } catch (error) {
            console.error("No se pudo borrar la foto", path.basename(archivo), error.message);
        }
    }
}

/* Borra el archivo temporal que dejó la subida (multer) */
function borrarTemporal(archivo) {
    const ruta = archivo && archivo.path;
    if (!ruta) return;
    try {
        if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
    } catch { /* ya no está */ }
}

module.exports = {
    PERFILES,
    SUFIJO_TARJETA,
    FotoInvalida,
    optimizarFoto,
    urlTarjeta,
    borrarConTarjeta,
    borrarTemporal
};

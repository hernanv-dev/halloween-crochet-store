/* Excerpt from js/public/utils.js (storefront): the product-page photo gallery. */

/* ================================================
   GALERÍA PRODUCTO PRINCIPAL — swipe elegante, imán, carrete infinito
================================================ */
function iniciarGaleriaProductoPrincipal(imagenes, nombreProducto) {
    const contenedor = document.getElementById("imagenPrincipalContenedor");
    if (!contenedor || !imagenes || imagenes.length === 0) return;

    /* Para el color por foto: qué foto es cada una y cuál se está viendo */
    window._fotosGaleriaPrincipal = imagenes;
    let indiceAvisado = null;

    function marcarMiniaturaActiva(indice) {
        document.querySelectorAll(".miniatura").forEach((m, i) => {
            m.classList.toggle("miniatura-activa", i === indice);
        });
        if (indice !== indiceAvisado) {
            indiceAvisado = indice;
            document.dispatchEvent(new CustomEvent("galeria-principal-foto", { detail: { indice, foto: imagenes[indice] } }));
        }
    }

    document.querySelectorAll(".miniatura").forEach((img, i) => {
        img.addEventListener("click", () => irAIndiceReal(i));
    });

    marcarMiniaturaActiva(0);

    if (imagenes.length < 2) return;

    const n = imagenes.length;

    /* Detectar índice real inicial a partir de la imagen ya presente en el DOM */
    const imgActualOriginal = contenedor.querySelector("img");
    let indiceRealInicial = 0;
    if (imgActualOriginal) {
        const encontrado = imagenes.findIndex(img => imgActualOriginal.src.indexOf(img.url || img) !== -1);
        if (encontrado !== -1) indiceRealInicial = encontrado;
    }

    /* Guardar referencia a los elementos reales existentes y limpiar el contenedor */
    const idsOriginales = Array.from(contenedor.children).map(img => img.id || "");
    contenedor.innerHTML = "";

    /* La foto que se ve al abrir va primero y con prioridad alta; las demás
       (y las copias de los extremos del carrusel) se descargan cuando hacen
       falta: con internet lento, la principal no compite con las otras */
    function crearImg(img, id, principal = false) {
        const el = document.createElement("img");
        el.loading = principal ? "eager" : "lazy";
        if (principal) {
            el.setAttribute("fetchpriority", "high");
            el.classList.add("foto-del-marco");
        }
        el.src = `/${img.url || img}`;
        el.draggable = false;
        el.alt = nombreProducto || "";
        if (id) el.id = id;
        return el;
    }

    /* Cinta: [clon del último] + [fotos reales] + [clon del primero] */
    contenedor.appendChild(crearImg(imagenes[n - 1], null));
    imagenes.forEach((img, i) => {
        contenedor.appendChild(crearImg(img, idsOriginales[i] || (i === 0 ? "imagenGrande" : null), i === indiceRealInicial));
    });
    contenedor.appendChild(crearImg(imagenes[0], null));

    /* posicionTrack: 0 = clon del último, 1..n = fotos reales, n+1 = clon del primero */
    let posicionTrack  = indiceRealInicial + 1;
    let transicionando = false;

    /* Al tocar una miniatura (o escoger un color) la cinta viaja hasta la
       foto pasando por las del medio. Mientras viaja, ya está marcada la
       foto de destino: no se marcan las del camino (si no, la miniatura
       activa y «Color en la foto» parpadeaban con cada foto que pasaba) */
    let destinoDelViaje = null;
    let finDelViaje     = null;

    function indiceRealDesdePosicion(pos) {
        return ((pos - 1) % n + n) % n;
    }

    function irAPosicion(pos, animado = true) {
        const ancho = contenedor.offsetWidth;
        contenedor.style.scrollBehavior = animado ? "smooth" : "auto";
        contenedor.scrollLeft = ancho * pos;
        posicionTrack = pos;
        marcarMiniaturaActiva(indiceRealDesdePosicion(pos));

        clearTimeout(finDelViaje);
        destinoDelViaje = animado ? pos : null;
        /* Por si el viaje se interrumpe (la clienta desliza a mitad de camino) */
        if (animado) finDelViaje = setTimeout(() => { destinoDelViaje = null; }, 900);

        if (pos === 0 || pos === n + 1) {
            transicionando = true;
            setTimeout(() => {
                const posReal = pos === 0 ? n : 1;
                contenedor.style.scrollBehavior = "auto";
                contenedor.scrollLeft = ancho * posReal;
                posicionTrack = posReal;
                transicionando = false;
            }, animado ? 400 : 0);
        }
    }

    function irAIndiceReal(indice) {
        if (transicionando) return;
        irAPosicion(indice + 1);
    }
    window.irAIndiceGaleriaPrincipal = irAIndiceReal;

    requestAnimationFrame(() => irAPosicion(posicionTrack, false));

    /* ---------- DESLIZAR CON EL DEDO (y rueda o trackpad) ----------
       Lo hace el navegador: la cinta se desliza de forma nativa y el imán
       (scroll-snap en tienda.css) la deja siempre en una foto entera. Así
       funciona igual en iPhone (Safari) y en Android: en iPhone el
       navegador se queda con el gesto y la galería no se puede «pelear»
       con él. Al terminar de deslizar se marca la miniatura, y si quedó
       en una copia de los extremos, salta sin animación a la foto real
       (carrete infinito). */
    let scrollTimeout = null;
    contenedor.addEventListener("scroll", () => {
        if (arrastrando || transicionando) return;
        const ancho = contenedor.offsetWidth;
        if (!ancho) return;
        const posicionVisible = Math.round(contenedor.scrollLeft / ancho);
        if (destinoDelViaje !== null) {
            if (posicionVisible !== destinoDelViaje) return;   /* todavía va de camino */
            destinoDelViaje = null;
        }
        marcarMiniaturaActiva(indiceRealDesdePosicion(posicionVisible));
        clearTimeout(scrollTimeout);
        scrollTimeout = setTimeout(() => {
            if (arrastrando || transicionando) return;
            const pos = Math.round(contenedor.scrollLeft / ancho);
            posicionTrack = pos;
            if (pos === 0 || pos === n + 1) {
                const posReal = pos === 0 ? n : 1;
                contenedor.style.scrollBehavior = "auto";
                contenedor.scrollLeft = ancho * posReal;
                posicionTrack = posReal;
            }
        }, 150);
    }, { passive: true });

    /* ---------- ARRASTRAR CON EL MOUSE (computador) ----------
       Solo el mouse: el dedo y el lápiz los maneja el navegador (arriba) */
    const DURACION_SNAP = 550;
    const UMBRAL         = 0.45;

    let arrastrando  = false;
    let startX       = 0;
    let scrollInicio = 0;
    let deltaActual  = 0;

    function aplicarTransform(delta) {
        Array.from(contenedor.children).forEach(img => {
            img.style.transform = `translateX(${delta}px)`;
        });
    }

    function limpiarTransform() {
        Array.from(contenedor.children).forEach(img => {
            img.style.transition = "";
            img.style.transform  = "";
        });
    }

    contenedor.addEventListener("pointerdown", (e) => {
        if (e.pointerType && e.pointerType !== "mouse") return;
        if (e.button !== undefined && e.button !== 0) return;
        if (transicionando) return;
        arrastrando  = true;
        startX       = e.clientX;
        scrollInicio = contenedor.scrollLeft;
        deltaActual  = 0;
        /* Mientras el mouse arrastra, el imán se apaga: si no, el navegador
           vuelve a pegar la cinta a la foto en cada movimiento y la foto se
           queda quieta hasta soltar (y luego salta) */
        contenedor.style.scrollSnapType = "none";
        contenedor.setPointerCapture(e.pointerId);
        contenedor.style.cursor = "grabbing";
        Array.from(contenedor.children).forEach(img => { img.style.transition = "none"; });
    });

    contenedor.addEventListener("pointermove", (e) => {
        if (!arrastrando) return;
        deltaActual = e.clientX - startX;
        aplicarTransform(deltaActual);
    });

    function soltar(e) {
        if (!arrastrando) return;
        arrastrando    = false;
        transicionando = true;
        contenedor.style.cursor = "grab";

        const ancho  = contenedor.offsetWidth;
        const umbral = ancho * UMBRAL;

        let posDestino = posicionTrack;
        if (Math.abs(deltaActual) > umbral) {
            posDestino += deltaActual < 0 ? 1 : -1;
        }

        const scrollDestino    = posDestino * ancho;
        const deltaFinal       = scrollInicio - scrollDestino;
        const distanciaAViajar = Math.abs(deltaFinal);
        const duracionReal     = Math.round(200 + (distanciaAViajar / ancho) * (DURACION_SNAP - 200));

        Array.from(contenedor.children).forEach(img => {
            img.style.transition = `transform ${duracionReal}ms cubic-bezier(0.16, 1, 0.3, 1)`;
            img.style.transform  = `translateX(${deltaFinal}px)`;
        });

        setTimeout(() => {
            contenedor.style.scrollBehavior = "auto";
            limpiarTransform();
            contenedor.scrollLeft = scrollDestino;
            requestAnimationFrame(() => { contenedor.style.scrollBehavior = "smooth"; });

            posicionTrack = posDestino;
            marcarMiniaturaActiva(indiceRealDesdePosicion(posDestino));

            if (posDestino === 0 || posDestino === n + 1) {
                const posReal = posDestino === 0 ? n : 1;
                contenedor.style.scrollBehavior = "auto";
                contenedor.scrollLeft = ancho * posReal;
                posicionTrack = posReal;
            }

            /* Ya está en una foto entera: el imán vuelve (para el dedo) */
            contenedor.style.scrollSnapType = "";
            transicionando = false;
        }, duracionReal);
    }

    contenedor.addEventListener("pointerup", soltar);
    contenedor.addEventListener("pointercancel", soltar);

    /* El dedo puede deslizar a los lados (las fotos) y hacia arriba o abajo (la página) */
    contenedor.style.touchAction = "manipulation";
    contenedor.style.cursor = "grab";
}

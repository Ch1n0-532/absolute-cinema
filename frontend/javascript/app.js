async function leerRespuesta(respuesta) {
  const datos = await respuesta.json().catch(() => ({
    mensaje: "El servidor no devolvió una respuesta JSON válida."
  }));
  if (!respuesta.ok) {
    const error = new Error(datos.mensaje || "Error HTTP " + respuesta.status);
    error.status = respuesta.status;
    throw error;
  }
  return datos;
}

function obtenerToken() {
  return localStorage.getItem("cinema_token") || "";
}

function guardarSesion(token, usuario) {
  localStorage.setItem("cinema_token", token);
  localStorage.setItem("cinema_usuario", usuario);
}

function cerrarSesion() {
  localStorage.removeItem("cinema_token");
  localStorage.removeItem("cinema_usuario");
  window.location.assign("/login.html");
}

document.addEventListener("alpine:init", () => {
  // Componente global de navegación / sesión
  Alpine.data("navSesion", () => ({
    logueado: Boolean(obtenerToken()),
    usuario: localStorage.getItem("cinema_usuario") || "",
    salir() {
      cerrarSesion();
    }
  }));

  // Registro e Inicio de Sesión (Rutas públicas)
  Alpine.data("cuenta", (modo) => ({
    modo,
    usuario: "",
    clave: "",
    mensaje: "",
    esError: false,
    enviando: false,

    async enviar() {
      this.mensaje = "";
      this.esError = false;
      this.enviando = true;

      const ruta = this.modo === "registro" ? "/api/registro" : "/api/login";

      try {
        const respuesta = await fetch(ruta, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            usuario: this.usuario.trim(),
            clave: this.clave
          })
        });

        const datos = await leerRespuesta(respuesta);
        this.mensaje = datos.mensaje;
        this.usuario = "";
        this.clave = "";

        if (this.modo === "login" && datos.token) {
          guardarSesion(datos.token, datos.usuario);
          window.setTimeout(() => window.location.assign("/resenas.html"), 700);
        } else {
          window.setTimeout(() => window.location.assign("/login.html"), 1000);
        }
      } catch (error) {
        this.esError = true;
        this.mensaje = error.message;
      } finally {
        this.enviando = false;
      }
    }
  }));

  // Catálogo público desde JSON + Mis Reseñas privadas en MongoDB con JWT
  Alpine.data("cinemaApp", () => ({
    peliculas: [],
    busqueda: "",
    cargando: true,
    errorCarga: false,
    mostrarAyuda: false,

    // Estado de reseñas protegidas
    perfil: null,
    resenas: [],
    cargandoResenas: false,
    peliculaSeleccionada: "",
    puntuacion: "",
    textoResena: "",
    enviandoResena: false,
    mensajeAlerta: null,

    async init() {
      // 1. Cargar películas base para catálogo y selector
      try {
        const respuesta = await fetch("./data/peliculas.json");
        if (!respuesta.ok) throw new Error("No se pudo cargar el JSON");
        this.peliculas = await respuesta.json();
      } catch (err) {
        console.error(err);
        this.errorCarga = true;
      } finally {
        this.cargando = false;
      }

      // 2. Si estamos en la vista protegida de reseñas, validar JWT y cargar datos privados
      if (window.location.pathname.endsWith("resenas.html")) {
        await this.cargarZonaPrivada();
      }
    },

    get peliculasFiltradas() {
      if (!this.busqueda.trim()) return this.peliculas;
      const query = this.busqueda.toLowerCase().trim();
      return this.peliculas.filter(
        (p) =>
          p.titulo.toLowerCase().includes(query) ||
          p.director.toLowerCase().includes(query)
      );
    },

    headersConToken() {
      return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obtenerToken()}`
      };
    },

    async cargarZonaPrivada() {
      const token = obtenerToken();
      if (!token) {
        window.location.assign("/login.html");
        return;
      }

      this.cargandoResenas = true;
      try {
        const [respPerfil, respResenas] = await Promise.all([
          fetch("/api/perfil", { headers: this.headersConToken() }),
          fetch("/api/resenas", { headers: this.headersConToken() })
        ]);

        this.perfil = await leerRespuesta(respPerfil);
        this.resenas = await leerRespuesta(respResenas);
      } catch (error) {
        if (error.status === 401) {
          cerrarSesion();
          return;
        }
        this.mensajeAlerta = {
          tipo: "danger",
          texto: error.message || "Error al validar tu sesión."
        };
      } finally {
        this.cargandoResenas = false;
      }
    },

    async enviarResena() {
      if (!this.peliculaSeleccionada || !this.puntuacion || !this.textoResena.trim()) {
        this.mensajeAlerta = {
          tipo: "danger",
          texto: "Completa la película, la puntuación y tu comentario."
        };
        return;
      }

      this.enviandoResena = true;
      this.mensajeAlerta = null;

      try {
        const respuesta = await fetch("/api/resenas", {
          method: "POST",
          headers: this.headersConToken(),
          body: JSON.stringify({
            pelicula: this.peliculaSeleccionada,
            puntuacion: Number(this.puntuacion),
            comentario: this.textoResena.trim()
          })
        });

        const datos = await leerRespuesta(respuesta);
        this.resenas.unshift(datos.resena);
        this.mensajeAlerta = {
          tipo: "success",
          texto: datos.mensaje
        };

        this.peliculaSeleccionada = "";
        this.puntuacion = "";
        this.textoResena = "";
      } catch (error) {
        if (error.status === 401) {
          cerrarSesion();
          return;
        }
        this.mensajeAlerta = {
          tipo: "danger",
          texto: error.message
        };
      } finally {
        this.enviandoResena = false;
      }
    },

    async eliminarResena(id) {
      try {
        const respuesta = await fetch(`/api/resenas/${id}`, {
          method: "DELETE",
          headers: this.headersConToken()
        });
        await leerRespuesta(respuesta);
        this.resenas = this.resenas.filter((r) => r._id !== id);
      } catch (error) {
        if (error.status === 401) {
          cerrarSesion();
          return;
        }
        this.mensajeAlerta = {
          tipo: "danger",
          texto: error.message
        };
      }
    }
  }));
});

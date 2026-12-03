require("dotenv").config();
const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json({ limit: "20kb" }));

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.DB_NAME || "absolute_cinema";
const jwtSecret = process.env.JWT_SECRET;
const jwtExpiresIn = process.env.JWT_EXPIRES_IN || "2h";
const port = Number(process.env.PORT) || 3000;

if (!jwtSecret) {
  console.error("Falta configurar JWT_SECRET en las variables de entorno.");
  process.exit(1);
}

const cliente = new MongoClient(uri);
let usuarios;
let resenas;

// Middleware de autenticación JWT
function verificarToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ mensaje: "Token no proporcionado o formato inválido." });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ mensaje: "Token vacío." });
  }

  try {
    const payload = jwt.verify(token, jwtSecret);
    req.usuario = {
      id: payload.sub,
      usuario: payload.usuario
    };
    next();
  } catch (error) {
    return res.status(401).json({ mensaje: "Token inválido o vencido." });
  }
}

// ==========================================
// RUTAS PÚBLICAS (Sin JWT)
// ==========================================

app.post("/api/registro", async (req, res) => {
  try {
    const usuario = String(req.body?.usuario || "").trim();
    const clave = req.body?.clave;

    if (usuario.length < 3 || typeof clave !== "string" || clave.length < 8) {
      return res.status(400).json({
        mensaje: "Usa un usuario de al menos 3 caracteres y una clave de al menos 8."
      });
    }

    const usuarioNormalizado = usuario.toLowerCase();
    if (await usuarios.findOne({ usuarioNormalizado })) {
      return res.status(409).json({ mensaje: "Ese usuario ya está registrado." });
    }

    const claveHash = await bcrypt.hash(clave, 12);
    await usuarios.insertOne({
      usuario,
      usuarioNormalizado,
      claveHash,
      activo: true,
      creadoEn: new Date()
    });

    res.status(201).json({ mensaje: "Cuenta creada. Ya puedes iniciar sesión." });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ mensaje: "Ese usuario ya está registrado." });
    }
    console.error("POST /api/registro:", error.message);
    res.status(500).json({ mensaje: "No se pudo crear la cuenta." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const usuarioNormalizado = String(req.body?.usuario || "").trim().toLowerCase();
    const clave = req.body?.clave;

    if (!usuarioNormalizado || typeof clave !== "string" || !clave) {
      return res.status(400).json({ mensaje: "Completa usuario y clave." });
    }

    const persona = await usuarios.findOne({ usuarioNormalizado, activo: true });
    const coincide = persona && await bcrypt.compare(clave, persona.claveHash);

    if (!coincide) {
      return res.status(401).json({ mensaje: "Usuario o clave incorrectos." });
    }

    const token = jwt.sign(
      { sub: persona._id.toString(), usuario: persona.usuario },
      jwtSecret,
      { expiresIn: jwtExpiresIn }
    );

    res.json({
      mensaje: "Inicio de sesión exitoso.",
      token,
      usuario: persona.usuario
    });
  } catch (error) {
    console.error("POST /api/login:", error.message);
    res.status(500).json({ mensaje: "No se pudo iniciar sesión." });
  }
});

// ==========================================
// RUTAS PROTEGIDAS (Requieren JWT)
// ==========================================

app.get("/api/perfil", verificarToken, async (req, res) => {
  try {
    const persona = await usuarios.findOne(
      { _id: new ObjectId(req.usuario.id), activo: true },
      { projection: { claveHash: 0, usuarioNormalizado: 0 } }
    );

    if (!persona) {
      return res.status(404).json({ mensaje: "Usuario no encontrado." });
    }

    res.json({
      id: persona._id,
      usuario: persona.usuario,
      creadoEn: persona.creadoEn
    });
  } catch (error) {
    console.error("GET /api/perfil:", error.message);
    res.status(500).json({ mensaje: "No se pudo obtener el perfil." });
  }
});

// Obtener solo las reseñas del usuario autenticado
app.get("/api/resenas", verificarToken, async (req, res) => {
  try {
    const lista = await resenas
      .find({ usuarioId: req.usuario.id })
      .sort({ creadoEn: -1 })
      .toArray();
    res.json(lista);
  } catch (error) {
    console.error("GET /api/resenas:", error.message);
    res.status(500).json({ mensaje: "No se pudieron cargar tus reseñas." });
  }
});

// Crear una reseña asociada al usuario autenticado
app.post("/api/resenas", verificarToken, async (req, res) => {
  try {
    const pelicula = String(req.body?.pelicula || "").trim();
    const puntuacion = Number(req.body?.puntuacion);
    const comentario = String(req.body?.comentario || "").trim();

    if (!pelicula || !comentario || Number.isNaN(puntuacion) || puntuacion < 1 || puntuacion > 5) {
      return res.status(400).json({
        mensaje: "Completa la película, una puntuación entre 1 y 5 y un comentario."
      });
    }

    const nuevaResena = {
      usuarioId: req.usuario.id,
      autor: req.usuario.usuario,
      pelicula,
      puntuacion,
      comentario,
      creadoEn: new Date()
    };

    const resultado = await resenas.insertOne(nuevaResena);
    res.status(201).json({
      mensaje: "Reseña guardada correctamente.",
      resena: { _id: resultado.insertedId, ...nuevaResena }
    });
  } catch (error) {
    console.error("POST /api/resenas:", error.message);
    res.status(500).json({ mensaje: "No se pudo guardar la reseña." });
  }
});

// Eliminar una reseña (verificando que pertenezca al usuario)
app.delete("/api/resenas/:id", verificarToken, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ mensaje: "ID de reseña no válido." });
    }

    // Autorización: se filtra por _id Y por usuarioId del token
    const resultado = await resenas.deleteOne({
      _id: new ObjectId(id),
      usuarioId: req.usuario.id
    });

    if (resultado.deletedCount === 0) {
      return res.status(404).json({
        mensaje: "Reseña no encontrada o no tienes permiso para eliminarla."
      });
    }

    res.json({ mensaje: "Reseña eliminada." });
  } catch (error) {
    console.error("DELETE /api/resenas:", error.message);
    res.status(500).json({ mensaje: "No se pudo eliminar la reseña." });
  }
});

async function iniciar() {
  await cliente.connect();
  const db = cliente.db(dbName);
  usuarios = db.collection("usuarios");
  resenas = db.collection("resenas");

  await usuarios.createIndex({ usuarioNormalizado: 1 }, { unique: true });
  await resenas.createIndex({ usuarioId: 1, creadoEn: -1 });

  app.listen(port, "127.0.0.1", () => {
    console.log(`API Absolute Cinema escuchando en 127.0.0.1:${port}`);
  });
}

iniciar().catch((error) => {
  console.error("No se pudo iniciar la API:", error.message);
  process.exit(1);
});

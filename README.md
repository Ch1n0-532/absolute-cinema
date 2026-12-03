# Absolute Cinema - Tarea 3

Aplicación web de catálogo y reseñas de películas con autenticación de usuarios mediante JWT y persistencia en MongoDB, desplegada en AWS EC2.

## Tecnologías utilizadas

* **Frontend:** HTML5, CSS3, Bootstrap 5, Alpine.js
* **Backend:** Node.js, Express
* **Base de datos:** MongoDB (base de datos `absolute_cinema`, colecciones `usuarios` y `resenas`)
* **Seguridad:** `bcrypt` (hash de contraseñas), `jsonwebtoken` (autenticación JWT), `dotenv` (variables de entorno)
* **Servidor / Despliegue:** AWS EC2 (Ubuntu), Nginx (reverse proxy en `/api/`), PM2 (proceso `api-cinema`)

## Estructura del proyecto

* `frontend/`: Archivos estáticos servidos por Nginx (`index.html`, `catalogo.html`, `login.html`, `registro.html`, `resenas.html`, `css/`, `data/`, `img/`, `javascript/app.js`).
* `backend/`: API REST en Express (`server.js`, `package.json`, `package-lock.json`, `.env.example`).

## Variables de entorno (`backend/.env`)

Configurar basándose en `backend/.env.example`:
* `PORT=3000`
* `MONGODB_URI=mongodb://127.0.0.1:27017`
* `DB_NAME=absolute_cinema`
* `JWT_SECRET=<clave_secreta>`
* `JWT_EXPIRES_IN=2h`

## Endpoints de la API

**Públicos:**
* `POST /api/registro` — Crea una cuenta (`usuario` mín. 3 caracteres, `clave` mín. 8 caracteres).
* `POST /api/login` — Inicia sesión y devuelve el token JWT.

**Protegidos (requieren header `Authorization: Bearer <token>`):**
* `GET /api/perfil` — Datos del usuario autenticado.
* `GET /api/resenas` — Lista solo las reseñas del usuario autenticado.
* `POST /api/resenas` — Guarda una nueva reseña vinculada al usuario.
* `DELETE /api/resenas/:id` — Elimina una reseña propia.

## Despliegue y ejecución en servidor

```bash
# Levantar API con PM2
cd ~/api
npm install
pm2 start server.js --name api-cinema
pm2 save

# Verificar servicios
sudo systemctl status mongod
pm2 status
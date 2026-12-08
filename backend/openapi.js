const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const botConfigExample = {
  FibLevel1: 0.758,
  FibLevel2: 0.886,
  StopOffsetPoints: 2,
  RatioRB: 1.4,
  ProfitTargetUSD: 200,
  MaxRiskUSD: 100,
  MaxContracts: 50,
  MaxTotalContracts: 50,
  MaxAddsPerGroup: 1,
  MaxGroupsPerDay: 2,
  StructLookback1H: 10,
  SwingLookback15m: 20,
  MinSwingTicks: 16,
  EmaFast1mPeriod: 9,
  EmaSlow1mPeriod: 21,
  StartTimeCT: 0,
  NoNewGroupsTimeCT: 2359,
  CancelPendingTimeCT: 2359,
  FlattenTimeCT: 1300,
  NoTradeStartCT: 1300,
  NoTradeEndCT: 1600,
  DrawSwingLines: true,
  DrawTradeLines: true,
  DrawTrendLabel: true,
  StopGroupsAfterLoss: true,
};

function response(description, bodySchema, example) {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["body", "message", "status"],
          properties: {
            body: bodySchema,
            message: { type: "string" },
            status: { type: "integer" },
          },
        },
        ...(example ? { example } : {}),
      },
    },
  };
}

function jsonRequest(schemaName, example) {
  return {
    required: true,
    content: {
      "application/json": {
        schema: ref(schemaName),
        example,
      },
    },
  };
}

const emptyBody = { type: "object", additionalProperties: false };
const errorExample = (status, message) => ({
  body: {},
  message,
  status,
});
const badRequest = response(
  "Solicitud inválida.",
  emptyBody,
  errorExample(400, "Los datos de la solicitud no son válidos."),
);
const requestTooLarge = response(
  "El cuerpo JSON supera el límite de 1 MB.",
  emptyBody,
  errorExample(413, "La solicitud es demasiado grande."),
);
const unauthorized = response(
  "Token Bearer faltante o inválido.",
  emptyBody,
  errorExample(401, "Se requiere un token Bearer."),
);
const forbidden = response(
  "El usuario no tiene permisos de administrador.",
  emptyBody,
  errorExample(403, "No tienes permiso de administrador para realizar esta acción."),
);
const notFound = response(
  "No se encontró el recurso.",
  emptyBody,
  errorExample(404, "No se encontró el recurso."),
);
const serverError = response(
  "Error interno del servidor.",
  emptyBody,
  errorExample(500, "Error interno del servidor."),
);

const userExample = {
  id: "12",
  nombreCompleto: "Ana Pérez",
  direccion: "Calle 123",
  telefono: "+1 213-373-4253",
  whatsapp: "+44 20 8366 1177",
  correoElectronico: "ana@example.com",
  urlDocumentoIdentidad: "https://example.com/identidad.pdf",
  urlReciboServicio: "https://example.com/recibo.pdf",
  urlContratoDisclaimer: "https://example.com/contrato.pdf",
  urlComprobanteAceptacion: "https://example.com/aceptacion.pdf",
  fechaCreacion: "2026-11-18T20:00:00.000Z",
  fechaActualizacion: "2026-11-18T20:00:00.000Z",
  estado: "activo",
};

const userBody = {
  type: "object",
  required: ["user"],
  properties: { user: ref("User") },
};

const postBody = {
  type: "object",
  required: ["post"],
  properties: { post: ref("Post") },
};

const botBody = {
  type: "object",
  required: ["bot"],
  properties: { bot: ref("Bot") },
};

const imageBody = {
  type: "object",
  required: ["id", "name"],
  properties: {
    id: { type: "string", pattern: "^[a-f0-9]{64}$" },
    name: { type: "string", example: `${"a".repeat(64)}.png` },
  },
};

const idParameter = {
  name: "id",
  in: "path",
  required: true,
  description: "ID decimal de la base de datos.",
  schema: { type: "string", pattern: "^[1-9][0-9]{0,18}$" },
};

const imageIdParameter = {
  name: "id",
  in: "path",
  required: true,
  description: "Hash SHA-256 en minúsculas de la imagen.",
  schema: { type: "string", pattern: "^[a-f0-9]{64}$" },
};

const imageUploadRequest = {
  required: true,
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        required: ["image"],
        properties: {
          image: {
            type: "string",
            format: "binary",
            description: "Imagen PNG, JPEG, GIF o WEBP (máximo 5 MB).",
          },
        },
      },
    },
  },
};

const botCodeUploadRequest = {
  required: true,
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        required: ["file"],
        properties: {
          file: {
            type: "string",
            format: "binary",
            description: "Archivo de código NinjaScript con extensión .cs (máximo 5 MB).",
          },
        },
      },
    },
  },
};

const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Trading Life Academy API",
    version: "1.0.0",
    description:
      "Documentación de la API REST del backend. Las respuestas usan el formato `{ body, message, status }`. Los endpoints protegidos requieren un JWT en la cabecera Authorization.",
  },
  servers: [{ url: "/api/v1", description: "API local" }],
  tags: [
    { name: "Estado", description: "Estado y bienvenida de la API." },
    { name: "Usuarios", description: "Registro, autenticación y administración de usuarios." },
    { name: "Publicaciones", description: "Publicaciones de la red social." },
    { name: "Bots", description: "Catálogo y administración de bots." },
    { name: "Imágenes", description: "Carga, reemplazo y eliminación de imágenes." },
    { name: "Pagos", description: "Registro, revisión y aprobación de pagos de membresía." },
  ],
  paths: {
    "/": {
      get: {
        tags: ["Estado"],
        summary: "Bienvenida",
        operationId: "getApiRoot",
        responses: {
          "200": response(
            "API disponible.",
            emptyBody,
            { body: {}, message: "Welcome to the API!", status: 200 },
          ),
          "500": serverError,
        },
      },
    },
    "/users": {
      get: {
        tags: ["Usuarios"],
        summary: "Listar usuarios",
        description:
          "Requiere un token válido y que el ID del usuario esté en `ADMINS`.",
        operationId: "listUsers",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Usuarios listados.",
            { type: "object", required: ["users"], properties: { users: { type: "array", items: ref("User") } } },
            { body: { users: [userExample] }, message: "Usuarios listados correctamente.", status: 200 },
          ),
          "401": unauthorized,
          "403": forbidden,
          "500": serverError,
        },
      },
    },
    "/users/register": {
      post: {
        tags: ["Usuarios"],
        summary: "Registrar usuario",
        operationId: "registerUser",
        requestBody: jsonRequest("RegistrationRequest", {
          nombreCompleto: "Ana Pérez",
          correoElectronico: "ana@example.com",
          password: "mi-clave-segura",
        }),
        responses: {
          "201": response(
            "Usuario registrado.",
            userBody,
            { body: { user: userExample }, message: "Usuario registrado correctamente.", status: 201 },
          ),
          "400": badRequest,
          "409": response("El correo ya está registrado.", emptyBody, errorExample(409, "Este correo electrónico ya está registrado.")),
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/users/login": {
      post: {
        tags: ["Usuarios"],
        summary: "Iniciar sesión",
        operationId: "loginUser",
        requestBody: jsonRequest("LoginRequest", {
          correoElectronico: "ana@example.com",
          password: "mi-clave-segura",
        }),
        responses: {
          "200": response(
            "Sesión iniciada.",
            {
              type: "object",
              required: ["token", "user"],
              properties: {
                token: { type: "string", description: "JWT con vigencia de 10 días." },
                user: {
                  allOf: [
                    ref("User"),
                    {
                      type: "object",
                      required: ["role"],
                      properties: { role: { type: "string", enum: ["admin", "client"] } },
                    },
                  ],
                },
              },
            },
            {
              body: {
                token: "<jwt>",
                user: { ...userExample, role: "client" },
              },
              message: "Inicio de sesión exitoso.",
              status: 200,
            },
          ),
          "400": badRequest,
          "401": response("Credenciales incorrectas.", emptyBody, errorExample(401, "Correo o contraseña incorrectos.")),
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/users/me": {
      get: {
        tags: ["Usuarios"],
        summary: "Consultar usuario autenticado",
        operationId: "getCurrentUser",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Usuario autenticado.",
            userBody,
            { body: { user: userExample }, message: "Usuario encontrado.", status: 200 },
          ),
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/users/{id}/profile": {
      parameters: [idParameter],
      get: {
        tags: ["Usuarios"],
        summary: "Consultar perfil social y publicaciones de un usuario",
        operationId: "getSocialUserProfile",
        security: [{ bearerAuth: [] }, {}],
        responses: {
          "200": response(
            "Perfil social encontrado.",
            {
              type: "object",
              required: ["profile", "posts"],
              properties: {
                profile: ref("SocialUserProfile"),
                posts: { type: "array", items: ref("Post") },
              },
            },
            { body: { profile: {}, posts: [] }, message: "Perfil social obtenido correctamente.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/users/{id}": {
      delete: {
        tags: ["Usuarios"],
        summary: "Eliminar cuenta de cliente",
        description:
          "Requiere administrador. No permite eliminar cuentas de administrador ni la cuenta del propio administrador. Elimina las licencias y los pagos asociados al cliente.",
        operationId: "deleteUser",
        security: [{ bearerAuth: [] }],
        parameters: [idParameter],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["confirmation"],
                additionalProperties: false,
                properties: {
                  confirmation: { type: "string", enum: ["eliminar"] },
                },
              },
              example: { confirmation: "eliminar" },
            },
          },
        },
        responses: {
          "200": response(
            "Cliente eliminado.",
            {
              type: "object",
              required: ["userId"],
              properties: { userId: { type: "string" } },
            },
            {
              body: { userId: "12" },
              message: "Cliente eliminado correctamente.",
              status: 200,
            },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/users/{id}/follow": {
      parameters: [idParameter],
      put: {
        tags: ["Usuarios"],
        summary: "Seguir usuario",
        description:
          "Requiere Bearer. Operación idempotente; actualiza ambos contadores en una transacción y no permite auto-seguimiento.",
        operationId: "followUser",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Usuario seguido.",
            { type: "object", properties: { follow: { type: "object" } } },
            { body: { follow: { isFollowing: true, targetFollowersCount: 1, currentUserFollowingCount: 1 } }, message: "Usuario seguido correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
      delete: {
        tags: ["Usuarios"],
        summary: "Dejar de seguir usuario",
        operationId: "unfollowUser",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Seguimiento eliminado.",
            { type: "object", properties: { follow: { type: "object" } } },
            { body: { follow: { isFollowing: false, targetFollowersCount: 0, currentUserFollowingCount: 0 } }, message: "Dejaste de seguir al usuario.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/users/recover-password": {
      post: {
        tags: ["Usuarios"],
        summary: "Solicitar recuperación de contraseña",
        description:
          "La respuesta es genérica tanto si la cuenta existe como si no. El token de recuperación vence en una hora.",
        operationId: "recoverPassword",
        requestBody: jsonRequest("EmailRequest", { correoElectronico: "ana@example.com" }),
        responses: {
          "202": response(
            "Solicitud aceptada.",
            emptyBody,
            {
              body: {},
              message: "Si el correo está registrado, recibirás instrucciones para recuperar la cuenta.",
              status: 202,
            },
          ),
          "400": badRequest,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/users/reset-password": {
      post: {
        tags: ["Usuarios"],
        summary: "Restablecer contraseña",
        operationId: "resetPassword",
        requestBody: jsonRequest("ResetPasswordRequest", {
          token: "<token-de-recuperacion>",
          password: "nueva-clave-segura",
        }),
        responses: {
          "200": response(
            "Contraseña actualizada.",
            emptyBody,
            { body: {}, message: "La contraseña se actualizó correctamente.", status: 200 },
          ),
          "400": response("Token inválido o datos incorrectos.", emptyBody, errorExample(400, "El token no es válido o ha expirado.")),
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/posts": {
      get: {
        tags: ["Publicaciones"],
        summary: "Listar publicaciones",
        operationId: "listPosts",
        security: [{ bearerAuth: [] }, {}],
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            description: "Filtra por estado de publicación.",
            schema: { type: "string", enum: ["true", "false"] },
          },
        ],
        responses: {
          "200": response(
            "Publicaciones listadas.",
            { type: "object", required: ["posts"], properties: { posts: { type: "array", items: ref("Post") } } },
            { body: { posts: [] }, message: "Publicaciones listadas correctamente.", status: 200 },
          ),
          "400": badRequest,
          "500": serverError,
        },
      },
      post: {
        tags: ["Publicaciones"],
        summary: "Crear publicación",
        description:
          "Requiere autenticación. El usuario autor se obtiene del JWT. Se requiere texto o una URL de imagen.",
        operationId: "createPost",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("CreatePostRequest", {
          text: "Descripción de la publicación",
          image: "https://example.com/imagen.jpg",
        }),
        responses: {
          "201": response(
            "Publicación creada.",
            postBody,
            {
              body: {
                post: {
                  id: "1",
                  user_id: "123",
                  title: "Mi primera publicación",
                  text: "Descripción de la publicación",
                  image: "https://example.com/imagen.jpg",
                  status: false,
                  created_at: "2026-11-18T20:00:00.000Z",
                  likes_count: 0,
                  author_name: "Ana Pérez",
                  followers_count: 0,
                  following_count: 0,
                  liked_by_me: false,
                  is_following: false,
                },
              },
              message: "Publicación creada correctamente.",
              status: 201,
            },
          ),
          "400": badRequest,
          "401": unauthorized,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/posts/{id}/like": {
      parameters: [idParameter],
      post: {
        tags: ["Publicaciones"],
        summary: "Alternar me gusta",
        description:
          "Requiere Bearer. Inserta o elimina el like y ajusta likes_count en una transacción.",
        operationId: "togglePostLike",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Estado del like actualizado.",
            {
              type: "object",
              required: ["liked", "post"],
              properties: { liked: { type: "boolean" }, post: ref("Post") },
            },
            { body: { liked: true, post: { id: "1", user_id: "12", title: "Mi publicación", text: "Descripción", image: "", status: false, created_at: "2026-11-18T20:00:00.000Z", likes_count: 1, author_name: "Ana Pérez", followers_count: 0, following_count: 0, liked_by_me: true, is_following: false } }, message: "Me gusta agregado correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/posts/{id}/comments": {
      parameters: [idParameter],
      get: {
        tags: ["Publicaciones"],
        summary: "Listar comentarios de una publicación",
        operationId: "listPostComments",
        security: [{ bearerAuth: [] }, {}],
        responses: {
          "200": response(
            "Comentarios listados.",
            {
              type: "object",
              required: ["comments"],
              properties: { comments: { type: "array", items: ref("Comment") } },
            },
            { body: { comments: [] }, message: "Comentarios listados correctamente.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "500": serverError,
        },
      },
      post: {
        tags: ["Publicaciones"],
        summary: "Crear comentario en una publicación",
        description:
          "Requiere Bearer. Inserta el comentario e incrementa comments_count en una transacción.",
        operationId: "createPostComment",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("CreateCommentRequest", {
          content: "Excelente análisis y ejecución.",
        }),
        responses: {
          "201": response(
            "Comentario creado.",
            {
              type: "object",
              required: ["comment", "comments_count", "post"],
              properties: {
                comment: ref("Comment"),
                comments_count: { type: "integer", minimum: 0 },
                post: ref("Post"),
              },
            },
          ),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/posts/{id}/comments/{commentId}": {
      parameters: [
        idParameter,
        {
          name: "commentId",
          in: "path",
          required: true,
          description: "ID decimal del comentario.",
          schema: { type: "string", pattern: "^[1-9][0-9]{0,18}$" },
        },
      ],
      delete: {
        tags: ["Publicaciones"],
        summary: "Eliminar comentario",
        description:
          "Permite al autor del comentario o de la publicación eliminarlo y decrementar comments_count en una transacción.",
        operationId: "deletePostComment",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Comentario eliminado.",
            {
              type: "object",
              required: ["comment", "comments_count", "post"],
              properties: {
                comment: ref("Comment"),
                comments_count: { type: "integer", minimum: 0 },
                post: ref("Post"),
              },
            },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/posts/{id}": {
      parameters: [idParameter],
      get: {
        tags: ["Publicaciones"],
        summary: "Consultar publicación",
        operationId: "getPost",
        security: [{ bearerAuth: [] }, {}],
        responses: {
          "200": response(
            "Publicación encontrada.",
            postBody,
            { body: { post: { id: "1", user_id: "12", title: "Mi primera publicación", text: "Descripción", image: "https://example.com/imagen.jpg", status: false, created_at: "2026-11-18T20:00:00.000Z", likes_count: 0, author_name: "Ana Pérez", followers_count: 0, following_count: 0, liked_by_me: false, is_following: false } }, message: "Publicación encontrada.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "500": serverError,
        },
      },
      delete: {
        tags: ["Publicaciones"],
        summary: "Eliminar publicación propia",
        description: "Solo el usuario autor puede eliminar la publicación.",
        operationId: "deletePost",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Publicación eliminada.",
            postBody,
            { body: { post: { id: "1", user_id: "12", title: "Mi publicación", text: "Descripción", image: "https://example.com/imagen.jpg", status: false, created_at: "2026-11-18T20:00:00.000Z", likes_count: 0 } }, message: "Publicación eliminada correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/bots": {
      get: {
        tags: ["Bots"],
        summary: "Listar bots",
        description: "Lista únicamente los bots disponibles; los eliminados se excluyen.",
        operationId: "listBots",
        responses: {
          "200": response(
            "Bots listados.",
            { type: "object", required: ["bots"], properties: { bots: { type: "array", items: ref("Bot") } } },
            { body: { bots: [] }, message: "Herramientas listadas correctamente.", status: 200 },
          ),
          "500": serverError,
        },
      },
      post: {
        tags: ["Bots"],
        summary: "Crear bot",
        description: "Requiere token Bearer y permisos de administrador (`ADMINS`).",
        operationId: "createBot",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("BotRequest", {
          nombre: "Bot de ejemplo",
          profit_factor: 2.5,
          win_rate: 72.5,
          profit_1_year: 4200,
          drawdown: 800,
          imagen: "https://example.com/bot.jpg",
          descripcion: "Descripción del bot.",
          bot_config: botConfigExample,
        }),
        responses: {
          "201": response(
            "Bot creado.",
            botBody,
            { body: { bot: { id: "1", nombre: "Bot de ejemplo", profit_factor: 2.5, win_rate: 72.5, profit_1_year: 4200, drawdown: 800, imagen: "https://example.com/bot.jpg", descripcion: "Descripción del bot.", bot_config: botConfigExample, deleted: false, created_at: "2026-11-18T20:00:00.000Z", updated_at: "2026-11-18T20:00:00.000Z" } }, message: "Herramienta creada correctamente.", status: 201 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/bots/admin": {
      get: {
        tags: ["Bots"],
        summary: "Listar bots disponibles y eliminados",
        description: "Requiere token Bearer y permisos de administrador (`ADMINS`).",
        operationId: "listAllBotsForAdmin",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Todos los bots listados.",
            { type: "object", required: ["bots"], properties: { bots: { type: "array", items: ref("Bot") } } },
            { body: { bots: [] }, message: "Todos los bots listados correctamente.", status: 200 },
          ),
          "401": unauthorized,
          "403": forbidden,
          "500": serverError,
        },
      },
    },
    "/bots/{id}/download": {
      parameters: [idParameter],
      get: {
        tags: ["Bots"],
        summary: "Descargar código del bot",
        description:
          "Requiere autenticación y una membresía activa con acceso al bot (los administradores también pueden descargarlo).",
        operationId: "downloadBotCode",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description: "Archivo NinjaScript del bot.",
            content: {
              "application/octet-stream": {
                schema: { type: "string", format: "binary" },
              },
            },
          },
          "401": unauthorized,
          "403": forbidden,
          "404": response(
            "El archivo del bot no está disponible.",
            emptyBody,
            errorExample(
              404,
              "El archivo de este bot no está disponible. Por favor, contacta con el administrador.",
            ),
          ),
          "500": serverError,
        },
      },
      post: {
        tags: ["Bots"],
        summary: "Subir o reemplazar código del bot",
        description:
          "Requiere token Bearer y permisos de administrador. Guarda archivos .cs de hasta 5 MB en el servidor y registra la URL en la tabla de bots.",
        operationId: "uploadBotCode",
        security: [{ bearerAuth: [] }],
        requestBody: botCodeUploadRequest,
        responses: {
          "200": response(
            "Código del bot guardado.",
            botBody,
            {
              body: {
                bot: {
                  id: "1",
                  nombre: "Bot de ejemplo",
                  profit_factor: 2.5,
                  win_rate: 72.5,
                  profit_1_year: 4200,
                  drawdown: 800,
                  imagen: "https://example.com/bot.jpg",
                  descripcion: "Descripción del bot.",
                  bot_config: botConfigExample,
                  download_url: "/bots/1/download",
                  deleted: false,
                  created_at: "2026-11-18T20:00:00.000Z",
                  updated_at: "2026-11-18T20:00:00.000Z",
                },
              },
              message: "Archivo de código del bot guardado correctamente.",
              status: 200,
            },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
    },
    "/bots/{id}": {
      parameters: [idParameter],
      get: {
        tags: ["Bots"],
        summary: "Consultar bot",
        operationId: "getBot",
        responses: {
          "200": response(
            "Bot encontrado.",
            botBody,
            { body: { bot: { id: "1", nombre: "Bot de ejemplo", profit_factor: 2.5, win_rate: 72.5, profit_1_year: 4200, drawdown: 800, imagen: "https://example.com/bot.jpg", descripcion: "Descripción del bot.", bot_config: botConfigExample, deleted: false, created_at: "2026-11-18T20:00:00.000Z", updated_at: "2026-11-18T20:00:00.000Z" } }, message: "Herramienta encontrada.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "500": serverError,
        },
      },
      put: {
        tags: ["Bots"],
        summary: "Reemplazar datos de un bot",
        description: "Reemplaza todos sus campos. Requiere Bearer y permisos de administrador.",
        operationId: "replaceBot",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("BotRequest", {
          nombre: "Bot de ejemplo",
          profit_factor: 2.5,
          win_rate: 72.5,
          profit_1_year: 4200,
          drawdown: 800,
          imagen: "https://example.com/bot.jpg",
          descripcion: "Descripción del bot.",
          bot_config: botConfigExample,
        }),
        responses: {
          "200": response(
            "Bot actualizado.",
            botBody,
            { body: { bot: { id: "1", nombre: "Bot de ejemplo", profit_factor: 2.5, win_rate: 72.5, profit_1_year: 4200, drawdown: 800, imagen: "https://example.com/bot.jpg", descripcion: "Descripción del bot.", bot_config: botConfigExample, deleted: false, created_at: "2026-11-18T20:00:00.000Z", updated_at: "2026-11-18T20:00:00.000Z" } }, message: "Herramienta actualizada correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "413": requestTooLarge,
          "500": serverError,
        },
      },
      delete: {
        tags: ["Bots"],
        summary: "Mover bot a eliminados",
        description: "Marca el bot con `deleted: true` sin eliminar el registro. Requiere Bearer y permisos de administrador.",
        operationId: "deleteBot",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Bot movido a eliminados.",
            botBody,
            { body: { bot: { id: "1", nombre: "Bot de ejemplo", profit_factor: 2.5, win_rate: 72.5, profit_1_year: 4200, drawdown: 800, imagen: "https://example.com/bot.jpg", descripcion: "Descripción del bot.", bot_config: botConfigExample, deleted: true, created_at: "2026-11-18T20:00:00.000Z", updated_at: "2026-11-18T20:00:00.000Z" } }, message: "Bot movido a eliminados correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/bots/{id}/restore": {
      parameters: [idParameter],
      patch: {
        tags: ["Bots"],
        summary: "Restaurar bot eliminado",
        description: "Marca el bot con `deleted: false` y lo vuelve a publicar. Requiere Bearer y permisos de administrador.",
        operationId: "restoreBot",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response(
            "Bot restaurado.",
            botBody,
            { body: { bot: { id: "1", nombre: "Bot de ejemplo", profit_factor: 2.5, win_rate: 72.5, profit_1_year: 4200, drawdown: 800, imagen: "https://example.com/bot.jpg", descripcion: "Descripción del bot.", bot_config: botConfigExample, deleted: false, created_at: "2026-11-18T20:00:00.000Z", updated_at: "2026-11-18T20:00:00.000Z" } }, message: "Bot restaurado correctamente.", status: 200 },
          ),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/botRequest/availableBots": {
      get: {
        tags: ["Bots"],
        summary: "Listar bots disponibles para NinjaTrader",
        description:
          "Devuelve los bots activos (no eliminados) con su ID, nombre y descripción. No requiere autenticación; el acceso a cada bot se valida al iniciar sesión.",
        operationId: "listAvailableNinjaTraderBots",
        responses: {
          "200": response(
            "Bots disponibles listados.",
            {
              type: "object",
              required: ["bots"],
              properties: {
                bots: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["id", "Name", "Description"],
                    properties: {
                      id: { type: "string" },
                      Name: { type: "string" },
                      Description: { type: "string" },
                    },
                  },
                },
              },
            },
            {
              body: {
                bots: [
                  {
                    id: "24",
                    Name: "FibMTFBotV2",
                    Description:
                      "Fibonacci 0.758/0.886 multitemporal con reglas de fondeo.",
                  },
                ],
              },
              message: "Bots disponibles listados correctamente.",
              status: 200,
            },
          ),
          "500": serverError,
        },
      },
    },
    "/botRequest/botLogin": {
      post: {
        tags: ["Bots"],
        summary: "Iniciar sesión de NinjaTrader 8",
        description:
          "Valida el correo y la contraseña, y solo emite un token si el usuario tiene una membresía vigente con acceso habilitado para el bot solicitado. Los planes de bots específicos solo permiten los IDs configurados. El token vence como máximo al vencimiento de la membresía.",
        operationId: "ninjaTraderBotLogin",
        requestBody: jsonRequest("NinjaTraderBotLoginRequest", {
          email: "cliente@example.com",
          password: "contraseña",
          botId: "24",
        }),
        responses: {
          "200": response(
            "Credenciales y acceso a la membresía validados.",
            ref("NinjaTraderBotLoginResponse"),
            {
              body: {
                login: true,
                token: "JWT_TOKEN",
                bot: {
                  id: "24",
                  Name: "FibMTFBotV2",
                  Description: "Bot de ejemplo",
                  EntriesPerDirection: 1,
                  IsExitOnSessionCloseStrategy: true,
                  IsFillLimitOnTouch: false,
                  TraceOrders: false,
                  IsInstantiatedOnEachOptimizationIteration: true,
                  BarsRequiredToTrade: 20,
                  ExitOnSessionCloseSeconds: 30,
                  ...botConfigExample,
                },
                membership: {
                  id: "17",
                  expiresAt: "2027-01-01T00:00:00.000Z",
                },
              },
              message: "Inicio de sesión de NinjaTrader exitoso.",
              status: 200,
            },
          ),
          "400": response(
            "Faltan datos válidos para iniciar sesión.",
            { type: "object", properties: { login: { type: "boolean", enum: [false] } } },
            errorExample(400, "Debes enviar un correo, contraseña e ID de bot válidos."),
          ),
          "401": response(
            "Correo o contraseña incorrectos.",
            { type: "object", properties: { login: { type: "boolean", enum: [false] } } },
            errorExample(401, "Correo o contraseña incorrectos."),
          ),
          "403": response(
            "La membresía venció o no se pudo validar el acceso; el mensaje indica el siguiente paso.",
            { type: "object", properties: { login: { type: "boolean", enum: [false] } } },
            errorExample(
              403,
              "No se pudo validar el acceso a este bot. Debes comunicarte con un administrador.",
            ),
          ),
          "404": response(
            "El bot no existe o está eliminado.",
            { type: "object", properties: { login: { type: "boolean", enum: [false] } } },
            errorExample(
              404,
              "No se pudo validar el bot solicitado. Debes comunicarte con un administrador.",
            ),
          ),
          "500": serverError,
        },
      },
    },
    "/images": {
      post: {
        tags: ["Imágenes"],
        summary: "Subir imagen",
        description:
          "Guarda la imagen en el servidor. El ID es el hash SHA-256 de su contenido y el nombre del archivo incluye ese hash.",
        operationId: "uploadImage",
        requestBody: imageUploadRequest,
        responses: {
          "201": response(
            "Imagen guardada.",
            imageBody,
            { body: { id: "a".repeat(64), name: `${"a".repeat(64)}.png` }, message: "Imagen guardada correctamente.", status: 201 },
          ),
          "400": badRequest,
          "413": response("La imagen supera el tamaño permitido.", emptyBody, errorExample(413, "La solicitud es demasiado grande.")),
          "500": serverError,
        },
      },
    },
    "/images/{id}": {
      parameters: [imageIdParameter],
      put: {
        tags: ["Imágenes"],
        summary: "Reemplazar imagen",
        description:
          "Carga una imagen nueva, guarda su archivo con su nuevo hash y elimina el archivo anterior asociado al ID de la ruta.",
        operationId: "replaceImage",
        requestBody: imageUploadRequest,
        responses: {
          "200": response(
            "Imagen reemplazada.",
            imageBody,
            { body: { id: "b".repeat(64), name: `${"b".repeat(64)}.png` }, message: "Imagen reemplazada correctamente.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "413": response("La imagen supera el tamaño permitido.", emptyBody, errorExample(413, "La solicitud es demasiado grande.")),
          "500": serverError,
        },
      },
      delete: {
        tags: ["Imágenes"],
        summary: "Eliminar imagen",
        operationId: "deleteImage",
        responses: {
          "200": response(
            "Imagen eliminada.",
            imageBody,
            { body: { id: "a".repeat(64), name: `${"a".repeat(64)}.png` }, message: "Imagen eliminada correctamente.", status: 200 },
          ),
          "400": badRequest,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/payments": {
      get: {
        tags: ["Pagos"],
        summary: "Listar pagos del usuario autenticado",
        operationId: "listMyPayments",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response("Pagos del usuario.", {
            type: "object",
            required: ["payments"],
            properties: { payments: { type: "array", items: ref("Payment") } },
          }),
          "401": unauthorized,
          "500": serverError,
        },
      },
      post: {
        tags: ["Pagos"],
        summary: "Registrar una solicitud de pago de membresía",
        description:
          "El usuario se obtiene del Bearer token y el monto y los datos del plan se consultan en el servidor. Binance y Zelle requieren referencia e imagen previamente cargada en /images. Todas las solicitudes quedan PENDING_REVIEW; Stripe no inicia un cargo.",
        operationId: "createPayment",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("PaymentRequest", {
          planId: "12",
          method: "BINANCE",
          reference: "TRANSFER-12345",
          proofImageId: "a".repeat(64),
        }),
        responses: {
          "201": response("Solicitud de pago registrada.", {
            type: "object",
            required: ["payment"],
            properties: { payment: ref("Payment") },
          }),
          "400": badRequest,
          "401": unauthorized,
          "404": notFound,
          "409": response("El plan no está disponible.", emptyBody),
          "500": serverError,
        },
      },
    },
    "/payments/pending": {
      get: {
        tags: ["Pagos"],
        summary: "Listar solicitudes de pago pendientes",
        operationId: "listPendingPayments",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response("Pagos pendientes para revisión administrativa.", {
            type: "object",
            required: ["payments"],
            properties: { payments: { type: "array", items: ref("Payment") } },
          }),
          "401": unauthorized,
          "403": forbidden,
          "500": serverError,
        },
      },
    },
    "/payments/{id}/assign-license": {
      post: {
        tags: ["Pagos"],
        summary: "Aprobar pago y asignar licencia",
        description:
          "Requiere administrador. Actualiza el pago dentro de una transacción. Si el cliente ya tiene una membresía vigente del mismo plan, suma la duración comprada a su vencimiento; de lo contrario crea una licencia. Stripe no es asignable mientras no exista confirmación de un cobro real.",
        operationId: "assignPaymentLicense",
        security: [{ bearerAuth: [] }],
        parameters: [idParameter],
        responses: {
          "200": response("Pago aprobado y membresía asignada o extendida.", {
            type: "object",
            required: ["payment", "subscription", "action"],
            properties: {
              payment: ref("Payment"),
              subscription: ref("Subscription"),
              action: {
                type: "string",
                enum: ["created", "extended", "already_processed"],
              },
            },
          }),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "409": response("El pago no puede aprobarse.", emptyBody),
          "500": serverError,
        },
      },
    },
    "/subscription-plans": {
      get: {
        tags: ["Planes de Membresía"],
        summary: "Listar planes de membresía",
        operationId: "listSubscriptionPlans",
        responses: {
          "200": response("Planes listados.", {
            type: "object",
            required: ["plans"],
            properties: {
              plans: { type: "array", items: ref("SubscriptionPlan") },
            },
          }),
          "500": serverError,
        },
      },
      post: {
        tags: ["Planes de Membresía"],
        summary: "Crear nuevo plan de membresía (Solo Administrador)",
        operationId: "createSubscriptionPlan",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("SubscriptionPlanRequest"),
        responses: {
          "201": response("Plan creado.", {
            type: "object",
            required: ["plan"],
            properties: { plan: ref("SubscriptionPlan") },
          }),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "500": serverError,
        },
      },
    },
    "/subscription-plans/{id}": {
      get: {
        tags: ["Planes de Membresía"],
        summary: "Obtener plan de membresía por ID o código",
        operationId: "getSubscriptionPlanById",
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": response("Plan encontrado.", {
            type: "object",
            required: ["plan"],
            properties: { plan: ref("SubscriptionPlan") },
          }),
          "404": notFound,
          "500": serverError,
        },
      },
      put: {
        tags: ["Planes de Membresía"],
        summary: "Actualizar plan de membresía (Solo Administrador)",
        operationId: "updateSubscriptionPlan",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: jsonRequest("SubscriptionPlanRequest"),
        responses: {
          "200": response("Plan actualizado.", {
            type: "object",
            required: ["plan"],
            properties: { plan: ref("SubscriptionPlan") },
          }),
          "400": badRequest,
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
      delete: {
        tags: ["Planes de Membresía"],
        summary: "Eliminar plan de membresía (Solo Administrador)",
        operationId: "deleteSubscriptionPlan",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": response("Plan eliminado.", {
            type: "object",
            required: ["plan"],
            properties: { plan: ref("SubscriptionPlan") },
          }),
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
    "/subscriptions": {
      get: {
        tags: ["Suscripciones"],
        summary: "Listar suscripciones y licencias de clientes",
        description:
          "Requiere autenticación. Los clientes solo reciben sus propias licencias; los administradores reciben todas.",
        operationId: "listSubscriptions",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response("Suscripciones listadas.", {
            type: "object",
            required: ["subscriptions"],
            properties: {
              subscriptions: { type: "array", items: ref("Subscription") },
            },
          }),
          "401": unauthorized,
          "500": serverError,
        },
      },
      post: {
        tags: ["Suscripciones"],
        summary: "Crear suscripción de membresía",
        operationId: "createSubscription",
        security: [{ bearerAuth: [] }],
        requestBody: jsonRequest("SubscriptionRequest"),
        responses: {
          "201": response("Suscripción creada.", {
            type: "object",
            required: ["subscription"],
            properties: { subscription: ref("Subscription") },
          }),
          "401": unauthorized,
          "500": serverError,
        },
      },
    },
    "/subscriptions/{id}": {
      put: {
        tags: ["Suscripciones"],
        summary: "Actualizar suscripción o vincular Machine ID",
        operationId: "updateSubscription",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: jsonRequest("SubscriptionRequest"),
        responses: {
          "200": response("Suscripción actualizada.", {
            type: "object",
            required: ["subscription"],
            properties: { subscription: ref("Subscription") },
          }),
          "401": unauthorized,
          "404": notFound,
          "500": serverError,
        },
      },
      delete: {
        tags: ["Suscripciones"],
        summary: "Eliminar suscripción (Solo Administrador)",
        operationId: "deleteSubscription",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": response("Suscripción eliminada.", {
            type: "object",
            required: ["subscription"],
            properties: { subscription: ref("Subscription") },
          }),
          "401": unauthorized,
          "403": forbidden,
          "404": notFound,
          "500": serverError,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      User: {
        type: "object",
        required: [
          "id",
          "nombreCompleto",
          "direccion",
          "telefono",
          "whatsapp",
          "correoElectronico",
          "urlDocumentoIdentidad",
          "urlReciboServicio",
          "urlContratoDisclaimer",
          "urlComprobanteAceptacion",
          "fechaCreacion",
          "fechaActualizacion",
          "estado",
        ],
        properties: {
          id: { type: "string", example: "12" },
          nombreCompleto: { type: "string", maxLength: 120 },
          direccion: { type: "string" },
          telefono: { type: "string", maxLength: 40 },
          whatsapp: { type: "string", maxLength: 40 },
          correoElectronico: { type: "string", format: "email", maxLength: 320 },
          urlDocumentoIdentidad: { type: "string" },
          urlReciboServicio: { type: "string" },
          urlContratoDisclaimer: { type: "string" },
          urlComprobanteAceptacion: { type: "string" },
          fechaCreacion: { type: "string", format: "date-time" },
          fechaActualizacion: { type: "string", format: "date-time" },
          estado: { type: "string" },
        },
      },
      RegistrationRequest: {
        type: "object",
        required: ["password"],
        allOf: [
          {
            anyOf: [
              { required: ["nombreCompleto"] },
              { required: ["name"] },
              { required: ["full_name"] },
            ],
          },
          {
            anyOf: [
              { required: ["correoElectronico"] },
              { required: ["email"] },
            ],
          },
        ],
        properties: {
          nombreCompleto: { type: "string", maxLength: 120 },
          name: { type: "string", maxLength: 120, description: "Alias aceptado para nombreCompleto." },
          full_name: { type: "string", maxLength: 120, description: "Alias aceptado para nombreCompleto." },
          correoElectronico: { type: "string", format: "email", maxLength: 320 },
          email: { type: "string", format: "email", maxLength: 320, description: "Alias aceptado para correoElectronico." },
          password: { type: "string", minLength: 8, maxLength: 72, description: "Entre 8 y 72 bytes UTF-8." },
          direccion: { type: "string" },
          telefono: { type: "string", maxLength: 40, description: "Número internacional con código de país." },
          whatsapp: { type: "string", maxLength: 40, description: "Número internacional con código de país." },
          urlDocumentoIdentidad: { type: "string" },
          urlReciboServicio: { type: "string" },
          urlContratoDisclaimer: { type: "string" },
          urlComprobanteAceptacion: { type: "string" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["password"],
        anyOf: [
          { required: ["correoElectronico"] },
          { required: ["email"] },
        ],
        properties: {
          correoElectronico: { type: "string", format: "email" },
          email: { type: "string", format: "email", description: "Alias aceptado para correoElectronico." },
          password: { type: "string", maxLength: 72 },
        },
      },
      EmailRequest: {
        type: "object",
        anyOf: [
          { required: ["correoElectronico"] },
          { required: ["email"] },
        ],
        properties: {
          correoElectronico: { type: "string", format: "email" },
          email: { type: "string", format: "email", description: "Alias aceptado para correoElectronico." },
        },
      },
      ResetPasswordRequest: {
        type: "object",
        required: ["token", "password"],
        properties: {
          token: { type: "string" },
          password: { type: "string", minLength: 8, maxLength: 72, description: "Entre 8 y 72 bytes UTF-8." },
        },
      },
      SocialUserProfile: {
        type: "object",
        required: [
          "id",
          "username",
          "bio",
          "followers_count",
          "following_count",
          "posts_count",
          "created_at",
          "is_following",
          "is_me",
        ],
        properties: {
          id: { type: "string" },
          username: { type: "string" },
          full_name: { type: "string" },
          avatar_url: { type: "string", nullable: true },
          bio: { type: "string" },
          followers_count: { type: "integer", minimum: 0 },
          following_count: { type: "integer", minimum: 0 },
          posts_count: { type: "integer", minimum: 0 },
          created_at: { type: "string", format: "date-time" },
          is_following: { type: "boolean" },
          is_me: { type: "boolean" },
        },
      },
      Post: {
        type: "object",
        required: ["id", "user_id", "title", "text", "image", "status", "created_at", "likes_count", "comments_count"],
        properties: {
          id: { type: "string" },
          user_id: { type: "string" },
          title: { type: "string", maxLength: 200 },
          text: { type: "string" },
          image: { type: "string", description: "URL HTTP(S) o cadena vacía." },
          status: { type: "boolean" },
          created_at: { type: "string", format: "date-time" },
          likes_count: { type: "integer", minimum: 0 },
          comments_count: { type: "integer", minimum: 0 },
          author_name: { type: "string" },
          followers_count: { type: "integer", minimum: 0 },
          following_count: { type: "integer", minimum: 0 },
          liked_by_me: { type: "boolean" },
          is_following: { type: "boolean" },
        },
      },
      Comment: {
        type: "object",
        required: ["id", "post_id", "user_id", "content", "created_at", "username"],
        properties: {
          id: { type: "string" },
          post_id: { type: "string" },
          user_id: { type: "string" },
          content: { type: "string", maxLength: 2000 },
          created_at: { type: "string", format: "date-time" },
          author_name: { type: "string" },
          username: { type: "string" },
          avatar_url: { type: "string", nullable: true },
        },
      },
      CreateCommentRequest: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string", minLength: 1, maxLength: 2000 },
        },
      },
      CreatePostRequest: {
        type: "object",
        anyOf: [{ required: ["text"] }, { required: ["image"] }],
        properties: {
          title: { type: "string", maxLength: 200 },
          text: { type: "string", maxLength: 5000 },
          image: { type: "string", format: "uri", description: "URL HTTP o HTTPS." },
        },
      },
      Bot: {
        type: "object",
        required: [
          "id",
          "nombre",
          "profit_factor",
          "win_rate",
          "profit_1_year",
          "drawdown",
          "imagen",
          "descripcion",
          "bot_config",
          "deleted",
          "created_at",
          "updated_at",
        ],
        properties: {
          id: { type: "string" },
          nombre: { type: "string", maxLength: 200 },
          profit_factor: { type: "number", minimum: 0 },
          win_rate: { type: "number", minimum: 0, maximum: 100 },
          profit_1_year: { type: "number" },
          drawdown: { type: "number", minimum: 0 },
          imagen: { type: "string", maxLength: 2048 },
          descripcion: { type: "string" },
          bot_config: { $ref: "#/components/schemas/BotConfig" },
          download_url: { type: "string", nullable: true },
          deleted: { type: "boolean" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },
      NinjaTraderBotLoginRequest: {
        type: "object",
        additionalProperties: false,
        required: ["email", "password", "botId"],
        properties: {
          email: { type: "string", format: "email" },
          password: { type: "string", format: "password" },
          botId: { type: "string", pattern: "^[1-9][0-9]{0,18}$" },
        },
      },
      NinjaTraderBotLoginResponse: {
        type: "object",
        required: ["login", "token", "bot", "membership"],
        properties: {
          login: { type: "boolean", enum: [true] },
          token: { type: "string" },
          bot: {
            type: "object",
            required: [
              "id",
              "Name",
              "Description",
              "EntriesPerDirection",
              "IsExitOnSessionCloseStrategy",
              "IsFillLimitOnTouch",
              "TraceOrders",
              "IsInstantiatedOnEachOptimizationIteration",
              "BarsRequiredToTrade",
              "ExitOnSessionCloseSeconds",
              "FibLevel1",
              "FibLevel2",
              "StopOffsetPoints",
              "RatioRB",
              "ProfitTargetUSD",
              "MaxRiskUSD",
              "MaxContracts",
              "MaxTotalContracts",
              "MaxAddsPerGroup",
              "MaxGroupsPerDay",
              "StructLookback1H",
              "SwingLookback15m",
              "MinSwingTicks",
              "EmaFast1mPeriod",
              "EmaSlow1mPeriod",
              "StartTimeCT",
              "NoNewGroupsTimeCT",
              "CancelPendingTimeCT",
              "FlattenTimeCT",
              "NoTradeStartCT",
              "NoTradeEndCT",
              "DrawSwingLines",
              "DrawTradeLines",
              "DrawTrendLabel",
              "StopGroupsAfterLoss",
            ],
            properties: {
              id: { type: "string" },
              Name: { type: "string" },
              Description: { type: "string" },
              EntriesPerDirection: { type: "integer" },
              IsExitOnSessionCloseStrategy: { type: "boolean" },
              IsFillLimitOnTouch: { type: "boolean" },
              TraceOrders: { type: "boolean" },
              IsInstantiatedOnEachOptimizationIteration: { type: "boolean" },
              BarsRequiredToTrade: { type: "integer" },
              ExitOnSessionCloseSeconds: { type: "integer" },
              FibLevel1: { type: "number" },
              FibLevel2: { type: "number" },
              StopOffsetPoints: { type: "number" },
              RatioRB: { type: "number" },
              ProfitTargetUSD: { type: "number" },
              MaxRiskUSD: { type: "number" },
              MaxContracts: { type: "integer" },
              MaxTotalContracts: { type: "integer" },
              MaxAddsPerGroup: { type: "integer" },
              MaxGroupsPerDay: { type: "integer" },
              StructLookback1H: { type: "integer" },
              SwingLookback15m: { type: "integer" },
              MinSwingTicks: { type: "integer" },
              EmaFast1mPeriod: { type: "integer" },
              EmaSlow1mPeriod: { type: "integer" },
              StartTimeCT: { type: "integer" },
              NoNewGroupsTimeCT: { type: "integer" },
              CancelPendingTimeCT: { type: "integer" },
              FlattenTimeCT: { type: "integer" },
              NoTradeStartCT: { type: "integer" },
              NoTradeEndCT: { type: "integer" },
              DrawSwingLines: { type: "boolean" },
              DrawTradeLines: { type: "boolean" },
              DrawTrendLabel: { type: "boolean" },
              StopGroupsAfterLoss: { type: "boolean" },
            },
          },
          membership: {
            type: "object",
            required: ["id", "expiresAt"],
            properties: {
              id: { type: "string" },
              expiresAt: { type: "string", format: "date-time" },
            },
          },
        },
      },
      BotRequest: {
        type: "object",
        required: [
          "nombre",
          "profit_factor",
          "win_rate",
          "profit_1_year",
          "drawdown",
          "imagen",
          "descripcion",
          "bot_config",
        ],
        properties: {
          nombre: { type: "string", minLength: 1, maxLength: 200 },
          profit_factor: { type: "number", minimum: 0 },
          win_rate: { type: "number", minimum: 0, maximum: 100 },
          profit_1_year: { type: "number" },
          drawdown: { type: "number", minimum: 0 },
          imagen: { type: "string", minLength: 1, maxLength: 2048 },
          descripcion: { type: "string", minLength: 1 },
          bot_config: { $ref: "#/components/schemas/BotConfig" },
        },
      },
      BotConfig: {
        type: "object",
        additionalProperties: false,
        required: [
          "FibLevel1",
          "FibLevel2",
          "StopOffsetPoints",
          "RatioRB",
          "ProfitTargetUSD",
          "MaxRiskUSD",
          "MaxContracts",
          "MaxTotalContracts",
          "MaxAddsPerGroup",
          "MaxGroupsPerDay",
          "StructLookback1H",
          "SwingLookback15m",
          "MinSwingTicks",
          "EmaFast1mPeriod",
          "EmaSlow1mPeriod",
          "StartTimeCT",
          "NoNewGroupsTimeCT",
          "CancelPendingTimeCT",
          "FlattenTimeCT",
          "NoTradeStartCT",
          "NoTradeEndCT",
          "DrawSwingLines",
          "DrawTradeLines",
          "DrawTrendLabel",
          "StopGroupsAfterLoss",
        ],
        properties: {
          FibLevel1: { type: "number", default: 0.758 },
          FibLevel2: { type: "number", default: 0.886 },
          StopOffsetPoints: { type: "number", default: 2 },
          RatioRB: { type: "number", default: 1.4 },
          ProfitTargetUSD: { type: "number", default: 200 },
          MaxRiskUSD: { type: "number", default: 100 },
          MaxContracts: { type: "number", default: 50 },
          MaxTotalContracts: { type: "number", default: 50 },
          MaxAddsPerGroup: { type: "number", default: 1 },
          MaxGroupsPerDay: { type: "number", default: 2 },
          StructLookback1H: { type: "number", default: 10 },
          SwingLookback15m: { type: "number", default: 20 },
          MinSwingTicks: { type: "number", default: 16 },
          EmaFast1mPeriod: { type: "number", default: 9 },
          EmaSlow1mPeriod: { type: "number", default: 21 },
          StartTimeCT: { type: "number", default: 0 },
          NoNewGroupsTimeCT: { type: "number", default: 2359 },
          CancelPendingTimeCT: { type: "number", default: 2359 },
          FlattenTimeCT: { type: "number", default: 1300 },
          NoTradeStartCT: { type: "number", default: 1300 },
          NoTradeEndCT: { type: "number", default: 1600 },
          DrawSwingLines: { type: "boolean", default: true },
          DrawTradeLines: { type: "boolean", default: true },
          DrawTrendLabel: { type: "boolean", default: true },
          StopGroupsAfterLoss: { type: "boolean", default: true },
        },
      },
      SubscriptionPlan: {
        type: "object",
        required: [
          "id",
          "code",
          "name",
          "description",
          "priceUsd",
          "currency",
          "billingCycle",
          "durationDays",
          "isActive",
          "features",
          "botAccessEnabled",
          "botAccessType",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string" },
          code: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          priceUsd: { type: "number", minimum: 0 },
          currency: { type: "string" },
          billingCycle: { type: "string" },
          durationDays: { type: "integer", minimum: 1 },
          badgeText: { type: "string" },
          isPopular: { type: "boolean" },
          isActive: { type: "boolean" },
          features: { type: "array", items: { type: "string" } },
          botAccessEnabled: { type: "boolean" },
          botAccessType: { type: "string" },
          allowedBotIds: { type: "array", items: { type: "string" } },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      SubscriptionPlanRequest: {
        type: "object",
        required: ["name", "priceUsd"],
        properties: {
          code: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          priceUsd: { type: "number", minimum: 0 },
          currency: { type: "string" },
          billingCycle: { type: "string" },
          durationDays: { type: "integer", minimum: 1 },
          badgeText: { type: "string" },
          isPopular: { type: "boolean" },
          isActive: { type: "boolean" },
          features: { type: "array", items: { type: "string" } },
          botAccessEnabled: { type: "boolean" },
          botAccessType: { type: "string" },
          allowedBotIds: { type: "array", items: { type: "string" } },
        },
      },
      Payment: {
        type: "object",
        required: [
          "id",
          "userId",
          "subscriptionPlanId",
          "method",
          "amount",
          "currency",
          "paymentFor",
          "description",
          "status",
          "subscriptionId",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string" },
          userId: { type: "string" },
          subscriptionPlanId: { type: "string", nullable: true },
          method: { type: "string", enum: ["BINANCE", "ZELLE", "STRIPE"] },
          amount: { type: "number", exclusiveMinimum: 0 },
          currency: { type: "string", example: "USD" },
          paymentFor: {
            type: "object",
            required: ["type", "id", "code", "name", "description"],
            properties: {
              type: { type: "string", enum: ["SUBSCRIPTION_PLAN"] },
              id: { type: "string" },
              code: { type: "string" },
              name: { type: "string" },
              description: { type: "string" },
              billingCycle: { type: "string" },
              durationDays: { type: "integer", minimum: 1 },
              botAccessEnabled: { type: "boolean" },
            },
          },
          description: { type: "string" },
          reference: { type: "string", nullable: true, maxLength: 120 },
          proofImageId: {
            type: "string",
            nullable: true,
            pattern: "^[a-f0-9]{64}$",
          },
          status: {
            type: "string",
            enum: ["PENDING_REVIEW", "APPROVED", "REJECTED"],
          },
          subscriptionId: { type: "string", nullable: true },
          clientName: { type: "string", nullable: true },
          email: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      PaymentRequest: {
        type: "object",
        required: ["planId", "method"],
        additionalProperties: false,
        properties: {
          planId: { type: "string", minLength: 1, maxLength: 100 },
          method: { type: "string", enum: ["BINANCE", "ZELLE", "STRIPE"] },
          reference: { type: "string", minLength: 3, maxLength: 120 },
          proofImageId: { type: "string", pattern: "^[a-f0-9]{64}$" },
        },
      },
      Subscription: {
        type: "object",
        required: [
          "id",
          "traderName",
          "email",
          "licenseKey",
          "planTier",
          "remoteEnabled",
          "expiresAt",
        ],
        properties: {
          id: { type: "string" },
          traderName: { type: "string" },
          email: { type: "string", format: "email" },
          ninjaAccountName: { type: "string" },
          licenseKey: { type: "string" },
          subscriptionPlanId: { type: "string", nullable: true },
          planTier: { type: "string" },
          subscriptionCycle: { type: "string" },
          remoteEnabled: { type: "boolean" },
          syncState: { type: "string" },
          connectionStatus: { type: "string" },
          boundMachineId: { type: "string", nullable: true },
          activeStrategyName: { type: "string" },
          instrument: { type: "string" },
          dailyPnlUsd: { type: "number" },
          lastHeartbeatAt: { type: "string", format: "date-time", nullable: true },
          lastLatencyMs: { type: "integer" },
          expiresAt: { type: "string", format: "date-time" },
          statusNote: { type: "string" },
        },
      },
      SubscriptionRequest: {
        type: "object",
        properties: {
          traderName: { type: "string" },
          email: { type: "string", format: "email" },
          ninjaAccountName: { type: "string" },
          licenseKey: { type: "string" },
          planTier: { type: "string" },
          subscriptionCycle: { type: "string" },
          remoteEnabled: { type: "boolean" },
          boundMachineId: { type: "string", nullable: true },
          activeStrategyName: { type: "string" },
          instrument: { type: "string" },
          expiresAt: { type: "string", format: "date-time" },
          statusNote: { type: "string" },
        },
      },
    },
  },
};

export default openApiDocument;

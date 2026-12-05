# Mala Junta 🍻

El juego multijugador para la despedida. Cada uno juega desde su celular: escanea el QR, pone su nombre y listo. Sin cuentas, sin contraseñas y sin instalar nada.

**Cinco juegos en una misma sala**, con un ranking que se comparte entre todos:

| Juego | Cómo se juega |
|---|---|
| ⚖️ **El Tribunal de Amigos** | Cada uno vota en secreto quién de la junta encaja con la pregunta. El más votado presenta su defensa y el grupo decide el veredicto: culpable, inocente o "que no declare sin abogado". |
| 🫠 **Elegí tu Desgracia** | Dos opciones horribles sobre el casamiento. Vota el novio y votan todos; suma el que pensó como él. |
| 💍 **El Último Día de Libertad** | Quiz sobre la historia del novio con la novia, en orden cronológico. El novio responde la verdad, los demás adivinan y él aprueba las respuestas que estén cerca. |
| 🕵️ **El Prontuario** | Cada uno escribe anécdotas anónimas con ayuda de un motor de inspiración. Después se revelan de a una y los demás adivinan quién la escribió. |
| 🎯 **Misiones Secretas** | Corren en paralelo toda la noche. Cada uno tiene 3 misiones privadas, otro amigo valida las que se cumplen, y hay un modo boliche con letra gigante. |

Hay **639 ítems de contenido curado** en español rioplatense, en `content/*.json`: 148 preguntas para el tribunal, 90 dilemas, 126 disparadores para el prontuario, 91 preguntas del quiz y 184 misiones, de las cuales 40 son exclusivas del novio. Hay tres niveles de intensidad: Tranqui, Picante y Sin filtro.

---

## 🚀 Publicarlo para que entren todos (10 minutos, gratis)

Se necesitan dos cosas: **Vercel**, que publica la página, y una **base Postgres gratis**, donde vive la partida.

1. **Pasá el código a `main`.** Vercel publica como sitio público la rama principal. Las ramas de preview piden login de Vercel, y eso no sirve para tus amigos.
2. Entrá a <https://vercel.com/new>, importá este repo y en **Root Directory** elegí `mala-junta`. Tocá **Deploy**.
3. En el proyecto de Vercel andá a **Storage → Create Database → Neon (Postgres)**, elegí el plan Free y conectalo al proyecto. Vercel agrega solo `DATABASE_URL` / `POSTGRES_URL`.
   - Con **Supabase**: Project Settings → Database → Connection string → *Transaction pooler* (puerto 6543). Pegalo en Vercel → Settings → Environment Variables como `DATABASE_URL`.
4. **Redeploy**, desde Deployments → ⋯ → Redeploy.
5. Abrí `https://TU-PROYECTO.vercel.app/api/health`. Tiene que decir `{"ok":true,"store":"postgres"}`.

Las tablas se crean solas en el primer uso. Si preferís crearlas a mano, el esquema está en `db/schema.sql`.

**Para jugar:** el anfitrión entra a la URL, toca *Crear sala* y carga su nombre y el del novio. Aparece un QR y un código de 4 letras. Los demás escanean, ponen su nombre y entran.

### Alternativa: un solo servidor, sin base de datos

En un host con **un solo proceso** que no se duerma (Railway, Fly.io, una VPS):

```bash
npm ci && npm run build && npm start   # PORT opcional
```

Sin `DATABASE_URL` usa memoria. Anda, pero si el proceso se reinicia se pierde la partida. Para la noche de la despedida conviene Postgres.

---

## Desarrollo

```bash
npm install
npm run dev               # http://localhost:3000 (store en memoria)
npm test                  # tests del motor (vitest)
npm run content:check     # QA del contenido: cantidades, duplicados, largo, frases prohibidas
npm run build && E2E_DATABASE_URL=postgres://... npm run e2e   # 11 celulares simulados con Playwright
```

## Arquitectura

- **Next.js 15 + TypeScript + Tailwind**, mobile-first y PWA (se puede agregar a la pantalla de inicio).
- **El servidor tiene la autoridad.** Toda la sala es un documento JSONB en `mj_rooms`. Cada acción corre en una transacción con `SELECT … FOR UPDATE`: los votos simultáneos se serializan y no se pisan. La lógica es pura y está testeada (`lib/engine.ts`).
- **Proyección por jugador** (`lib/view.ts`). Cada cliente recibe solo lo que puede ver: nunca ve votos ajenos antes del reveal, autores de confesiones, misiones de otros ni tokens. El autor de una confesión ve la misma pantalla de votación que el resto ("votá a cualquiera para disimular"), así que nadie lo detecta mirándole el celular.
- **Identidad sin cuentas.** Al entrar, el servidor genera un token aleatorio que queda en el celular. En la base se guarda solo su hash. Si alguien cambia de celular, entra con el mismo nombre y recupera su lugar, siempre que el otro celular esté desconectado.
- **Tiempo real con polling cada 1,2 s**, pensado para la mala señal del boliche. Los timers se resuelven en el servidor cuando llega cualquier request. Todas las acciones son idempotentes, así que reintentar no duplica votos.
- **Si el anfitrión desaparece** más de 60 segundos, otro jugador conectado toma el control automáticamente.
- **Puntaje:** las misiones valen 50% en el ranking general, para que el boliche no se coma los otros juegos. Cada juego tiene además su propio ranking.

## Reglas de la casa

Las misiones premian el carisma y las coincidencias, nunca la presión ni el engaño. Un "no" es un "no". No se piden fotos ni datos de desconocidos, y nada de eso aparece en pantalla. El recap descargable no incluye confesiones ni datos personales. El novio tiene su propio set de misiones, sin chamuyo.

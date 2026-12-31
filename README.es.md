# CodePilot

**Un entorno de desarrollo agéntico (ADE).** Una ventana para todos tus espacios y todas tus IA: código, sesiones de IA, git, pull requests, skills y uso.

Un IDE pone el editor en el centro. Un ADE pone ahí a los agentes de IA: inicias, sigues y revisas sus sesiones en todos tus espacios, y el editor, la terminal y git están a mano para revisar y terminar su trabajo.

Windows, macOS y Linux. Español e inglés. Libre y de código abierto. [Read in English](README.md).

![Un archivo y una sesión de IA lado a lado, con los cambios de la rama](docs/images/workbench.png)

> Versión 0.2, en uso diario en macOS y Windows. Los instaladores de Linux se crean en cada release: si lo usas ahí, cuéntanos cómo te va.

## Descargar

Baja el instalador para tu sistema del [último release](https://github.com/andreslon/codepilot/releases/latest):

| Sistema | Archivo                                                |
| ------- | ------------------------------------------------------ |
| macOS   | `-arm64.dmg` para Apple silicon, `-x64.dmg` para Intel |
| Windows | `.exe`                                                 |
| Linux   | `.AppImage`, o `.deb` para Debian y Ubuntu             |

Los instaladores aún no están firmados. En macOS, permite la app en Configuración del Sistema > Privacidad y seguridad la primera vez. En Windows, SmartScreen te pide confirmar.

## Ejecutar desde el código

Necesitas [Bun](https://bun.com) 1.5+ y git 2.31+, y al menos una herramienta de IA: Claude Code, Codex, Gemini CLI, GitHub Copilot CLI u OpenCode.

```bash
git clone https://github.com/andreslon/codepilot.git
cd codepilot
bun install
bun run dev
```

`bun run dist` crea un instalador para tu sistema en `installers/`. `bun scripts/screenshots.mjs` en `apps/studio` toma las imágenes de esta página con espacios y sesiones inventados. Un tag como `v0.2.8` hace que el workflow `Installers` cree los de macOS, Windows y Linux y los publique en un release de GitHub. No están firmados, así que el sistema te avisa la primera vez.

## Qué puedes hacer

|                     |                                                                                                                                                                                                                                                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Primer arranque** | Elige un tema con vista previa, la IA y el idioma, agrega tus primeros espacios y, si quieres, un token de GitHub.                                                                                                                                                                                              |
| **Espacios**        | Una o varias carpetas cada uno, con o sin git. Están en el borde izquierdo: arrástralos para ordenarlos y oculta los que usas menos. Un punto verde cuando uno está en uso, naranja cuando te espera, rojo cuando fallaron sus checks de GitHub. `Ctrl+O` busca entre cientos. Abre archivos `.code-workspace`. |
| **Sesiones de IA**  | Como conversación o terminal. Encuentra las que ya tienes y las continúa (Claude y Codex). Pega o arrastra imágenes y archivos. Empieza una en su propia rama, en una copia del repositorio, para que la IA no toque tus archivos. Inicio y el Dock cuentan las que te esperan.                                 |
| **Agentes**         | Todas las sesiones en curso, en todos los espacios, primero las que te esperan.                                                                                                                                                                                                                                 |
| **Código**          | Editor, búsqueda, terminales, cambios, historial y ramas. La IA del espacio escribe el mensaje del commit y el pull request, con el estilo del repositorio. Desde un diff, pide a la IA sobre las líneas seleccionadas. Arrastra una pestaña, un archivo o una sesión a un borde para ver varios a la vez.      |
| **En cada espacio** | Sus propias páginas junto a los espacios: Código, Sesiones (filtra por estado, rama o palabras), Git, Terminales una al lado de otra, pull requests, skills y uso. Las tareas guardadas abren una sesión con un prompt que usas seguido. Un presupuesto de tokens te avisa al 80% y al 100%.                    |
| **Pull requests**   | Leer, revisar con IA en una copia aparte, comentar, aprobar y hacer merge. Solo tú apruebas y haces merge.                                                                                                                                                                                                      |
| **Skills**          | Los subagentes, skills, reglas e instrucciones de cada espacio y los compartidos. Crea nuevos para Claude y Codex.                                                                                                                                                                                              |
| **Uso**             | Tokens, sesiones y modelos por día y espacio, con recomendaciones.                                                                                                                                                                                                                                              |
| **Terminales**      | Como una terminal nativa: UTF-8 en todo, busca con `Cmd+F`, limpia con `Cmd+K`, clic derecho para copiar y pegar, enlaces que abren, y copias de los programas por OSC 52.                                                                                                                                      |
| **Despierto**       | Un clic mantiene la pantalla encendida mientras los agentes trabajan, para que el equipo no se bloquee.                                                                                                                                                                                                         |
| **Actualizaciones** | Las versiones nuevas llegan de los releases de GitHub. Instala ahora, al cerrar la app o después.                                                                                                                                                                                                               |
| **Barra de menú**   | En macOS: Archivo, Editar, Ver, Ir, Ventana y Ayuda. Ir abre cada página del espacio; Ayuda repite el recorrido o la primera configuración.                                                                                                                                                                     |

![Un recorrido: Inicio, un espacio con sus tareas, una rama nueva para la IA, los cambios, preguntarle a la IA sobre un diff, el presupuesto y el menú de un espacio](docs/images/demo.gif)

![Primer arranque: elige el tema con una vista previa de la ventana](docs/images/welcome.png)

![Inicio: actividad de cada espacio, sesiones para continuar y recomendaciones](docs/images/home.png)

![Las sesiones de un espacio, filtradas por estado y rama](docs/images/sessions.png)

![Uso: tokens por día, espacio y herramienta](docs/images/usage.png)

## Atajos

En macOS usa `Cmd`.

| Teclas         | Acción               | Teclas         | Acción         |
| -------------- | -------------------- | -------------- | -------------- |
| `Ctrl+O`       | Espacios             | `Ctrl+Shift+N` | Sesión nueva   |
| `Ctrl+P`       | Archivos             | `Ctrl+Shift+P` | Comandos       |
| `Ctrl+Shift+F` | Buscar en el espacio | `Ctrl+Shift+G` | Cambios        |
| `Ctrl+J`       | Terminal             | `Ctrl+B`       | Barra lateral  |
| `Ctrl+\`       | Dividir a la derecha | `Ctrl+Shift+\` | Dividir abajo  |
| `Ctrl+Tab`     | Pestaña siguiente    | `Ctrl+W`       | Cerrar pestaña |
| `Ctrl+S`       | Guardar              | `Ctrl+,`       | Ajustes        |

## Tus datos

No hay servidor, cuenta ni telemetría. La app se conecta a GitHub para buscar versiones nuevas, lo que puedes apagar en Ajustes, y para los pull requests si agregas un token. Cada IA se conecta por su lado, con la cuenta que ya usas.

- Las sesiones y el uso se leen de `~/.claude/projects` y `~/.codex/sessions`.
- Los espacios y ajustes están en la carpeta de datos de la app. El sistema cifra el token de GitHub, y la app nunca lee las credenciales de git.
- Una imagen pegada se guarda en una carpeta temporal privada, fuera de tus espacios, para que la IA la lea.
- Un registro local guarda errores, acciones lentas y los nombres de los botones que pulsas. Nunca guarda tokens ni tus mensajes.

Más en [Seguridad](SECURITY.md) (en inglés).

## Documentación

En inglés: [Producto](docs/product.md) · [Arquitectura](docs/architecture.md) · [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Cambios](CHANGELOG.md)

## Autor

Creado por [Andrés Londoño](https://github.com/andreslon).

## Licencia

[Apache-2.0](LICENSE). La app incluye trabajo de otros: `bun run build` escribe sus licencias en `apps/studio/dist/licenses.txt`. Iconos de archivos de [Catppuccin](https://github.com/catppuccin/vscode-icons). Los nombres y logos de las IA son de sus dueños. CodePilot no está afiliado a ellos.

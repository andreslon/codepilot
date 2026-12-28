# CodePilot

**Un entorno de desarrollo agéntico (ADE).** Una ventana para todos tus proyectos y todas tus IA: código, sesiones de IA, git, pull requests, skills y uso.

Un IDE pone el editor en el centro. Un ADE pone ahí a los agentes de IA: inicias, sigues y revisas sus sesiones en todos tus proyectos, y el editor, la terminal y git están a mano para revisar y terminar su trabajo.

Windows, macOS y Linux. Español e inglés. Libre y de código abierto. [Read in English](README.md).

![Un archivo y una sesión de IA lado a lado, con los cambios de la rama](docs/images/workbench.png)

> CodePilot es joven (0.2). Se prueba a mano en Windows y macOS. Los instaladores de Linux se crean en cada release, pero nadie los ha probado a mano aún: cuéntanos cómo te va.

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

`bun run dist` crea un instalador para tu sistema en `installers/`. Un tag como `v0.2.3` hace que el workflow `Installers` cree los de macOS, Windows y Linux y los publique en un release de GitHub. No están firmados, así que el sistema te avisa la primera vez.

## Qué puedes hacer

|                    |                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Proyectos**      | Una o varias carpetas cada uno, con o sin git. Pensado para cientos: búsqueda, recientes primero y `Ctrl+O` para cambiar. Abre archivos `.code-workspace`. |
| **Sesiones de IA** | Como chat o terminal. Encuentra las que ya tienes y las continúa (Claude y Codex). Muestra cuáles te esperan.                                              |
| **Código**         | Editor, búsqueda, terminales, cambios, historial y ramas. Arrastra una pestaña, un archivo o una sesión a un borde para ver varios a la vez.               |
| **Pull requests**  | Leer, revisar con IA en una copia aparte, comentar, aprobar y hacer merge. Solo tú apruebas y haces merge.                                                 |
| **Skills**         | Los agentes, skills, reglas e instrucciones de cada proyecto y los compartidos. Crea nuevos para Claude y Codex.                                           |
| **Uso**            | Tokens, sesiones y modelos por día y proyecto, con recomendaciones.                                                                                        |

![Inicio: actividad de cada proyecto, sesiones para continuar y recomendaciones](docs/images/home.png)

![Uso: tokens por día, proyecto y herramienta](docs/images/usage.png)

## Atajos

En macOS usa `Cmd`.

| Teclas         | Acción                | Teclas         | Acción         |
| -------------- | --------------------- | -------------- | -------------- |
| `Ctrl+O`       | Proyectos             | `Ctrl+Shift+N` | Sesión nueva   |
| `Ctrl+P`       | Archivos              | `Ctrl+Shift+P` | Comandos       |
| `Ctrl+Shift+F` | Buscar en el proyecto | `Ctrl+Shift+G` | Cambios        |
| `Ctrl+J`       | Terminal              | `Ctrl+B`       | Barra lateral  |
| `Ctrl+\`       | Dividir a la derecha  | `Ctrl+Shift+\` | Dividir abajo  |
| `Ctrl+Tab`     | Pestaña siguiente     | `Ctrl+W`       | Cerrar pestaña |
| `Ctrl+S`       | Guardar               | `Ctrl+,`       | Ajustes        |

## Tus datos

No hay servidor, cuenta ni telemetría. La app se conecta a GitHub solo si agregas un token. Cada IA se conecta por su lado, con la cuenta que ya usas.

- Las sesiones y el uso se leen de `~/.claude/projects` y `~/.codex/sessions`.
- Los proyectos y ajustes están en la carpeta de datos de la app. El sistema cifra el token de GitHub, y la app nunca lee las credenciales de git.
- Un registro local guarda errores, acciones lentas y los nombres de los botones que pulsas. Nunca guarda tokens ni tus mensajes.

Más en [Seguridad](SECURITY.md) (en inglés).

## Documentación

En inglés: [Producto](docs/product.md) · [Arquitectura](docs/architecture.md) · [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Cambios](CHANGELOG.md)

## Autor

Creado por [Andrés Londoño](https://github.com/andreslon).

## Licencia

[Apache-2.0](LICENSE). La app incluye trabajo de otros: `bun run build` escribe sus licencias en `apps/studio/dist/licenses.txt`. Iconos de archivos de [Catppuccin](https://github.com/catppuccin/vscode-icons). Los nombres y logos de las IA son de sus dueños. CodePilot no está afiliado a ellos.

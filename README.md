# Fleet-EOS Setup

> Aplicación de escritorio Electron para onboarding y monitorización de la plataforma Fleet-EOS.

## Overview

Cliente desktop que guía al operador en la configuración inicial de Fleet-EOS (conexión al backend, registro de cargadores, configuración de red) y ofrece una vista de monitorización en tiempo real. Construido con Electron + React + Vite.

## Tech Stack

- **Electron** — shell nativo de escritorio
- **React 18** — UI declarativa
- **Vite** — bundler y dev server
- **electron-builder** — empaquetado (.exe, .dmg, .AppImage)
- **Leaflet / react-leaflet** — mapas interactivos
- **electron-store** — almacenamiento local persistente
- **PapaParse / xlsx** — importación de datos CSV/Excel

## Features

- Flujo de onboarding paso a paso
- Monitorización de cargadores en mapa interactivo
- Importación de flota vía CSV/Excel
- Auto-updater integrado
- Distribución multi-plataforma (Windows, macOS, Linux)

## Getting Started

### Prerequisites

- Node.js >= 20

### Installation

```bash
git clone https://github.com/TU_USUARIO/fleet-eos-setup.git
cd fleet-eos-setup
npm install
```

### Development

```bash
npm run dev
# Lanza Vite + Electron en modo desarrollo
```

### Build

```bash
npm run dist:win     # Windows .exe (NSIS)
npm run dist:mac     # macOS .dmg
npm run dist:linux   # Linux .AppImage
```

## Project Structure

```
fleet-eos-setup/
├── electron/          # Main process (Electron)
│   ├── main.js
│   ├── preload.js
│   └── updater.js
├── src/               # Renderer process (React)
│   ├── components/
│   ├── pages/
│   ├── lib/
│   └── App.jsx
├── assets/            # Static assets
├── samples/           # Sample data files
├── electron-builder.yml
├── vite.config.js
└── package.json
```

## Status

En desarrollo activo

## License

MIT

@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 (
  echo Please install Node.js 22 or newer.
  pause
  exit /b 1
)
if not exist "node_modules\express\package.json" (
  echo Installing the project dependencies from pnpm-lock.yaml...
  where corepack >nul 2>&1
  if errorlevel 1 (
    call npm exec --yes --package=pnpm@10.4.1 -- pnpm install --frozen-lockfile
  ) else (
    call corepack pnpm install --frozen-lockfile
  )
  if errorlevel 1 (
    echo Installation failed. Check your connection and retry.
    pause
    exit /b 1
  )
)
set "PORT=4177"
set "NODE_ENV=development"
set "AI_SELF_LEARN=0"
set "NEWS_AUTO_SYNC=0"
echo Starting Nong Platoo V2. Open the local URL printed below. Press Ctrl+C to stop.
node server/_core/index.js --local
pause

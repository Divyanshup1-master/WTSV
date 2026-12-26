@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title WhatsApp Vault Viewer (PWA)

where node >nul 2>nul
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Node.js 20+ not found. Install from https://nodejs.org/ and retry.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [Vault Viewer] First-time setup: installing web dependencies...
    call npm install
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] npm install failed. Check internet connection and retry.
        pause
        exit /b 1
    )
)

echo [Vault Viewer] Building production PWA...
call npm run build
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo [Vault Viewer] Opening http://localhost:4174 in your browser...
start "" http://localhost:4174
call npm run preview -- --port 4174 --host
set "RC=!ERRORLEVEL!"
if !RC! NEQ 0 (
    echo.
    pause
    exit /b !RC!
)

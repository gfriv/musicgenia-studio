@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "MUSICGENIA_MODAL_ZERO="
set "MUSICGENIA_ZEROGPU_ZERO="
if exist ".venv\Scripts\python.exe" (set "PY=%CD%\.venv\Scripts\python.exe") else (set "PY=python.exe")
"%PY%" -c "import numpy,scipy,flask,imageio_ffmpeg" >nul 2>nul
if errorlevel 1 (
 echo No se ha encontrado Python con las dependencias del estudio. Consulta README.md.
 pause
 exit /b 1
)
powershell.exe -NoProfile -Command "Start-Process -FilePath $env:PY -WindowStyle Hidden -ArgumentList @('studio.py','--open') -WorkingDirectory (Get-Location).Path"
endlocal

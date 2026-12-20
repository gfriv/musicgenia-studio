# Versión de escritorio

Versión local con Python 3.12 para Windows x64. La carpeta incluye vídeos compactos con los mismos cortes de la edición web y voces sintéticas de Piper. Los resultados de la mezcla se calculan al abrir cada proyecto.

## Inicio

Desde la carpeta `desktop`, abre PowerShell y ejecuta

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\Abrir.cmd
```

En otros sistemas, la parte básica del estudio puede probarse con `python studio.py` en el entorno adecuado y abriendo http://127.0.0.1:8738. El servidor escucha en la interfaz local. Los motores binarios opcionales de esta distribución se han preparado para Windows.

## Modelos opcionales

Sigue [la guía de instalación de pesos](INSTALACION.md). El instalador comprueba SHA-256. No introduzcas claves en el código. Para la separación MRX y para volver a entrenar el predictor, instala además PyTorch y safetensors.

```powershell
.\.venv\Scripts\python.exe -m pip install torch==2.11.0 --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install safetensors==0.7.0
.\.venv\Scripts\python.exe instalar_modelos.py --instalar todo --con-motores
.\.venv\Scripts\python.exe instalar_modelos.py --verificar todo --con-motores
```

Los binarios descargados y las ediciones quedan en el directorio de datos de la cuenta local. En Windows se usa %LOCALAPPDATA%\\MusicGenia. Antes de eliminar cachés, exporta tus archivos. Ejecuta `python pruebas.py` para comprobar las cinco mezclas y la continuidad de las zonas protegidas. La [documentación del predictor](lab/JEPA.md) especifica cómo entrenarlo y probarlo.

La [ruta experimental de GPU](NUBE.md) está bloqueada por defecto. Activarla puede generar costes. El iniciador la deshabilita en cada arranque. Utiliza el motor local para trabajar sin pagos por inferencia.

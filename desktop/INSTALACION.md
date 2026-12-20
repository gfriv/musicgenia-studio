# Modelos locales opcionales en Windows

El estudio y sus demostraciones básicas se distribuyen sin las cachés del equipo de desarrollo. Para activar las funciones de IA en otro PC, descarga solo los componentes que vayas a utilizar. El instalador usa Python 3.12 de 64 bits, la biblioteca estándar y la cuenta de Windows que abrirá MusicGenia. No requiere permisos de administrador. Las dependencias de la aplicación se instalan por separado.

## Instalación rápida

Abre PowerShell en la carpeta que contiene `instalar_modelos.py`. Cierra el estudio antes de instalar. Para revisar primero las rutas, los enlaces directos, los tamaños en bytes y los SHA-256 sin usar Internet, ejecuta

```powershell
python instalar_modelos.py --listar todo --con-motores
```

Para instalar el conjunto completo en Windows x64, reserva **al menos 6 GB libres** para los modelos y sus motores, además del espacio para Python, el estudio y las exportaciones.

```powershell
python instalar_modelos.py --instalar todo --con-motores
python instalar_modelos.py --verificar todo --con-motores
```

La primera orden requiere Internet si faltan archivos. La segunda solo lee el disco. Ambas comprueban tamaño y SHA-256. Un código de salida 0 significa que los archivos solicitados coinciden. El instalador no ejecuta los motores, no realiza inferencia ni comprueba el rendimiento del equipo. Tras la instalación, vuelve a abrir el estudio. Las funciones locales no necesitan una cuenta de nube ni una clave de API.

## Instalación por función

| Función | Componente | Descarga aproximada | Orden desde la carpeta del estudio |
|---|---|---:|---|
| Separar música, voz y efectos del material importado | MRX | 122 MB | `python instalar_modelos.py --instalar mrx` |
| Interpretar órdenes en español | Granite 4.0 1B y llama.cpp CPU | 1,05 GB | `python instalar_modelos.py --instalar granite --con-motores` |
| Comparar tres propuestas por continuidad de audio y vídeo | Audio-JEPA y V-JEPA 2 | 1,65 GB | `python instalar_modelos.py --instalar jepa` |
| Generar música en la CPU | ACE-Step 1.5 Turbo, Qwen3 Embedding, VAE y acestep.cpp | 2,57 GB | `python instalar_modelos.py --instalar ace --con-motores` |

Puedes combinar grupos en una sola orden, por ejemplo `python instalar_modelos.py --instalar mrx jepa`. Para revisar una instalación parcial, sustituye `--instalar` por `--verificar` y mantén los mismos grupos y opciones. **Sin `--con-motores` solo se gestionan pesos.** Granite y ACE necesitan también sus propios ejecutables y bibliotecas. MRX necesita PyTorch. El laboratorio JEPA usa NumPy por defecto y el predictor `lab/continuation.npz` incluido en el estudio. Consulta [cómo se calculan las puntuaciones](lab/JEPA.md).

## Archivos y procedencia

La carpeta de destino es `%LOCALAPPDATA%\MusicGenia`. Para verla en PowerShell usa `Join-Path $env:LOCALAPPDATA MusicGenia`. Estos archivos quedan fuera de la carpeta de la aplicación. La variable opcional `MUSICGENIA_JEPA_DIR` cambia únicamente la ubicación de `jepa`. Si la utilizas, define la misma ruta absoluta para el instalador y el estudio.

| Ruta desde la carpeta de destino | Origen de la versión empleada |
|---|---|
| `mrx.pth` | [Pesos preentrenados de MERL](https://github.com/merlresearch/cocktail-fork-separation/tree/19b3de827ebc4bfb014570cf92dd32b4ee3b6921/checkpoints). La aplicación incluye el [aviso de licencia de MERL](support/MERL-LICENSE.md). |
| `text\granite-4.0-1b-Q4_K_M.gguf` | [GGUF de IBM Granite](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF/tree/638f3dd95f5183fadecdc7b57064b5f7eb6f8b87), cuantización Q4_K_M. |
| `text\llama.zip` y `text\bin\` | [llama.cpp b13552](https://github.com/ggml-org/llama.cpp/releases/tag/b13552), archivo `llama-b13552-bin-win-cpu-x64.zip`. El instalador conserva el ZIP y extrae el cliente, sus DLL y el aviso de OpenMP. |
| `jepa\a\model.safetensors` | [Audio-JEPA-base](https://huggingface.co/ltuncay/Audio-JEPA-base/tree/e5d4bcf5a3ce2ea48fb425869b5a1b68bf1a7017). |
| `jepa\v\model.safetensors` | [V-JEPA 2 ViT-L/16](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256/tree/b3c1679b7c34d3255ef3547f27c7b226aefab26f). Los dos archivos JEPA tienen el mismo nombre y van en carpetas distintas. |
| `ace\` | [Conversión GGUF de Serveurperso](https://huggingface.co/Serveurperso/ACE-Step-1.5-GGUF/tree/666ac70204440867d8c01ba4b119cc79c95b370a). Se usan `acestep-v15-turbo-Q4_K_M.gguf`, `Qwen3-Embedding-0.6B-Q8_0.gguf` y `vae-BF16.gguf`. |
| `acebin\` | [Proyecto acestep.cpp](https://github.com/ServeurpersoCom/acestep.cpp) y [directorio de compilaciones de Windows](https://www.serveurperso.com/temp/acestep.cpp-win64/build/Release/). Se usan `ace-synth.exe`, `ggml.dll`, `ggml-base.dll`, `ggml-cpu-x64.dll` y `ggml-cpu-haswell.dll`. |

El [manifiesto del instalador](instalar_modelos.py) fija las revisiones de los pesos y comprueba el ZIP de llama.cpp con el resumen publicado por GitHub. El directorio de compilaciones de ACE puede cambiar. Sus cinco huellas se calcularon sobre los archivos de referencia de esta edición y no acreditan la identidad del fabricante. Revisa la procedencia antes de activar los motores. Mantén separadas las DLL de ambos motores aunque compartan nombre.

## Descarga manual, traslado y recuperación

1. En un PC con conexión, usa `--listar` con los grupos deseados. Descarga los enlaces indicados o utiliza `--instalar` allí. Conserva los nombres de destino del listado, especialmente `mrx.pth` y `text\llama.zip`.
2. Para preparar un equipo sin conexión, traslada **solo** los archivos del listado a sus rutas equivalentes en la cuenta de destino. Omite `studio`, que contiene proyectos y archivos de trabajo. Para Granite basta llevar el GGUF y el ZIP íntegro. El instalador extrae las bibliotecas del ZIP verificado.
3. Ejecuta `--instalar` con los grupos elegidos. Si todos los archivos del listado ya están presentes y son correctos, no habrá peticiones de red. Confirma el resultado con `--verificar`.

Si la conexión se interrumpe, repite la orden. El instalador reanuda los temporales `.part` cuando el servidor lo permite. Si falla la huella o ya existe otra versión, aparta únicamente el archivo señalado y revisa su procedencia. No sustituyas la huella para aceptar una compilación diferente. Si el directorio de ACE ya no sirve el lote exacto, puedes trasladar los cinco archivos verificados desde un equipo compatible o seguir usando las demás funciones.

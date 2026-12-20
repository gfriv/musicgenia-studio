# Música instrumental con GPU opcional

**La aplicación local funciona sin cuenta.** El sintetizador de `score.py` compone en el equipo. La utilidad independiente `cloud.py` permite solicitar una toma de ACE-Step y guardarla como WAV. Viene bloqueada. Si el presupuesto de 0 € debe mantenerse con independencia de los cambios en las condiciones del proveedor, usa la composición local.

Esta versión incluye las comprobaciones locales de entrada y bloqueo. No se han configurado credenciales, aprovisionado recursos, desplegado servicios ni probado el modelo en una GPU remota. Los tiempos de generación, la compatibilidad completa del entorno remoto y el coste real por toma están pendientes de una prueba autorizada.

## Qué datos salen del equipo

| Dato | Tratamiento |
|---|---|
| Descripción musical | Texto breve sobre carácter, forma, instrumentos y cierre. Evita información confidencial, nombres de personas, marcas, letras y enlaces. |
| Duración, semilla y tempo | Tres números que condicionan la generación. |
| Vídeo, sonido de referencia, voz, archivos del cliente y vectores JEPA | Permanecen en local. Este adaptador carece de campos para subirlos. |
| Resultado | El proveedor procesa la petición y devuelve audio instrumental. El montaje, los empalmes y la verificación de sincronía se hacen después en local. |

El proveedor necesita además datos de cuenta, red y ejecución. Modal recibe el código de la función y la especificación de su entorno. No se monta el directorio del proyecto. La descripción puede aparecer en registros del proveedor. En un Space, los controles de privacidad de Hugging Face también afectan al acceso a la aplicación. Usa descripciones sin datos de cliente incluso en sesiones privadas.

## Comprobación sin red

Desde esta carpeta y con Python 3.12 basta con ejecutar

```powershell
python -B cloud.py --self-test
```

La comprobación utiliza datos ficticios. Verifica los bloqueos y el contrato de entrada antes de importar cualquier cliente de cálculo remoto. No requiere pesos, GPU ni dependencias de terceros.

## Opción 1 · Función privada efímera en Modal

### Condición económica

1. Confirma la modalidad Starter y revisa [precios y créditos](https://modal.com/pricing). A la fecha de consulta ofrece 30 USD mensuales de crédito de cómputo. El proveedor exige [un método de pago válido para utilizar GPU](https://modal.com/docs/guide/gpu).
2. En **Usage & Billing** del mismo espacio de trabajo que el token, comprueba los créditos aplicables y el gasto acumulado. En [Budgets](https://modal.com/docs/guide/budgets), el **Workspace budget** limita uso bruto. El **Workspace spend limit** limita el importe neto tras aplicar créditos. Establece el límite de gasto neto en **0 USD** y comprueba que el panel guarda ese valor. Conserva margen en el presupuesto bruto para la carga y los gastos de la ejecución.
3. Si no puedes fijar o verificar ese cero, faltan créditos, hay cargos potenciales no cubiertos o la cuenta no admite este control, deja el módulo desactivado. La [facturación de Modal](https://modal.com/docs/guide/billing) puede ser automática. La variable local solo registra tu confirmación y carece de acceso al importe vigente o al saldo.

El adaptador solicita un único contenedor L40S, dos núcleos y 24 GiB de memoria de sistema. Fija 600 s de tiempo máximo por invocación y cero reintentos de aplicación. A 0,000553 USD por segundo de GPU, 60 segundos de GPU equivaldrían a unos 0,033 USD de cómputo bruto solo para la tarjeta. Añade CPU, RAM, arranque y cualquier otro concepto aplicable. La duración del WAV y el tiempo de facturación pueden ser diferentes. El tiempo máximo de la función tampoco limita la factura completa. No se mantiene un servicio desplegado, un volumen de pesos ni una reserva de GPU.

### Solicitud

El cliente opcional se instala en un entorno independiente con Python 3.11 a 3.13. La instalación requiere internet.

```powershell
python -m venv .venv-modal
.\.venv-modal\Scripts\python.exe -m pip install modal==1.7.1
```

El archivo de ejemplo `solicitud.json`, en UTF-8, tendría este contenido

```json
{
  "caption": "Warm instrumental travel score, nylon guitar, soft electronic percussion, spacious opening, upward transition and short resolved ending",
  "duration": 15,
  "seed": 42,
  "bpm": 96
}
```

El contrato acepta únicamente esos cuatro campos. El texto se limita a 800 caracteres, la duración a 1–120 segundos, el tempo a 30–300 pulsos por minuto y la semilla a un entero de 64 bits con signo. Estos límites son del adaptador. El proveedor y la versión del modelo pueden imponer límites adicionales.

Inyecta `MODAL_TOKEN_ID` y `MODAL_TOKEN_SECRET` mediante el [mecanismo de credenciales de Modal](https://modal.com/docs/sdk/py/latest/config) en el entorno del proceso. Usa el token del espacio revisado. Evita guardar claves en el código, el JSON, los argumentos de consola o los registros del proyecto.

Solo después de las comprobaciones económicas y con autorización para esa ejecución, este ejemplo activa una única solicitud y retira la confirmación al terminar

```powershell
$env:MUSICGENIA_MODAL_ZERO = "1"
try {
    .\.venv-modal\Scripts\python.exe cloud.py solicitud.json salida.wav
} finally {
    Remove-Item -LiteralPath Env:MUSICGENIA_MODAL_ZERO -ErrorAction SilentlyContinue
}
```

El archivo de salida se reemplaza una vez recibido y comprobado el WAV completo. Utiliza un nombre nuevo si necesitas conservar una toma anterior. El código de salida 0 significa éxito, 2 indica bloqueo o entrada incorrecta y 1 identifica un problema de ejecución. Si hay un error remoto, revisa el saldo y el registro antes de volver a intentarlo. El cliente usa [App.run y Function.remote](https://modal.com/docs/guide/apps) sin servidor HTTP, herramientas de despliegue ni Model APIs.

## Opción 2 · Adaptador Gradio para Hugging Face ZeroGPU

Es una alternativa independiente que se entrega como código local. No incluye un Space publicado. La [documentación de ZeroGPU](https://huggingface.co/docs/hub/spaces-zerogpu) permite a cuentas personales gratuitas en regla con correo verificado y más de 30 días alojar hasta dos Spaces Gradio. La cuota indicada para una cuenta gratuita es de cinco minutos de GPU al día, sujeta a cola y disponibilidad. Las organizaciones requieren un plan de pago. Algunos planes de pago consumen automáticamente saldo adicional al agotar la cuota. Para el objetivo de coste cero, usa solo una cuenta personal gratuita elegible y sin compras automáticas.

Para una futura prueba autorizada, configura un Space Gradio en modo privado si está disponible. Si exige pago o implica publicar información que deba seguir siendo privada, descarta esa opción. Estos son los pasos de preparación

1. Incluye únicamente `cloud.py`, sin clips, ejemplos privados, credenciales de Modal ni directorios del proyecto. El archivo de entrada de la interfaz es `cloud.py`.
2. Selecciona Gradio 6.34.0 y Python 3.12. En el `requirements.txt` de ese Space declara estas dependencias del modelo

```text
spaces==0.53.0
torch==2.9.1
diffusers==0.43.0
transformers==5.27.1
accelerate==1.16.0
safetensors==0.8.0
numpy==2.4.3
```

3. Selecciona **ZeroGPU**, tamaño **large** de 48 GB. Confirma que el espacio sigue en modalidad gratuita. Solo entonces añade la variable del Space `MUSICGENIA_ZEROGPU_ZERO=1`. No declares manualmente `SPACE_ID` ni `ACCELERATOR`, que son [variables reservadas de Hugging Face](https://huggingface.co/docs/hub/spaces-overview). El código exige `ACCELERATOR=zero` y un identificador de Space antes de cargar el modelo.
4. El adaptador carga ACE-Step al arrancar la interfaz y reserva hasta 120 s de GPU por petición mediante `@spaces.GPU`. Solo acepta texto y números. El reproductor permite descargar el WAV. La visibilidad privada de la acción de Gradio no sustituye los controles de acceso del Space.

La memoria disponible, las versiones compatibles y la cuota real pueden cambiar. Para desactivarlo, elimina la variable de permiso y detén el Space. En un ordenador convencional, `python cloud.py --gradio` se bloquea antes de cargar el modelo.

## Modelo y verificación de la toma

Se usa el [empaquetado oficial de ACE-Step 1.5 XL SFT para Diffusers](https://huggingface.co/ACE-Music/acestep-v15-xl-sft-diffusers/tree/4bf7b60a63b27144f539f980927eeb89f5f912b0), fijado a esa revisión. El modelo incluye codificador de texto, tokenizadores de texto y audio y el decodificador estéreo. La [ficha de licencia](https://huggingface.co/ACE-Music/acestep-v15-xl-sft-diffusers#license) identifica los pesos de ACE bajo MIT y el codificador de texto [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) bajo Apache 2.0. Conserva los avisos y licencias correspondientes si redistribuyes componentes. Revisa la originalidad y los derechos de la toma antes de su explotación.

El [pipeline de Diffusers](https://huggingface.co/docs/diffusers/api/pipelines/ace_step) funciona en modo `text2music` con 50 pasos, guía 7 y desplazamiento 3, siguiendo la ficha de XL SFT. El adaptador comprueba canales, frecuencia, duración y valores finitos. Ajusta el borde del último bloque del decodificador a la duración solicitada y entrega PCM de 16 bits a 48 kHz en estéreo. La guía instrumental y el tempo son condiciones musicales que requieren escucha. Conviene descartar tomas con voces no deseadas o cierres débiles. Para las versiones de una campaña usa una toma aprobada como máster y adapta los cortes en local. Repetir la semilla con otra duración puede cambiar la composición.

Documentación contrastada el 20 de diciembre de 2026. Revisa tarifas y límites antes de cada activación.

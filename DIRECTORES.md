# Asistente musical en el navegador

En **Asistente** puedes trabajar con las reglas locales desde el primer momento. Si quieres probar un modelo de lenguaje, elige uno y pulsa **Descargar y activar**. Espera al aviso «CPU local» y escribe una petición breve. Por ejemplo, «La música suena demasiado baja», «Fundido de salida de 2,5 s» o «Fija el tempo a 125 BPM».

Cuando el modelo propone un ajuste, revisa el valor actual y el nuevo antes de aplicarlo. Un cambio de tempo, energía, *swing* o textura puede sustituir la pista por una nueva síntesis. Los recortes, el historial y las instrucciones sobre intervalos se tramitan mediante las reglas habituales. Estas pueden aplicar una edición directamente.

## Qué se descarga

| Modelo | Archivo de pesos ONNX en 8 bits | Primera carga estimada |
|---|---:|---:|
| [SmolLM2 135M Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) | [137 147 981 bytes](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/blob/12fd25f77366fa6b3b4b768ec3050bf629380bac/onnx/model_quantized.onnx) | 162 MB |
| [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) | [512 096 557 bytes](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/blob/22942cb7d7ba4cc81bb4673549ca4d4614469b5e/onnx/model_quantized.onnx) | 542 MB |

Las estimaciones incluyen el tokenizador, los archivos de configuración y el motor de ejecución, en MB decimales. La transferencia depende de la compresión y la caché. Los dos modelos originales declaran Apache 2.0. El repositorio de SmolLM2 incluye la versión ONNX. La [conversión de Qwen](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct) identifica el modelo de origen y carece de una etiqueta de licencia propia.

**Con poca RAM, empieza por SmolLM2.** El navegador necesita más memoria que el tamaño del archivo. Qwen puede ralentizar el equipo. Solo se carga un modelo de lenguaje a la vez. **Cancelar** interrumpe la descarga o el cálculo. **Desactivar** [detiene el proceso de trabajo](https://developer.mozilla.org/es/docs/Web/API/Worker/terminate) y permite al navegador liberar su memoria. Los pesos pueden seguir en caché. Para eliminarlos, borra los datos del sitio en el navegador. Esto también puede borrar otros datos locales de la aplicación.

## Cómo se interpreta una orden

[El intérprete](docs/web/directors.js) carga [Transformers.js 3.8.1](https://github.com/huggingface/transformers.js/tree/3.8.1) ([Apache 2.0](https://github.com/huggingface/transformers.js/blob/3.8.1/LICENSE)) desde jsDelivr y los pesos de revisiones fijas desde Hugging Face. Las descargas requieren conexión y esos proveedores reciben las solicitudes de archivos. [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) ejecuta el modelo en la CPU mediante WebAssembly, con un hilo. La consulta se procesa en el navegador, sin clave ni servicio de inferencia de pago. El intérprete no envía la orden, el audio ni el vídeo a un servidor.

1. Las reglas reconocen el parámetro y las cantidades explícitas de una petición en español. Se admite un ajuste global por orden.
2. El modelo procesa el texto con su plantilla de conversación. Se comparan las puntuaciones del siguiente token entre dos y cinco letras, cada una asociada a una acción posible. Una coincidencia literal, como «salida», suma tres puntos a su opción antes de comparar. Una diferencia inferior a 0,15 puntos o una contradicción con la orden explícita deriva la petición a las reglas.
3. La aplicación calcula el valor a partir del estado actual, limita su rango y muestra la propuesta. Solo admite parámetros previstos. El modelo no genera código ni modifica el proyecto directamente.

El asistente puede interpretar mal una petición ambigua. El modelo pequeño está orientado principalmente al inglés. Para mejorar el resultado, indica la pista, el sentido del cambio y la cantidad. Escribe «Baja la voz 3 dB» para reducir el nivel actual o «Fija la voz a −3 dB» para indicar un nivel concreto.

## Comprobaciones reproducibles

Con Python, Playwright para Python y Microsoft Edge instalados, ejecuta desde la raíz del repositorio el siguiente comando. La opción `--download` autoriza la descarga de la prueba.

```sh
python tests/directors-edge.py --download --only smol
```

[La prueba](tests/directors-edge.py) usa un perfil aislado y un servidor HTTP local temporal para servir la interfaz. Comprueba el consentimiento, la cancelación y el retorno a las reglas si el navegador bloquea el proceso de trabajo. Desconecta la red tras cargar los pesos y verifica los cambios de estado. En Edge, SmolLM2 produjo los doce resultados previstos en esta serie de desarrollo, que incluye niveles absolutos y relativos, tempo, textura, fundidos, anchura estéreo, calidez y límites. Son casos de regresión ajustados durante el desarrollo. No estiman la precisión en órdenes nuevas.

La opción `--only qwen` permite repetir la serie con el modelo grande. En una prueba separada de inferencia directa en Edge, antes de añadir la ponderación de coincidencias literales, Qwen acertó dos de tres órdenes de volumen. Se evitó repetir la serie completa por el consumo de memoria observado. La prueba de desconexión cubre las consultas después de cargar el modelo. Abrir la aplicación desde cero puede volver a requerir conexión.

# Subtitular el montaje B

Abre **Subtítulos** desde Secuencia. El editor trabaja sobre un borrador de B, con su mezcla, su recorte y su título. Puedes guardar un archivo de texto desde el borrador o pulsar **Aplicar al montaje** para ver el resultado en el visor. Al exportar el vídeo de B, los subtítulos quedarán integrados en la imagen. Si necesitas una pista de texto que se pueda ocultar, descarga también el SRT o VTT.

## Preparar el texto

- **A mano.** Mueve el cursor de la previsualización, pulsa **Añadir tramo desde el cursor** y escribe la primera frase. Ajusta Inicio y Fin en segundos. Si el instante está ocupado, el editor busca el siguiente hueco. El botón numerado reproduce solo ese tramo.
- **Desde un archivo.** Pulsa **Importar SRT / VTT** y elige un archivo UTF-8 de hasta 512 KB. La importación sustituye el borrador y conserva el estilo elegido. Se admite texto plano, hasta 240 tramos de 240 caracteres cada uno. Se omiten el formato del archivo, los tramos sin duración útil y los que quedan fuera del montaje. En los solapes se retrasa el inicio del segundo tramo hasta el final del anterior.
- **Desde la voz.** Abre **Transcribir la pista de voz**, elige el idioma y pulsa **Cargar y transcribir**. Puedes elegir español, portugués, inglés o detección automática. El borrador anterior se sustituye al recibir una transcripción. Si no hay voz audible en la pista de B, usa la edición manual o importa subtítulos.

**Revisa los nombres y los tiempos escuchando cada tramo.** Whisper puede confundir palabras, inventar frases en silencios o desplazar las entradas. El editor divide los segmentos largos en grupos de hasta siete palabras y reparte su duración de forma uniforme. La opción **Resaltar palabra** usa tiempos estimados para cualquier texto. Desmárcala para mostrar toda la frase con el mismo color.

Elige **Blanco**, **Limón** o **Papel**, y comprueba la altura en el formato de salida. Si una frase resulta difícil de leer, acórtala o dale más tiempo. El aviso de lectura rápida aparece al superar 20 caracteres por segundo. Descarga el archivo con **↓ SRT** o **↓ VTT**. Ambos formatos guardan los tiempos y el texto, sin el color ni el resaltado del vídeo.

**Descartar** cierra el borrador. Para retirar los subtítulos ya aplicados, elimina los tramos con × y pulsa **Quitar subtítulos**. **Deshacer** recupera el estado anterior del montaje. Al cambiar de duración por primera vez, la pista sigue los dos fragmentos que conserva el montaje. Al volver a una duración ya editada se recuperan sus propios tramos.

## Transcripción local opcional

El [proceso de transcripción](docs/web/subtitles-worker.js) usa [Whisper tiny](https://huggingface.co/openai/whisper-tiny) en su [versión ONNX de Xenova](https://huggingface.co/Xenova/whisper-tiny/tree/5332fcc35e32a33b86612b9a57a89be7906102b1). Las dos fichas indican Apache 2.0. El [codificador](https://huggingface.co/Xenova/whisper-tiny/blob/5332fcc35e32a33b86612b9a57a89be7906102b1/onnx/encoder_model_quantized.onnx) y el [decodificador](https://huggingface.co/Xenova/whisper-tiny/blob/5332fcc35e32a33b86612b9a57a89be7906102b1/onnx/decoder_model_merged_quantized.onnx) de 8 bits suman 40 852 675 bytes. La primera carga completa ronda los **67 MB** con el tokenizador, la configuración, [Transformers.js 3.8.1](https://github.com/huggingface/transformers.js/tree/3.8.1) y WebAssembly.

La edición manual y la importación no necesitan el modelo. Al solicitar la transcripción, el navegador obtiene los archivos de Hugging Face y jsDelivr. El audio permanece en el equipo. La aplicación convierte la pista de voz de B a mono y 16 kHz, y ejecuta el modelo en la CPU con un solo hilo. Desactiva antes el modelo de lenguaje del asistente para reducir el consumo de memoria.

**Cancelar** interrumpe el proceso y mantiene el borrador. El proceso termina también al recibir el resultado o cerrar el cuadro. Los archivos pueden seguir en caché mientras el navegador conserve los datos del sitio. La primera carga y la reposición de archivos eliminados requieren conexión.

## Pruebas

Desde la raíz del repositorio, con Node.js, Python, Playwright para Python y Microsoft Edge instalados, ejecuta las pruebas de formatos y de interfaz.

```sh
node tests/subtitles.test.cjs
python tests/subtitles-edge.py
```

Para autorizar además la descarga y ejecutar una transcripción de Café Bruma, usa `python tests/subtitles-edge.py --whisper`. La prueba de interfaz utiliza un perfil aislado. Puedes repetirla con una caché de prueba dedicada usando el mismo `--profile` y `--port`, y añadir `--offline` en la segunda ejecución para bloquear la resolución de dominios externos.

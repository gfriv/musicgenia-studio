# JEPA en el navegador

[Guía del estudio](README.md) · [Método de escritorio](desktop/lab/JEPA.md) · [Código del motor web](docs/web/jepa-worker.js)

**MusicGenia compara tres alternativas musicales en la CPU del equipo.** El navegador ejecuta los codificadores y un predictor de continuidad. La primera descarga de pesos ronda los **342 MB para audio** y **1,56 GB para audio y vídeo**. Una vez descargados, los bloques que permanezcan en caché se pueden reutilizar.

El análisis directo tiene un campo `live: true` en su informe. **Escuchar análisis precalculado** recupera los [resultados guardados](docs/media/web-lab.json) de las cinco demos, calculados sobre sus instrumentales originales de 30 segundos y tres cierres entre los segundos 21 y 30. Para esta escucha se prescinde de la descarga de pesos.

## Primera ejecución

1. Activa la pista de música en B. Selecciona la zona en la que quieres probar variaciones o abre un montaje con pistas musicales alternativas.
2. Pulsa **JEPA → Analizar ahora** o **Repetir** si ya tienes un resultado. En **Analizar el montaje**, si la pieza tiene imagen, elige **Vídeo y música** o **Solo música**. Esta segunda opción permite una primera prueba con una descarga menor.
3. Revisa la descarga pendiente. Pulsa **Descargar y analizar** o **Analizar ahora** si los pesos ya están en caché. Mantén la pestaña abierta. El cálculo puede tardar varios minutos. Si cancelas, se conservan los bloques ya verificados que el navegador haya podido guardar.
4. Escucha las tres opciones sobre el mismo tramo. En modo audiovisual, abre **Informe** y compara las columnas **Afinidad** y **Solo audio** para valorar si la imagen cambia la elección. Usa **Aplicar toma C** para incorporar la alternativa elegida.
5. Si quieres conservar las medidas, pulsa **Informe → Descargar informe JSON**. Antes de compartirlo, revisa el campo `labels`, que puede incluir los nombres de las pistas importadas.

## Trabajar durante el análisis

El motor procesa una copia de la versión elegida en un trabajador del navegador. La lectura inicial de medios y la preparación de las mezclas usan el hilo de la interfaz. Pulsa **Minimizar** para continuar. Puedes abrir el progreso de nuevo desde JEPA. Si editas la mezcla, la versión anterior se ofrece para revisión y requiere una acción tuya antes de recuperarla. Un análisis nuevo puede sustituir el resultado pendiente. Guarda una toma o el informe si quieres conservarlos. Las marcas visuales se pueden escuchar, convertir en golpe o descartar.

En una prueba local de integración con Edge, el navegador recibió los pesos desde archivos locales de prueba y procesó un vídeo de 6 segundos con tres WAV. Tardó 55,8 s en preparar y evaluar 9 ventanas de audio y 3 de vídeo. Se comprobó la edición simultánea, la recuperación, la igualdad de las muestras de la toma aplicada, la caché y la cancelación. Este tiempo excluye la descarga pública y depende del equipo. El predictor es experimental y la decisión musical corresponde a quien escucha.

## Qué se compara

La primera toma es el montaje actual. Si hay otras pistas musicales importadas, el [mezclador](docs/web/browser.js) las compara a lo largo de la pieza y completa las opciones que falten con variaciones sintetizadas. Si solo hay una pista musical activa y ninguna alternativa importada, genera dos arreglos dentro de la selección. El predictor evalúa la continuidad de la pieza completa, así que las diferencias en un tramo muy breve pueden pesar poco.

La entrada de cada toma es **la música después de sus ajustes de mezcla y antes de sumar voz y efectos**. La reducción de nivel bajo la voz puede influir en el resultado. Una voz que ya forme parte de un archivo musical seguirá dentro de ese archivo. Si una pista es más breve que el montaje, se completa con silencio. Revisa ese tramo antes de interpretar el orden.

En el informe, `scores` contiene tres afinidades de 0 a 1 y `best` el índice del máximo, empezando en cero. `audio_only_scores` permite comprobar si la imagen altera el orden. `emphasis` recoge momentos sugeridos en segundos. **Una puntuación de 0,7 no significa un 70 % de acierto.** Si las dos mejores difieren en menos de 0,002, la interfaz indica **Resultado muy ajustado**. Es una ayuda para la escucha, sin calibración estadística.

## Qué se descarga y qué permanece en el equipo

El audio, los fotogramas, las representaciones calculadas y las puntuaciones permanecen en la pestaña durante el análisis. El trabajo se ejecuta en un *Web Worker* mediante JavaScript y WebAssembly SIMD. El alojamiento recibe las solicitudes de la aplicación y sus recursos públicos. Hugging Face y su red de distribución reciben solicitudes de intervalos de pesos, con los datos de red habituales. El descargador omite credenciales y no incluye en las peticiones los archivos de edición.

En la misma pestaña se reutilizan hasta 240 representaciones mediante una huella de cada ventana de audio o vídeo. Si cambia una canción, el editor puede conservar las representaciones de la imagen. Se informa de las ventanas nuevas y reutilizadas. Esta memoria de trabajo desaparece al recargar la página. Borrar los pesos también la vacía.

La aplicación necesita HTTPS o un servidor local de confianza para verificar datos con [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest). La primera ejecución necesita conexión y un navegador compatible con WebAssembly SIMD. La caché de pesos por sí sola no garantiza el uso sin conexión.

| Pesos publicados en Hugging Face | Capas ejecutadas | Intervalos | Bytes de pesos solicitados | Bytes del archivo de origen |
| --- | ---: | ---: | ---: | ---: |
| [Audio-JEPA-base, 16 kHz](https://huggingface.co/ltuncay/Audio-JEPA-base) | 12 | 13 | 341.939.712 | 341.956.216 |
| [V-JEPA 2 ViT-L/16](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256) | 24 | 26 | 1.215.541.248 | 1.303.947.864 |
| **Ambos** | **36** | **39** | **1.557.480.960** | **1.645.904.080** |

Se usa el codificador de audio completo publicado para inferencia, con sus filtros y proyecciones. Esa exportación excluye el profesor y el predictor del preentrenamiento. Del archivo visual se leen todos los tensores de `encoder.` y se omite su predictor original. Ambas fichas indican licencia MIT. Los tamaños de la tabla excluyen cabeceras HTTP, reintentos, almacenamiento auxiliar y recursos de la aplicación. La descarga efectiva depende de los bloques que ya estén guardados.

### Revisiones e integridad

El [manifiesto](docs/web/jepa-weights.json) fija las revisiones, los tamaños, las posiciones de los tensores y el SHA-256 de cada intervalo. Estas son las huellas de los archivos completos de origen, que comprueba el generador del manifiesto.

| Revisión fijada | SHA-256 de `model.safetensors` |
| --- | --- |
| [Audio · e5d4bcf](https://huggingface.co/ltuncay/Audio-JEPA-base/tree/e5d4bcf5a3ce2ea48fb425869b5a1b68bf1a7017) | `bf1cf136e3307ea9e0cf1242e5edfc86d82708206d12f009d86e0b955f40633d` |
| [Vídeo · b3c1679](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256/tree/b3c1679b7c34d3255ef3547f27c7b226aefab26f) | `25466aef85727d16546c6cf8c99f12fcfad9cbca8225d45f23685e2e025b786b` |

En el navegador la comprobación se realiza **por bloque**, también al leer la caché. El [descargador](docs/web/jepa-weights.js) convierte los intervalos del manifiesto, cuyo extremo final es exclusivo, en [solicitudes HTTP de rango](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests). Exige `206 Partial Content`, un `Content-Range` congruente, la longitud exacta y el SHA-256 esperado. Si recibe el archivo entero mediante HTTP 200, cancela la respuesta. Hay hasta tres intentos por bloque, con un límite de 60 segundos sin recibir datos. Un fallo sin resolver detiene la inferencia.

### Consultar y borrar la caché

En **Analizar el montaje**, la [interfaz](docs/web/jepa-ui.js) muestra los bytes pendientes según el modo seleccionado. Si hay pesos en caché, pulsa **Borrar pesos guardados** y después **Confirmar borrado de la caché JEPA**. Se borran los bloques de ambos modelos en ese origen, también si estabas consultando solo el audio. Las tomas guardadas en el almacenamiento local y los pesos de escritorio se mantienen.

Los bloques verificados se guardan en IndexedDB, base `musicgenia-jepa-weights`, almacén `blocks`. Un bloque dañado se descarta y se vuelve a pedir. Si el navegador impide guardar datos, el cálculo puede continuar con los bytes verificados en memoria, pero otra sesión podría necesitar descargarlos de nuevo. El espacio disponible depende de las [cuotas y políticas de eliminación del navegador](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

Para depurar la integración, el mensaje `info` del *worker* devuelve en `a` y `v` los bytes asociados a claves presentes del manifiesto actual. La verificación del contenido ocurre al usar cada bloque. El mensaje `clear` vacía el almacén y devuelve los contadores actualizados.

## Cómo se calcula la afinidad

1. **Ventanas.** El [preprocesado](docs/web/jepa-signal.js) recibe tres pistas estéreo de 48 kHz y de 5 a 60 s. Mezcla a mono, aplica un filtro de 97 coeficientes y reduce a 16 kHz. Distribuye ventanas de 2,5 s que incluyen el final y se solapan si hace falta. Los segmentos exactamente iguales se codifican una sola vez. El máximo es de 24 ventanas por toma y 72 de audio en conjunto.
2. **Audio.** Una ventana contiene 40.000 muestras. La transformada de 2.048 puntos, el salto de 625 muestras y los 128 filtros mel producen 64 instantes útiles. El [codificador](docs/web/jepa-encoder.js) procesa 32 parches y promedia sus representaciones finales en un vector de 768 componentes.
3. **Imagen opcional.** Cada ventana visual aporta ocho fotogramas RGB de 80 × 80, tomados del recorte cuadrado central de la imagen en los tiempos del montaje. Los bloques de 2 × 16 × 16 forman 100 unidades con posición temporal y espacial. Tras 24 capas se obtiene un vector de 1.024 componentes. La resolución reducida ahorra cálculo frente a la configuración de 64 fotogramas a 256 × 256 y puede perder gestos pequeños o periféricos. La ejecución procesa primero el audio y después la imagen. Se carga una capa cada vez y se anticipa la siguiente.
4. **Predicción.** El [predictor](docs/web/jepa-head.js) centra y normaliza los vectores. Una regresión lineal regularizada estima el próximo vector de audio a partir del anterior. La variante audiovisual añade el vector visual del intervalo de destino y su cambio medio de píxeles. La música siguiente se reserva para comparar la predicción con la continuación real mediante el coseno entre vectores.
5. **Resultado.** Con imagen se combinan un 80 % del coseno audiovisual y un 20 % del temporal. Sin imagen se usa el temporal. En ambos casos se mezcla un 80 % de ese valor con un 20 % de similitud directa entre ventanas musicales consecutivas. Se promedian las transiciones y se transforma el intervalo de −1 a 1 en una puntuación de 0 a 1.

Las marcas de énfasis combinan el contraste entre representaciones visuales vecinas y el movimiento sostenido dentro de cada ventana. Se atenúan cambios globales de brillo, destellos y saltos aislados. Se conservan hasta tres marcas separadas por al menos 3,125 s. La resolución temporal aproximada es de 313 ms. En radio o sin movimiento suficiente la lista puede quedar vacía.

## Diferencias con el escritorio y límites

- Los codificadores comparten pesos y el predictor comparte parámetros con la [implementación Python](desktop/lab/head.py). La web usa muestras de la mezcla musical del navegador. El [programa de escritorio](desktop/jepa.py) lee WAV PCM16, decodifica vídeo con FFmpeg y añade penalizaciones por silencio y saturación. La decodificación, los recortes y el redondeo también pueden cambiar las puntuaciones.
- El *worker* exige el mismo número de ventanas de vídeo y audio cuando recibe imagen. Un fallo se comunica como error. El escritorio admite vídeo parcial y dispone de un modo degradado identificado.
- En el informe web, `seconds.total` incluye carga, verificación y cálculo dentro del *worker*. La interfaz añade `seconds.wall`, que también cuenta la preparación de las tres tomas y la lectura de los fotogramas. Conviene distinguir las medidas con caché vacía de las obtenidas al repetir la prueba.
- El predictor se ajustó con 45 transiciones sintéticas. En otras 15 transiciones, procedentes de cinco secuencias reservadas, identificó la continuación correcta entre tres en 10 casos con imagen y 6 con audio. Esta [prueba de funcionamiento](desktop/lab/evaluation.json) deja pendientes la preferencia humana, la claridad de la voz y la calidad artística en campañas reales.

## Reconstrucción y prueba de paridad

Desde la raíz del proyecto, usa un entorno de Python 3.12 con las [dependencias de escritorio](desktop/requirements.txt). Para recompilar el módulo hace falta Zig 0.13.0. La comparación emplea Node.js con WebAssembly SIMD. El uso normal de la web solo requiere el navegador.

**1. Preparar los archivos de origen.** Si ya dispones de los pesos, establece `MUSICGENIA_JEPA_DIR` en la carpeta que contiene `a/model.safetensors` y `v/model.safetensors`. El comando de preparación comprueba las huellas y descarga los archivos completos que falten. Esta instalación es independiente de IndexedDB.

```sh
python desktop/jepa.py --prepare
python artwork/jepa_manifest.py
python artwork/export_head.py
```

El [generador del manifiesto](artwork/jepa_manifest.py) valida los archivos y escribe `docs/web/jepa-weights.json`. El [exportador](artwork/export_head.py) transforma `desktop/lab/continuation.npz` en [continuation.bin](docs/web/continuation.bin), con 186.159 números de 32 bits en orden de filas y formato *little-endian*. El fichero de 744.636 bytes tiene SHA-256 `3260a6ee8c8839169ef76d4aabaabeaba75a88c1a769d7c4dce89e774d860781`.

**2. Compilar las operaciones del codificador.** La orden reproduce las opciones indicadas en el [código C](artwork/jepa-kernels.c).

```sh
zig cc -target wasm32-freestanding -O3 -msimd128 -ffp-contract=off -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=__heap_base -Wl,--export-memory -Wl,--strip-all -o docs/web/jepa-kernels.wasm artwork/jepa-kernels.c
```

**3. Comparar los vectores.**

```sh
python tests/jepa-parity.py
```

La [prueba](tests/jepa-parity.py) genera dos ventanas sintéticas de sonido y dos de imagen. El [proceso Node](tests/jepa-infer.cjs) verifica los bloques locales y ejecuta el mismo módulo WebAssembly de la web. Para cada ventana se divide la norma L2 de la diferencia por la norma L2 del vector de la [referencia de CPU](desktop/lab/cpu.py). El umbral es **0,0005 por ventana**. El peor error relativo observado en una ejecución fue **0,00001347**. Esta comprobación cubre los vectores de los codificadores. El transporte HTTP, IndexedDB y la selección musical requieren pruebas independientes.

## Alojamiento de la demostración

La demo se sirve como aplicación estática. El cálculo local evita contratar un servidor de inferencia y usar una clave de API. Persisten los costes de conexión y los recursos que aporta el dispositivo. Los pesos se descargan desde las revisiones públicas de Hugging Face y quedan fuera de la carpeta publicada.

GitHub Pages recomienda limitar el repositorio de origen a 1 GB, fija un máximo de 1 GB para el sitio publicado y establece un límite flexible de transferencia de 100 GB al mes. El alojamiento gratuito excluye el uso para operar un negocio en línea, comercio electrónico o sitios dedicados principalmente a facilitar transacciones comerciales u ofrecer software comercial como servicio. Para un despliegue comercial, revisa los [límites y condiciones de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) y elige un alojamiento compatible con el uso previsto.


## Prueba de cambio de material

En Edge se abrieron dos MP4 sintéticos de seis segundos, uno en movimiento y otro de color uniforme, y cuatro tonos WAV distintos. Con tres pistas idénticas entre pruebas, las afinidades audiovisuales pasaron de 0,53577 / 0,53203 / 0,50032 a 0,65264 / 0,64416 / 0,59058 al sustituir solo el vídeo. Las tres cifras de audio permanecieron iguales. Al recuperar el primer vídeo y sustituir solo el primer WAV, la primera afinidad pasó a 0,55316 y las otras dos se conservaron. Se verificó que el audio elegido en C coincidía muestra a muestra con el aplicado a B. Estas pruebas sirven para verificar el flujo de datos. No miden preferencia musical.

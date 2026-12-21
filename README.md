# MusicGenia Studio · Ritmo y Onda 98

![Selector de mesa y vinilo de Brava](showcase/inicio.jpg)

[**Abrir la demo web**](https://gfriv.github.io/musicgenia-studio/) · [Vídeo de 10 s con sonido](https://gfriv.github.io/musicgenia-studio/demo.mp4) · [Asistentes locales](DIRECTORES.md) · [JEPA en la web](JEPA-WEB.md) · [Plan de mejora](PLAN.md) · [Estudio de escritorio](desktop/README.md) · [Laboratorio JEPA](desktop/lab/JEPA.md) · [Créditos](docs/media/credits.md)

[**Grabar desde el móvil**](https://gfriv.github.io/musicgenia-studio/mobile.html) · [Código QR](docs/web/phone.svg) · [Estudio completo](https://gfriv.github.io/musicgenia-studio/?estudio=1)

<img src="showcase/movil.jpg" alt="Inicio del editor móvil" width="270"> <img src="showcase/edicion.jpg" alt="Música de un clip" width="270">

Desde un teléfono, la página principal abre la versión ligera. Pulsa **Grabar vídeo** o **Elegir de la galería**. La cámara depende del selector nativo. Si el navegador integrado en una red social da problemas, abre el enlace en Safari o Chrome. **Probar con este vídeo** usa la demo Azotea Club.

- Se montan hasta 15 segundos. Cambia la música y el tratamiento visual con **Brava**, **Ultramar** o **Luz baja**. Usa **Antes** para comparar con la toma original.
- En **Ajustar** puedes cambiar el fragmento, título, formato y encuadre. La mezcla de cámara requiere audio decodificable y un original de hasta 32 MiB y 90 segundos. Cuando no está disponible se usa solo la música.
- **Crear vídeo** exporta en el dispositivo. Mantén la pestaña visible. Se intenta MP4 y después WebM según el navegador, a 540 × 960 o 540 × 540 con opción de reintento a menor resolución. Comprueba el resultado y pulsa **Compartir** si aparece o **Descargar** antes de salir. No se sube el archivo a un servidor.
- La vista móvil no carga JEPA ni la biblioteca inicial del estudio. Los enlaces a vistas concretas y el parámetro `?estudio=1` abren el editor completo.

**Monta un vídeo al ritmo de la música.** La demo se abre en un plano de **Azotea Club**, una pieza vertical de 16 segundos con tres bandas sonoras originales. Usa Edge o Chrome reciente. Solo necesitas el navegador. Los archivos que importas se procesan en tu equipo.

[**¿Qué es esto?**](https://gfriv.github.io/musicgenia-studio/#que-es) abre la explicación interactiva con dos ejemplos de seis segundos, uno a partir de un MP3 y otro con vídeo. Puedes consultarla desde la bienvenida, las dos mesas de edición y el botón de ayuda de Clips.

La portada contiene un vinilo interactivo. Pulsa **Escuchar el tema** para probar Brava o **Abrir mis archivos** para importar material propio. La escucha se detiene al salir de la portada y no sustituye la pista del proyecto.

Al entrar, elige **Ritmo** para dar más espacio al vídeo o **Onda 98** para editar con el contador, el espectro y la estética de un reproductor de los noventa. Pulsa el logotipo de MusicGenia para cambiar de diseño sin perder la posición ni el trabajo. Si marcas **No mostrar al iniciar**, se abrirá directamente la última mesa elegida en ese navegador.

| Ritmo | Onda 98 |
|---|---|
| ![Ritmo, edición sobre la onda de Brava](showcase/ritmo.jpg) | ![Onda 98, panel metálico con espectro](showcase/onda.jpg) |

El analizador de Onda 98 calcula las frecuencias a partir de las pistas de la mezcla seleccionada antes del limitador final. El deslizador de la parte superior permite buscar un instante. En móvil se puede usar la barra bajo la onda. Si has activado la reducción de movimiento, el espectro se actualiza al pausar o mover la posición.

## Montaje al ritmo de una canción

[**Probar Montaje**](https://gfriv.github.io/musicgenia-studio/#montaje) · [Ejemplo creado desde un MP3](https://gfriv.github.io/musicgenia-studio/clips/sonido.mp4) · [Ejemplo con vídeo](https://gfriv.github.io/musicgenia-studio/clips/montaje.mp4) · [Dos plantillas de ejemplo en ZIP](https://gfriv.github.io/musicgenia-studio/clips/plantillas.zip)

1. Abre un vídeo o una canción de entre 5 y 60 segundos. En **Clips**, elige el tramo, pulsa **Montaje** y reproduce. Con un vídeo puedes combinar el metraje con animaciones. Si solo tienes una canción, prueba Casete y Ruta.
2. Cambia entre **Suave**, **A compás** y **Rápido**. **Otra versión** genera una variación de los cortes y los estilos. Estas acciones sustituyen la secuencia completa. Usa la flecha de deshacer de la tira de escenas para recuperar la anterior. **Ver antes** compara el montaje con el diseño de una sola escena y conserva el punto de escucha.
3. Pulsa una escena en la tira de miniaturas para cambiar su diseño y color. Arrastra la unión entre escenas para cambiar la entrada. El imán busca un ataque en un margen de 400 ms. Puedes desactivarlo o mantener Alt al arrastrar. Las flechas junto a **Entrada** mueven el corte un fotograma. El contador de Montaje mide el tiempo desde el inicio del fragmento. La onda inferior representa la pieza completa.
4. Usa **Dividir** en la posición de escucha. Si el corte quedaría demasiado cerca de un extremo, se propone el centro de la escena. Elige Corte, Barrido, Fundido o Iris para la entrada de cada escena después de la primera. En **Texto**, activa **Texto propio en esta escena** para darle un mensaje distinto. El tipo de letra, la altura y el espectro son comunes al clip.
5. Con **Plantilla** puedes descargar el diseño y volver a aplicarlo en otro proyecto. Descomprime los ejemplos antes de abrir un JSON. Por defecto, la plantilla omite los títulos. El editor ajusta los tiempos a la nueva duración y permite acercarlos a los golpes. Las escenas que necesiten imágenes se sustituyen por animaciones si el nuevo proyecto solo tiene audio. Para guardar también los originales, el sonido y la edición de B, usa el archivo de proyecto .ritmo.
6. **Exportar clip** entrega el vídeo con la toma elegida. **Paquete** incluye las portadas, los formatos elegidos y una tabla de escenas con tiempos relativos al clip. Comprueba los textos y los cortes entre palabras antes de publicar.

El [motor de montaje](docs/web/arrange.js) analiza la señal, las marcas, los cortes de plano y las zonas de voz y subtítulos disponibles. Optimiza la posición conjunta de los cambios visuales sin reordenar el metraje ni cortar la canción entre escenas. Admite hasta doce escenas por clip. Las sugerencias son editables y pueden requerir correcciones, sobre todo cuando hay voz y música en la misma pista. No requiere descargar modelos. En equipos con poca memoria, la primera reproducción de una animación puede tardar en arrancar.

## Clips para redes

[**Abrir Clips**](https://gfriv.github.io/musicgenia-studio/#clips) · [Vinilo](https://gfriv.github.io/musicgenia-studio/clips/vinilo.mp4) · [Órbita](https://gfriv.github.io/musicgenia-studio/clips/orbita.mp4) · [Tríptico](https://gfriv.github.io/musicgenia-studio/clips/triptico.mp4)

![Editor de Clips y sus opciones de montaje](showcase/clips.jpg)

**Prueba con una canción.** Pulsa **Importar**, abre tu MP3 o WAV como música y elige **Clips**. Los ejemplos Vinilo y Órbita se generaron en la web con el archivo «Brava», sin vídeo de entrada. Las animaciones reaccionan a las frecuencias y los acentos de la mezcla. También puedes probar Relieve y Estampa. Con metraje, prueba Cartel, Tríptico, el negativo de Película y el collage a dos tintas de Eco.

1. En **Fragmento** elige la duración. El editor busca hasta tres intervalos distintos. Compara los motivos y escucha cada uno. Arrastra la selección sobre la onda para desplazarla y ajusta el inicio fotograma a fotograma con las flechas junto al contador. **Todo** usa la duración del montaje actual.
2. En **Diseño** prueba una escena, un color y un formato. En **Texto** escribe las dos líneas, cambia su altura o quítalas. Puedes activar el espectro y la pulsación del título por separado. El reproductor de Clips trabaja con la toma que estabas escuchando. Al volver conserva la posición de la mesa.
3. **Portada PNG** guarda el fotograma que ves. **Exportar clip** descarga un vídeo. **Paquete** previsualiza varios encuadres y genera un ZIP con vídeo y portada por cada formato seleccionado. Si incluyes subtítulos, también entrega los SRT y VTT del tramo, con tiempos desde cero. Para conservar el diseño de B, vuelve a la mesa y guarda el proyecto .ritmo.
4. Si hay voz, comprueba los dos extremos. La selección usa la energía, los ataques, los cortes, los intervalos de voz estimados y los subtítulos disponibles. Puede empezar a mitad de una frase. Revisa también que el texto no tape la cara en cada formato.

| Formato | Píxeles |
|---|---|
| 9:16 | 720 × 1280 |
| 4:5 | 864 × 1080 |
| 1:1 | 1080 × 1080 |
| 16:9 | 1280 × 720 |

La edición de clips funciona sin descargas de modelos ni envíos de material. El navegador prepara los vídeos del ZIP en serie. El tiempo y el uso de memoria aumentan con el número de formatos y la duración. En equipos limitados, prueba primero con seis segundos y un formato.

## Una prueba de un minuto

1. **Secuencia.** Toca el vídeo para escuchar. Páralo en el cambio de plano. Arrastra la onda para adelantar o retrasar la música, hasta dos segundos. Cada paso equivale a 40 ms en la cuadrícula de 25 fps. **Al pulso** acerca el ataque detectado más próximo. El ajuste queda reflejado en B. **Aplicar** sale de la escucha en bucle y **Deshacer** revierte el cambio.
2. **Teclas.** Pulsa **Golpe** al ver el giro. Los otros tres botones hacen una subida que culmina en el punto marcado, un hueco breve o un cierre con cola. Las teclas 1 a 4 funcionan durante la reproducción. El icono de lista muestra los acentos para escucharlos o eliminarlos.
3. **Prueba musical.** Las letras junto a las carátulas seleccionan canciones. En Azotea Club son *Brava*, *Ultramar* y *Luz baja*. **A ciegas** reproduce cuatro segundos en orden aleatorio con sonoridad igualada. Revela el orden y pulsa la toma que prefieras para incorporarla. Con una sola canción puedes probar dos variaciones sintetizadas.
4. **Formato** permite editar el rótulo, mover el centro del recorte, usar guías y elegir 9:16, 4:5, 1:1, 16:9 u original. El título dura toda la pieza. Las guías solo aparecen en el monitor. Pulsa **Exportar** para obtener el vídeo con la mezcla, el WAV o un ZIP con las pistas, los ajustes y los créditos.
5. **Estudio → Asistente.** Prueba «Golpe en 6,5 s», «Adelanta 3 fotogramas» o «Baja 3 dB del segundo 4 al 9». Las reglas funcionan al instante. [SmolLM2 y Qwen2.5](DIRECTORES.md) son opcionales, clasifican peticiones de edición y muestran la propuesta antes de aplicarla. Empieza por SmolLM2 si tienes poca memoria. Cada modelo se descarga solo si lo activas.
6. **Estudio → Comparar** permite contrastar la referencia fija A, la mezcla de trabajo B y, cuando está disponible, la toma JEPA C. Estas letras identifican versiones del montaje. Las carátulas de Teclas seleccionan la fuente musical.

![Teclas con tres discos, cuatro pulsadores de acento y selección multipista](teclas.png)

**Para preparar una presentación**, carga los modelos por separado antes de empezar. Si usas archivos propios, guarda un proyecto **.ritmo** antes de cerrar la pestaña. Los modos de navegación privada y las cuotas de disco pueden limitar la caché.

## Probar JEPA con tu propio vídeo

1. Suelta tus archivos en el editor o pulsa **Importar**. Selecciona un vídeo de 5 a 60 segundos y añade un WAV o MP3 en **Música para el montaje**. Elige si quieres conservar la voz y el ambiente originales. Para analizar la banda sonora que ya lleva el vídeo, usa **Analizar como música** sin añadir otra pista. En este modo la voz y la música del vídeo se analizan juntas.
2. En **Comparar más canciones con JEPA** puedes añadir dos alternativas. Si solo aportas una canción, escucharás ese original y dos cambios de arreglo en la zona seleccionada. También puedes abrir un archivo de audio sin imagen.
3. Pulsa **JEPA → Analizar ahora**. Elige vídeo y música o solo música. Revisa la descarga antes de iniciar. Los modelos requieren **1,56 GB** en conjunto, o **342 MB** para audio. El navegador verifica y conserva los bloques si dispone de espacio. La CPU de tu equipo hace el cálculo sin instalar programas ni contratar un servidor. La primera ejecución puede tardar varios minutos. Minimiza el progreso para editar mientras calcula. Si cambias la mezcla, JEPA ofrece recuperar la versión analizada antes de incorporar una toma.
4. Escucha las tres tomas. **Informe** muestra la comparación audiovisual y la estimación de solo audio. **Aplicar toma C** incorpora la versión elegida a B. Guarda el proyecto o exporta antes de cerrar. Los resultados son experimentales.

El [método y la prueba de paridad](JEPA-WEB.md) explican qué parte se calcula en directo. También hay una escucha precalculada para cada demo original, disponible sin descargar los modelos.

## De un anuncio de 30 segundos a una versión de 15

1. **Escucha el original.** Pulsa el nombre del proyecto en la cabecera y elige **Vértice → Estudio**. Pulsa **Espacio** para reproducir y alterna entre **Plato 3D** y **Vídeo**. Alterna **A · Base** y **B · Estudio** sobre el mismo plano. A se mantiene fija para ese proyecto y duración. B recoge tus cambios.
2. **Prueba los cierres antes de recomponer.** Con la composición original de 30 s, abre **JEPA → Escuchar análisis precalculado**. Escucha **Actual**, **Ascendente** e **Íntima**. Pulsa una marca para revisar el movimiento. En **Comparar → Escucha a ciegas** puedes ocultar el orden. Para conservar una alternativa, pulsa **Aplicar toma C**. El cambio queda limitado a los segundos 21 a 30.
3. **Guarda el montaje largo.** En **Tomas**, dale un nombre y pulsa **Guardar B**. Elige **15 s** junto al título. Arrastra sobre los fotogramas o las ondas, activa **Repetir selección** y pulsa **Recomponer**. Escucha ambos lados del empalme.
4. **Deja sitio a la voz.** En **Asistente**, escribe «Baja 3 dB del segundo 4 al 9». En **Mezcla** ajusta **Bajo la voz** y pulsa **Aplicar**. Vuelve a comparar A y B. El monitor iguala la sonoridad para la escucha y la exportación conserva los niveles del montaje.
5. **Entrega la versión elegida.** Desactiva los solos o silencios que hayas usado para revisar pistas. Selecciona A, B o C y pulsa **Exportar**. Escucha el resultado y comprueba la última palabra y el cierre musical.

Si ya habías editado la demo, guarda tu toma antes de pulsar **Restaurar proyecto inicial** en Tomas. El catálogo también incluye **Extremadura** para turismo, **Impulso** para deporte, **El umbral** para tráiler y **Café Bruma** para radio. En esta última, **Asistente → Segunda voz** cambia la locución del eslogan.

## Cómo usar la mesa

### Plato 3D y mandos

El [tocadiscos](docs/web/deck.js) se dibuja en WebGL con [Three.js](docs/web/three.mjs). El vinilo gira durante la escucha y el brazo sigue el avance de la pieza. Arrastra el vinilo hacia delante o hacia atrás para buscar un instante. Una vuelta equivale a 1,8 segundos. Si estaba sonando, al soltarlo se reanuda la escucha. Usa el botón de órbita para cambiar el ángulo. Puedes alternar entre **Plato 3D** y **Vídeo**, o **Portada** en radio, sin perder el punto de escucha. La exportación de vídeo utiliza las imágenes del montaje.

Si WebGL no se inicia, el monitor muestra una [imagen fija del tocadiscos](docs/web/deck.jpg). La preferencia de movimiento reducido del sistema desactiva el giro del disco, la animación de entrada y la inclinación con el puntero. Para comparar niveles, consulta las medidas de **Comparar**. Las agujas responden al nivel RMS de los dos canales de la mezcla y al volumen de escucha.

Los mandos de **Música** se renderizaron con Blender Cycles. El [archivo de creación](artwork/mgknob.py) genera la imagen del mando y el navegador utiliza el [PNG preparado](docs/web/knob.png). Puedes arrastrar en diagonal, mantener **Mayús** para afinar, usar las flechas con el mando enfocado o hacer doble clic para restablecerlo. La demo funciona sin instalar Blender.

| Control | Ajuste disponible |
| --- | --- |
| **Música** | Elige estilo y textura entre Original, Pulso, Ambiental, Acústica y Mínima. Ajusta el tempo de 60 a 180 BPM, la energía del 0 al 100 % y el *swing* del 0 al 60 %. Pulsa **Componer** o usa el dado para otra variación. |
| **Mezcla** | Música, voz y efectos de −24 a +8 dB por pista. Reducción bajo la voz de 0 a 24 dB. Cambio en la selección de −18 a +8 dB. Fundidos de entrada y salida de la música de 0 a 5 s, calidez y amplitud estéreo. |
| **Montaje** | Selección mínima de 0,25 s. El imán ajusta los extremos a cortes y marcas cercanos. **S** aísla una pista y **M** la silencia. **Restaurar mezcla** conserva la composición y elimina los ajustes de nivel, fundidos, solos y silencios. |
| **Tomas** | Guarda hasta 12 configuraciones por proyecto, con nombres de hasta 38 caracteres. Puedes conservar B o una alternativa C. **Restaurar proyecto inicial** recupera los ajustes de partida. |

**Duraciones.** Puedes elegir la duración original y los cortes de 6, 10 o 15 s que quepan en la pieza. Cada duración recuerda su selección, marcas, arreglos y cambios de nivel por zonas. Los controles generales de composición y mezcla se comparten al cambiar de duración. Guarda una toma si quieres recuperar toda la configuración. Los cortes breves conservan el principio y el final del material. Revisa las frases que atraviesen la unión.

**Atajos.** Fuera de los campos de edición, **Espacio** reproduce o pausa, **←** y **→** desplazan un segundo y la tecla **M** añade o retira una marca en el cabezal. Un doble clic sobre una marca la elimina. **Ctrl + Z** deshace y **Ctrl + Y** o **Ctrl + Mayús + Z** rehacen. También puedes usar **⌘ + Z** y **⌘ + Mayús + Z**.

## Afinar el montaje para redes

- **Sincronizar** compara los cambios de plano con los ataques de la música y propone un desplazamiento global de hasta dos segundos. Puedes cambiar los acentos, comparar el antes y el después y descartar el ajuste. Los milisegundos miden proximidad al ataque. Decide escuchando si el resultado mejora la pieza.
- **Fragmento** permite elegir qué parte de la canción entra en el vídeo y buscar un tramo con más energía. **Extender** repite música con fundidos si falta material. Cuando hay pulso suficiente, intenta cerrar el bucle en compases de cuatro tiempos. Escucha las uniones si hay voz cantada o cambios de armonía.
- **Subtítulos** permite escribir, importar SRT o VTT y preparar un borrador local con Whisper opcional. Revisa el texto y los tiempos antes de exportar. El resaltado por palabra se estima a partir de la duración de cada frase. [Guía de subtitulado](SUBTITULOS.md).

## Importar, guardar y exportar

- En **Importar**, usa vídeo o audio de al menos 5 s. Si dura más de 60 s, se trabaja con el primer minuto. El límite es de 150 MB por archivo que se decodifique como audio. Puedes aportar locución, efectos y música de referencia por separado.
- Si el vídeo ya contiene música y tienes las pistas independientes, elige **Ignorar y usar pistas separadas**. Para conservar voz y ambiente juntos usa **Conservar voz y ambiente**. Una mezcla final requiere separación previa para sustituir únicamente la música.
- El menú del nombre del proyecto permite **Guardar proyecto** (Ctrl/Cmd + S) y **Abrir proyecto** (Ctrl/Cmd + O). También puedes arrastrar un archivo **.ritmo** al editor. Guarda antes de recargar o cerrar la pestaña.
- Con archivos propios, el proyecto incluye **los originales completos**, incluso los fragmentos recortados y las pistas silenciadas, además de B, las tomas y los subtítulos. Para compartir únicamente el resultado, exporta el vídeo o el WAV. En los ejemplos se guardan los ajustes de B y se recupera el material del catálogo.
- Los archivos propios se procesan en tu dispositivo. Las configuraciones de las demos se guardan en el almacenamiento local del navegador cuando está disponible. El alojamiento recibe las solicitudes de la página y de sus recursos públicos.
- **Mezcla WAV** entrega audio estéreo de 16 bits a 48 kHz. El **ZIP** incluye la mezcla, las tres pistas, los ajustes y medidas en JSON y los créditos. **Vídeo** está disponible para proyectos con imagen. Con codificación H.264 y AAC disponible en WebCodecs, se genera un MP4 a 25 fotogramas por segundo con el encuadre, el título y los subtítulos. Como alternativa, se graba en tiempo real en MP4 o WebM según el navegador. En ese caso mantén la pestaña visible y comprueba la duración. Puedes cancelar el proceso.

## Web y escritorio

| Función | Web | Escritorio |
| --- | --- | --- |
| Composición | Síntesis musical en JavaScript y mezcla con Web Audio | Motor de composición en Python |
| Material propio | Vídeo, audio y pistas separadas | También separación de una mezcla final con MRX |
| Asistente | Reglas en español, SmolLM2 135M y Qwen2.5 0.5B opcionales | Reglas y propuestas opcionales con Granite |
| ACE-Step 1.5 Turbo | Una toma ya generada para Vértice, accesible desde el selector de motor en **Música** | Generación local con los pesos descargados |
| V-JEPA 2 y Audio-JEPA | Inferencia en WebAssembly sobre material nuevo y cinco ejemplos precalculados | Análisis de archivos nuevos y predictor entrenable |
| Entrega | WAV, ZIP y grabación MP4 o WebM | WAV, ZIP y MP4 mediante FFmpeg |

**Qué mide JEPA.** El análisis en vivo procesa la pista musical del montaje y los fotogramas de tu vídeo. Únicamente los [informes de ejemplo](docs/media/web-lab.json) corresponden a los instrumentales originales de 30 s antes de comprimirlos para la web. El predictor estima la continuidad musical y, cuando hay vídeo, el ajuste al movimiento. Las marcas son sugerencias para revisar por oído y por imagen. Al cambiar la composición, solicita un análisis nuevo.

El predictor ligero se entrenó con 45 pares de secuencias sintéticas. Acertó 10 de 15 transiciones reservadas, frente a 6 de 15 sin imagen. Esta prueba técnica tiene un alcance limitado. El [método](desktop/lab/JEPA.md) y el [plan de mejora](PLAN.md) detallan cómo contrastarlo con preferencias de escucha, inteligibilidad y tiempo de edición.

## Ejecución y despliegue

La carpeta `docs` contiene la aplicación estática. Desde la raíz del repositorio puedes servirla en tu equipo con Python.

```sh
python -m http.server 8782 --bind 127.0.0.1 --directory docs
```

Abre [la dirección local](http://127.0.0.1:8782/). Para reproducir la publicación en GitHub Pages elige la rama `main` y la carpeta `/docs`.

La [guía de escritorio](desktop/README.md) explica cómo iniciar el servidor local. Los motores opcionales y sus pesos se instalan por separado. La [guía de descarga](desktop/INSTALACION.md) documenta tamaños y comprobaciones. Los adaptadores remotos están desactivados de forma predeterminada.

### Comprobar el motor de música

Desde la raíz del proyecto, ejecuta `node tests/score.test.cjs` con Node.js 20 o posterior. La [prueba del sintetizador](tests/score.test.cjs) verifica el formato de audio, los ataques del ritmo, las variaciones de textura y la firma de cuatro notas al cambiar de duración. Para evaluar si un cierre funciona musicalmente, prueba la escucha a ciegas con la imagen.

También puedes ejecutar las comprobaciones siguientes desde la raíz del proyecto. Las pruebas de navegador requieren Playwright para Python con Edge en Windows o Chromium en Linux para la interfaz.

- `node tests/sequence.test.cjs` verifica el desplazamiento, los acentos, el pulso, el procesado, la referencia fija y la equivalencia del audio al elegir una toma.
- `python tests/ritmo-ui.py --movie` recorre los tres modos, la comparación, la importación, las exportaciones y el diseño móvil. Verifica píxeles del título en un vídeo cuadrado. Abre un navegador aislado.
- `node tests/arrange.test.cjs` verifica las propuestas de montaje e imán. `python tests/montage-ui.py --movie` prueba el editor, la aplicación de plantillas entre proyectos, dos vídeos y una exportación ZIP con tabla de escenas.
- `node tests/highlights.test.cjs` prueba los fragmentos sugeridos, los silencios, la voz, los subtítulos y la respuesta del espectro.
- `python tests/clips-ui.py --movie` prueba las escenas, la importación de un MP3, el ZIP, la reapertura del proyecto y la correspondencia entre portada y vídeo. `python tests/video-scenes.py` comprueba los tiempos de las escenas. Para las pruebas de vídeo instala NumPy e imageio-ffmpeg.
- `python tests/project-ui.py --movie` prueba las dos mesas, preferencias, espectro, extensión de una canción, guardado y reapertura de archivos, subtítulos en el MP4 y tamaños de pantalla.
- `node tests/autosync.test.cjs` y `node tests/subtitles.test.cjs` comprueban la sincronización y la gestión de subtítulos.
- `python tests/video-export.py msedge` comprueba la sincronía de imagen y audio con FFmpeg. Requiere NumPy e imageio-ffmpeg.
- `python tests/cuts-browser.py --channel msedge` contrasta el detector con cortes conocidos. Puede omitir cambios graduales o confundir un flash con un corte.
- `python tests/directors-edge.py --download --only smol` descarga el modelo pequeño y prueba las órdenes del asistente. Consulta [las condiciones de la prueba](DIRECTORES.md).

## Licencias y créditos

- El panel, el espectro y los controles de Onda 98 son diseños propios. La tipografía [Oxanium](docs/web/Oxanium-OFL.txt) se incluye con su licencia SIL OFL 1.1.
- [Metraje de Azotea Club y condiciones de Mixkit](docs/media/ritmo-credits.md). Las canciones se sintetizan desde cero con [el generador incluido](artwork/azotea.py).
- El código original del prototipo se publica bajo [MIT](LICENSE). Conserva los [créditos y referencias de las piezas](docs/media/credits.md) al reutilizar los montajes. Para **Extremadura**, incluye los nueve créditos y sus enlaces.
- La interfaz incorpora [Three.js bajo MIT](docs/web/three-license.txt), [Lucide](docs/web/lucide.txt) y [fflate bajo MIT](docs/web/fflate-LICENSE.txt).
- Las tipografías de la mesa usan la licencia SIL Open Font License 1.1. Consulta los textos de [Barlow Condensed](docs/web/Barlow-OFL.txt), [Archivo](docs/web/archivo-OFL.txt), [DM Sans](docs/web/dm-sans-OFL.txt), [Fraunces](docs/web/fraunces-OFL.txt) e [IBM Plex Mono](docs/web/fontibmplexmono.txt).
- Para los motores opcionales, consulta la [licencia de MRX](desktop/support/MERL-LICENSE.md) y las fichas de [ACE-Step](https://huggingface.co/Serveurperso/ACE-Step-1.5-GGUF), [Granite](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF), [V-JEPA 2](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256) y [Audio-JEPA](https://huggingface.co/ltuncay/Audio-JEPA-base).

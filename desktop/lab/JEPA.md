# Cómo se comparan las tres versiones

Este laboratorio es experimental. Dos codificadores congelados y un predictor propio puntúan la continuidad de cada pieza. En vídeo, el predictor también observa la imagen del intervalo que se quiere sonorizar. El resultado orienta una escucha comparativa. Una diferencia pequeña entre versiones no demuestra una preferencia artística ni la idoneidad de una obra para una campaña.

## Ejecución local

Desde MusicGenia, con Python 3.12, NumPy, SciPy e imageio-ffmpeg. La instalación inicial de pesos usa requests. La inferencia normal funciona sin Internet.

    python jepa.py --prepare
    python jepa.py media/car.mp4 carpeta
    python jepa.py - carpeta

La carpeta debe contener v0.wav, v1.wav y v2.wav de idéntica duración, PCM16 estéreo a 48 kHz. Duraciones habituales de 15 o 30 s. Se admiten de 5 a 60 s. El guion indica una pieza de radio. El proceso escribe scores.json de forma atómica. Los índices empiezan en cero.

* **scores** contiene tres puntuaciones de 0 a 1. No son probabilidades. **best** selecciona el máximo. Un empate exacto favorece el primer índice.
* **real** exige los dos codificadores si se solicita imagen y solo Audio-JEPA cuando se elige radio. **encoders**, **seconds**, **windows** y **video_windows** detallan la ejecución.
* **emphasis** propone de uno a tres momentos de énfasis musical en segundos desde el comienzo de la pieza. En radio, sin codificación visual o sin acción perceptible devuelve una lista vacía. Estas marcas no modifican las tres puntuaciones.
* **details** avisa si el vídeo resulta parcial o las puntuaciones están muy próximas. Si la imagen no puede procesarse, se mantiene la estimación de audio y se declara real=false. Si falta el predictor o el modelo sonoro, una heurística de energía y movimiento devuelve real=false. Los WAV mal formados detienen la operación.

La opción --prepare instala y verifica 1,646 GB en %LOCALAPPDATA%/MusicGenia/jepa. La variable MUSICGENIA_JEPA_DIR permite cambiar este directorio. Se verifican tamaño y SHA-256 antes de instalar. No se ejecutan scripts descargados. Para limitar el consumo se recorren los pesos capa a capa, primero audio y después imagen. El motor normal usa NumPy. MUSICGENIA_THREADS permite ajustar sus hilos, cuatro por defecto. MUSICGENIA_JEPA_ENGINE=torch activa la implementación alternativa con PyTorch y safetensors.

## Procedencia

| Componente | Pesos y revisión | Código de referencia |
|---|---|---|
| Audio-JEPA-base | [ltuncay, MIT](https://huggingface.co/ltuncay/Audio-JEPA-base/tree/e5d4bcf5a3ce2ea48fb425869b5a1b68bf1a7017) | [Código publicado con los pesos, MIT](https://huggingface.co/ltuncay/Audio-JEPA-base/blob/main/CODE_LICENSE) |
| V-JEPA 2 ViT-L/16 | [FAIR, Meta, MIT](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256/tree/b3c1679b7c34d3255ef3547f27c7b226aefab26f) | [Repositorio de Meta, MIT y componentes de terceros](https://github.com/facebookresearch/vjepa2), [Transformers, Apache 2.0](https://github.com/huggingface/transformers/tree/main/src/transformers/models/vjepa2) |

Los identificadores exactos, tamaños y huellas están en encoders.py. Los pesos de terceros se obtienen directamente de sus autores, fuera de la carpeta de la aplicación.

## Qué aprende el predictor

1. Audio-JEPA-base transforma cada ventana de 2,5 s en 768 valores. El audio se mezcla a mono y se filtra antes de reducirlo a 16 kHz. Se calculan 128 bandas mel, FFT de 2048 muestras y salto de 625. Se conservan 64 tramas completas para los parches de 16 × 16 y se promedian las salidas de la última de las 12 capas. Es la versión de AudioSet a 16 kHz con 200 000 pasos, que exporta el codificador estudiante.
2. V-JEPA 2 transforma cada intervalo en 1024 valores mediante sus 24 capas. Para poder usar CPU con 8 GB se emplean ocho fotogramas de 80 × 80, con recorte central, parches de 2 × 16 × 16 y posiciones rotatorias adaptadas a la cuadrícula. Esta resolución reducida difiere de los 64 fotogramas de 256 × 256 recomendados por el autor. Puede perder movimientos finos y elementos periféricos. Se calcula también el cambio medio entre fotogramas. Si la duración no es múltiplo de 2,5 s se solapan ventanas para incluir el final.
3. La cabeza temporal predice el siguiente vector musical a partir del anterior. La audiovisual añade el vector visual del intervalo de destino y su cambio de píxeles. La música siguiente queda fuera de las entradas. Las dos usan regresión lineal regularizada con penalización 0,35, formulación dual y vectores centrados con estadísticas de entrenamiento. Se comparan vectores de audio en un mismo espacio, tras la proyección aprendida. Los predictores de preentrenamiento originales no se usan aquí.
4. El coseno entre predicción y continuación se promedia entre transiciones. En vídeo se combina un 80 % del predictor audiovisual con un 20 % del temporal. Después se reserva un 20 % de la puntuación a la continuidad directa entre ventanas de audio. Se transforma el resultado de [-1, 1] a [0, 1] y se penalizan silencios y saturación. Si faltan intervalos de vídeo, el peso audiovisual disminuye en proporción a las transiciones cubiertas.

## Dónde probar un acento

El contraste entre vectores normalizados de V-JEPA 2 de ventanas vecinas identifica los tramos de mayor cambio visual. Dentro de cada intervalo se mide cuánto cambia la luminancia entre fotogramas, restando el cambio global del brillo y limitando el peso de píxeles extremos. Se descartan los destellos que vuelven de inmediato a la misma imagen y los saltos aislados sin apoyo temporal. Se combina un 70 % de movimiento sostenido con un 30 % de incremento de actividad para localizar un posible acento.

El contraste de V-JEPA 2 pondera los máximos locales. Se conservan hasta tres con separación mínima de 3,125 s y una intensidad relativa de al menos el 45 % del mayor máximo. El resultado se ordena cronológicamente. Con 3,2 fotogramas por segundo la resolución es de unos 313 ms. Conviene acercar cada marca al pulso musical al editar. Puede confundirse un movimiento de cámara con una acción significativa. Se comprobó que la imagen fija, un único corte sin movimiento posterior y un destello de un fotograma no generan acentos en las pruebas sintéticas.

## Reproducir el ajuste

    python lab/train.py

El entrenamiento requiere también PyTorch y safetensors. La semilla 370137 determina 20 secuencias originales de diez segundos. Cada una tiene cuatro intervalos de notas sintetizadas, percusión y figuras geométricas de velocidad variable. La densidad musical y el movimiento comparten tres niveles. No se leen canciones, vídeos de la aplicación ni archivos del usuario. La división por secuencia reserva las últimas cinco antes del ajuste. Las matrices intermedias se escriben en tmp/mg_jepa junto a la carpeta MusicGenia. La opción --fit-only reutiliza esos vectores.

Se ajustan 45 transiciones. En cada una de las otras 15 se intenta reconocer la continuación entre la correcta y dos de otras secuencias reservadas, tomadas en el mismo intervalo. La cabeza audiovisual acierta 10 de 15 y la temporal 6 de 15. El coseno medio audiovisual es 0,801. Al intercambiar los vídeos baja a −0,355. Al anular solo la representación visual y conservar la señal de movimiento baja a 0,608. Los valores completos se guardan en evaluation.json.

Es una prueba de funcionamiento con solo cinco secuencias independientes y una relación entre sonido e imagen creada expresamente. No establece una tasa de éxito fuera del simulador. Una validación útil requeriría material con licencias adecuadas, separación por proyecto y artista, comparación con energía y ritmo sin JEPA y escucha a ciegas.

## Comprobaciones en el equipo de desarrollo

En Windows, con CPU y cuatro hilos, una prueba de 30 s con tres versiones musicales y el vídeo del coche tardó 24,94 s y devolvió 0,55203, 0,55298 y 0,55296. La diferencia es demasiado pequeña para recomendar una versión con confianza. Los acentos propuestos estaban a 3,438, 10,312 y 20,938 s. Las mismas tres pistas en modo radio tardaron 4,30 s y dieron 0,56543, 0,56433 y 0,56253, sin acentos visuales. La prueba audiovisual con los primeros 15 s tardó 16,74 s y conservó las dos primeras marcas. Son tiempos internos observados, sujetos a carga y caché. Con una carpeta de pesos vacía se verificó la declaración de modo degradado.

Las dos implementaciones propias, NumPy y PyTorch, coincidieron en una secuencia sintética reservada con error relativo L2 inferior a 0,00002 en cada codificador. Esta comprobación mide la consistencia entre implementaciones locales. No demuestra equivalencia con la inferencia de referencia a resolución completa.

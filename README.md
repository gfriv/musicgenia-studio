# MusicGenia Studio

[**Abrir la demo en el navegador**](https://gfriv.github.io/musicgenia-studio/) · [Instalar el estudio de escritorio](desktop/README.md) · [Laboratorio JEPA](desktop/lab/JEPA.md) · [Créditos](docs/media/credits.md)

Prototipo independiente para adaptar la música de un anuncio cuando el cliente cambia la duración, la locución o el cierre. Permite conservar las partes aprobadas y comparar las alternativas sobre la misma imagen. Este repositorio no representa un producto oficial de la Universidad de Extremadura ni de los titulares de marcas o materiales de muestra.

![Edición web del estudio](estudio.png)

## Una prueba en dos minutos

1. Abre **Vértice**, reproduce el anuncio y alterna A y B. A aplica una atenuación estándar bajo la voz. B aplica los ajustes del estudio. La escucha iguala la sonoridad entre versiones. La mezcla exportada conserva su nivel.
2. En **JEPA**, pulsa **Comparar tres tomas**. Salta a las marcas de movimiento, escucha los tres cierres y prueba el orden aleatorio en **Comparar**.
3. En **Asistente**, escribe «Haz una versión de 15 segundos, que la música crezca al aparecer el coche y que la voz quede clara». La aparición del coche está marcada previamente en esta demo. Para otra escena puedes indicar tiempos exactos.
4. Selecciona un tramo de la onda, pulsa **Recomponer** y escucha el empalme. Para indicar un cambio de nivel, prueba «Baja 3 dB del segundo 4 al 9». Usa Ctrl + Z para deshacer.
5. En **Cambiar**, elige una pieza nueva sintetizada en el navegador o escucha la toma de Vértice producida con ACE-Step. Exporta una mezcla, sus pistas o el vídeo terminado.

El catálogo también incluye **Extremadura** para turismo, **Impulso** para deporte, **Café Bruma** para una segunda locución de radio y **El umbral** para edición de tráiler.

## Dos formas de trabajar

| Función | Web | Escritorio |
| --- | --- | --- |
| Composición y mezcla | Síntesis JavaScript y Web Audio | Motor de composición en Python |
| Material propio | Vídeo, audio y pistas independientes, hasta 60 s | También separación de una mezcla final con MRX |
| Asistente | Órdenes en español mediante reglas | Reglas y propuestas opcionales de IBM Granite |
| ACE-Step 1.5 Turbo | Una toma ya generada para Vértice | Generación local con los pesos descargados |
| V-JEPA 2 y Audio-JEPA | Análisis precalculados de los cinco ejemplos | Inferencia sobre archivos nuevos y predictor entrenable |
| Entrega | WAV, ZIP y grabación MP4 o WebM según el navegador | WAV, ZIP y MP4 mediante FFmpeg |

Las órdenes de la edición web se interpretan con reglas. La señal se procesa en el navegador, sin clave de API ni subida de los archivos personales a un servicio de análisis. El alojamiento recibe las peticiones normales de la página y sus recursos públicos. Exporta el material importado antes de cerrar o recargar la pestaña. Las recetas de las demos se conservan en el almacenamiento local del navegador.

Para grabar vídeo, usa una versión reciente de Chrome o Edge de escritorio y mantén la pestaña activa. La grabación en tiempo real puede variar unas décimas de segundo. Para duraciones precisas usa la edición de escritorio. Los recortes breves conservan el comienzo y el cierre. Comprueba los cortes de frase en contenidos propios.

## Ejecución y despliegue

La carpeta **docs** contiene la aplicación estática completa. No necesita instalar paquetes. Desde la raíz del repositorio puedes servirla en tu equipo.

```sh
python -m http.server 8782 --bind 127.0.0.1 --directory docs
```

Abre [la dirección local](http://127.0.0.1:8782/). Para reproducir la publicación en GitHub Pages elige la rama `main` y la carpeta `/docs`. La demo es una muestra técnica del proyecto de código abierto. Antes de ofrecer un servicio comercial, elige un alojamiento cuyas condiciones permitan ese uso.

Para ejecutar el servidor Python y los modelos consulta [la guía de escritorio](desktop/README.md). Los pesos y motores opcionales se instalan por separado. [La guía de descarga](desktop/INSTALACION.md) documenta tamaños y comprobaciones. Los adaptadores remotos están desactivados de forma predeterminada.

## Qué mide el predictor

Los informes de [web-lab.json](docs/media/web-lab.json) corresponden a los instrumentales originales de 30 segundos, antes de comprimirlos para la web. Las tres propuestas varían el cierre entre los segundos 21 y 30. La puntuación estima la afinidad con una continuación musical prevista y, si hay vídeo, el ajuste al movimiento. Las marcas son propuestas que debe revisar el editor.

El predictor ligero se entrenó con 45 pares de secuencias sintéticas. Acertó 10 de 15 transiciones reservadas, frente a 6 de 15 sin imagen. Es una comprobación técnica de alcance limitado. Falta medir preferencia, inteligibilidad y tiempo ahorrado con oyentes y campañas independientes. [Método y límites](desktop/lab/JEPA.md).

## Licencias y atribución

- El código original del prototipo se publica bajo [MIT](LICENSE). Los archivos multimedia, pesos, motores y componentes externos conservan sus condiciones específicas.
- Los vídeos de muestra son montajes editados. Las imágenes de Extremadura, las tomas de Mixkit y las locuciones sintéticas generadas con Piper tienen [créditos y referencias propios](docs/media/credits.md). Consérvalos al reutilizar las piezas según corresponda. Para una campaña comercial revisa los derechos aplicables a tu uso.
- La interfaz incluye [Lucide](docs/web/lucide.txt), [fflate](docs/web/fflate-LICENSE.txt), [Manrope](docs/web/fontmanrope.txt), [Space Grotesk](docs/web/fontspacegrotesk.txt) e [IBM Plex Mono](docs/web/fontibmplexmono.txt).
- MRX procede de [MERL Cocktail Fork](https://github.com/merlresearch/cocktail-fork-separation) con su [licencia MIT](desktop/support/MERL-LICENSE.md). Las fichas de [ACE-Step](https://huggingface.co/Serveurperso/ACE-Step-1.5-GGUF), [Granite](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF), [V-JEPA 2](https://huggingface.co/facebook/vjepa2-vitl-fpc64-256) y [Audio-JEPA](https://huggingface.co/ltuncay/Audio-JEPA-base) describen los modelos opcionales.


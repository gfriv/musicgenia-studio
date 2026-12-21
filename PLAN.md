# MusicGenia Studio · Plan de mejora

[Abrir la demo web](https://gfriv.github.io/musicgenia-studio/) · [Guía del estudio](README.md) · [Método de JEPA](desktop/lab/JEPA.md) · [Informes de las cinco demos](docs/media/web-lab.json)

**El primer piloto debería resolver un encargo concreto.** Convertir una pieza de 30 segundos en otra de 15, mantener reconocible su música y dejar que se entienda la última frase. La prueba termina cuando el editor escucha el archivo exportado y decide si lo entregaría.

Imaginemos que el nombre del producto cae justo donde habría que cortar. La melodía termina cuatro pulsos más tarde. El editor debería poder proteger ambos elementos, oír dos posibles uniones y descubrir enseguida si una de ellas debilita el cierre.

## Qué permite hacer la web actual

| Área | Qué cambia para quien edita |
|---|---|
| Bienvenida | Dos mesas para el mismo proyecto. Ritmo prioriza el vídeo y Onda 98 añade un analizador de espectro estéreo y un contador. |
| Clips para redes | [Selección de fragmentos](docs/web/highlights.js), cuatro formatos, diez estilos según el tipo de material y exportación por lotes de vídeo y portadas. |
| Montaje a compás | [Secuencia automática](docs/web/arrange.js) de hasta doce escenas, tres ritmos de corte, edición precisa de entradas y transiciones, comparación y plantillas reutilizables entre canciones. |
| Edición musical | Ajuste global de la música a los cortes, escucha comparada, selección de fragmentos por energía y extensión con fundidos. |
| Entrega | [Subtítulos](SUBTITULOS.md) manuales, SRT, VTT y transcripción opcional. Exportación MP4 a 25 fps con WebCodecs compatible o grabación en tiempo real. |
| Secuencia | Revisión de fotogramas contiguos, forma de onda ampliada, desplazamiento musical en pasos de 40 ms y detección de pulsos y cortes. El encuadre social y el rótulo se conservan al exportar. |
| Teclas | Tres fuentes musicales, prueba a ciegas con sonoridad igualada y cuatro gestos que modifican la pista de música de forma reversible. |
| Dirección musical | [Dos modelos de lenguaje opcionales](DIRECTORES.md) interpretan órdenes en el navegador. Las reglas locales están disponibles sin descargar pesos. |
| Mesa de trabajo | El modo Estudio alterna entre **Plato 3D** y **Vídeo** o **Portada**. El [tocadiscos WebGL](docs/web/deck.js) admite dos ángulos, movimiento reducido y una imagen fija si falla la inicialización. Una vuelta del vinilo permite recorrer 1,8 segundos de audio en ambos sentidos. Los [mandos de Música](artwork/mgknob.py) se renderizaron con Blender Cycles. |
| Montaje | La tira de fotogramas, las marcas y el imán ayudan a delimitar una selección desde 0,25 s. Las demos ofrecen cortes de 6, 10, 15 y 30 s. Cada duración conserva la selección, las marcas, los arreglos y los niveles por zonas. Los controles generales se comparten. |
| Mezcla | **S** aísla una pista y **M** la silencia. Música, voz y efectos admiten ganancias independientes. Hay reducción bajo la voz, calidez, amplitud estéreo, cambios de nivel en la selección y fundidos musicales de hasta 5 s. |
| Composición | El [motor musical](docs/web/score.js) permite elegir estilo y textura, fijar el tempo entre 60 y 180 BPM, ajustar la energía del 0 al 100 % y variar el *swing* del 0 al 60 %. |
| Comparación | A mantiene una referencia estable por proyecto y duración. B contiene el montaje. C permite escuchar un cierre alternativo antes de incorporarlo. **Tomas** guarda hasta 12 configuraciones por proyecto. Con material importado, el archivo .ritmo permite reabrir el montaje y sus tomas con los originales completos. |

**Análisis web.** [JEPA en el navegador](JEPA-WEB.md) compara tres bandas sonoras con el vídeo importado. Calcula la continuidad en audio y el ajuste audiovisual en el equipo de quien edita. El modo de solo música permite trabajar sin vídeo. La escucha precalculada queda disponible como ejemplo rápido en los cinco proyectos originales.

Las puntuaciones ayudan a decidir qué escuchar primero. En cuatro de los cinco informes, las dos mejores tomas quedan separadas por menos de 0,001 puntos. Esa proximidad aconseja escuchar las alternativas sin conocer su orden. La puntuación carece de una equivalencia demostrada con la preferencia del público.

## Qué construir después

Las diez propuestas siguientes son experimentos pendientes. Los umbrales orientan la decisión de continuar, modificar o descartar cada prueba. Las lecturas enlazadas explican métodos que podrían adaptarse al editor.

### 1. Conservar una firma musical al cambiar el arreglo

El editor seleccionaría entre dos y seis notas y elegiría qué conservar del motivo. Podría fijar el ritmo y la distancia entre notas, dejar libre el instrumento y pedir que la última nota coincida con la aparición del producto. Una firma de piano podría reaparecer en el bajo de la versión breve.

**Primer ensayo.** Reutilizar las frases del sintetizador y la posición del cierre. Preparar versiones de 15 segundos con y sin protección del motivo. Igualar la sonoridad y usar alternativas del mismo tempo y timbre para evitar que el instrumento revele la respuesta. [El control melódico en la generación musical](https://arxiv.org/abs/2306.05284) ofrece una vía posterior para trabajar con audio grabado.

**Decisión.** Tras oír la pieza larga, pedir a cada oyente que identifique la versión breve correspondiente entre tres opciones. Continuar si la protección mejora el reconocimiento en al menos 15 puntos porcentuales y mantiene la naturalidad del cierre en una escala de 1 a 5.

### 2. Dejar que la voz decida dónde cortar

Una marca sobre la frase obligatoria impediría eliminarla o partirla. Para pasar de 30 a 15 segundos se buscarían dos pausas separadas por 15 segundos. El editor escucharía la unión con un segundo de contexto a cada lado. Si ninguna pareja conserva el mensaje, vería qué fragmento entra en conflicto y podría elegir otra locución.

**Primer ensayo.** Reutilizar el detector de voz del [mezclador](docs/web/browser.js), la segunda locución de radio y el empalme actual. Empezar con límites de palabras marcados a mano. Comparar después con [alineación automática de palabras y audio](https://arxiv.org/abs/2303.00747). En ambos casos, reservar un margen alrededor de las consonantes iniciales y finales.

**Decisión.** Comparar con el corte central sobre locuciones lentas, rápidas y con respiraciones. Exigir cero palabras protegidas truncadas y reducir un 25 % la mediana del tiempo de ajuste. Contar también cuántas veces el sistema se abstiene pese a existir un corte viable.

### 3. Recordar qué busca el editor en cada proyecto

Al comparar dos cierres a ciegas, el editor podría elegir uno, declarar empate o rechazar ambos. Una razón opcional distinguiría «deja hablar», «mantiene el motivo» y «llega mejor al gesto». Cada proyecto tendría preferencias propias, visibles y borrables.

**Primer ensayo.** Reutilizar el orden aleatorio de las escuchas y registrar localmente las decisiones que el editor acepte guardar. Tras seis elecciones, probar una regresión logística sencilla para ordenar propuestas por pares. Mantener el orden inicial cuando las preferencias sean contradictorias. La [investigación sobre preferencias musicales por pares](https://arxiv.org/abs/2402.04229) sirve de referencia para plantear la escucha.

**Decisión.** Reservar cuatro escenas nuevas por editor. Comparar el orden personalizado con el orden original y con una regla sencilla que favorezca su última elección. Conservar la personalización si reduce al menos un 20 % las audiciones hasta elegir una toma y mantiene la variedad de cierres aceptados.

### 4. Acentuar un gesto dentro de un plano

En un salto pueden interesar el despegue, la suspensión o el apoyo del pie. Sobre la tira de fotogramas, el editor marcaría la zona de la imagen que importa y elegiría si el acento debe anticipar, acompañar o responder al gesto.

**Primer ensayo.** Usar las marcas visuales de JEPA para acotar la búsqueda. Dentro de cada intervalo, estimar el desplazamiento general de la cámara y descontarlo del movimiento local. Buscar cambios de velocidad en la zona elegida. Comparar un seguimiento ligero con [flujo óptico denso](https://arxiv.org/abs/2003.12039) solo en los fragmentos difíciles.

**Decisión.** Pedir a dos editores que señalen los gestos antes de ver propuestas. En los casos de acuerdo, buscar un error mediano inferior a 120 ms usando vídeo a su frecuencia original. Incluir barridos de cámara, destellos y planos quietos. Aceptar como máximo un falso acento en diez planos de control.

### 5. Ofrecer tres cierres con diferencias audibles

Para una misma firma se podrían escuchar tres soluciones. Una retiraría la percusión antes del eslogan, otra sostendría la armonía y la tercera respondería a la última palabra con una frase corta. Cada opción indicaría qué cambia y qué queda protegido.

**Primer ensayo.** Preparar nueve bocetos con las texturas, el tempo y las variaciones del sintetizador. Descartar los que incumplan las restricciones de voz o motivo. Elegir tres combinando el ajuste al encargo con diferencias de ritmo, timbre y densidad. Comparar esa selección con las tres puntuaciones individuales más altas. Los [métodos de selección de conjuntos diversos](https://arxiv.org/abs/1207.6083) permiten ensayar este equilibrio.

**Decisión.** En escucha ciega, al menos dos opciones deben resultar distintas y utilizables en cuatro de cada cinco encargos. Registrar también los rechazos de las tres tomas. Una alternativa extravagante que nadie usaría aporta poco al montaje.

### 6. Hacer sitio a una palabra sin bajar toda la música

El editor marcaría un precio, un nombre o la llamada a la acción. Podría escuchar una versión que retrase el golpe de caja, otra que retire una nota aguda y otra que atenúe el acompañamiento únicamente mientras suena la palabra.

**Primer ensayo.** Aprovechar la pista de voz aislada y los eventos del sintetizador. Mantener fijos el tempo y los límites de la frase. Comparar las tres intervenciones con la reducción de volumen bajo la voz que ya utiliza la mesa.

**Decisión.** Pedir a oyentes que escriban la palabra tras una sola escucha en auriculares o en un altavoz pequeño. Avanzar si se reducen las transcripciones incorrectas sin que la energía musical percibida baje más de medio punto sobre cinco. Si el nivel de partida ya es perfecto, priorizar la intervención menos audible.

### 7. Escuchar el empalme desde el plano anterior

En una transición del campo a la ciudad, el sonido de la calle podría entrar antes del cambio de imagen. El editor elegiría entre anticipar el ambiente, prolongar el anterior o unirlos justo en el corte, manteniendo fijas voz y música.

**Primer ensayo.** Reutilizar la pista de efectos, los fotogramas y los fundidos. Comparar la unión actual con entradas y salidas desplazadas 160 y 320 ms. Buscar fragmentos con energía y color sonoro compatibles siguiendo la idea de [emparejar transiciones de audio](https://arxiv.org/abs/2408.10998).

**Decisión.** Conservar el ajuste si la transición elegida se prefiere en al menos dos tercios de las comparaciones y los sonidos vinculados a un impacto visible permanecen en su fotograma.

### 8. Trasladar una corrección de 30 a 15 segundos

Si una mezcla ya aprobada deja espacio al eslogan, el editor podría llevar solo esa corrección a la versión breve. Una vista previa señalaría dónde se reconoce la misma frase, qué ajuste se copiaría y qué zonas locales entrarían en conflicto.

**Primer ensayo.** Aprovechar los estados independientes por duración y guardar cada corrección con una referencia a la frase o al fotograma de origen. Comparar el traslado por acontecimiento con la posición proporcional. Si la frase ha desaparecido o hay dos coincidencias, pedir una elección antes de aplicar el cambio.

**Decisión.** En veinte traslados preparados, exigir que ningún conflicto modifique la mezcla sin confirmación y que deshacer recupere el estado anterior. Medir el tiempo frente a repetir la corrección a mano.

### 9. Oír exactamente qué ha cambiado

Un control de diferencia permitiría escuchar lo añadido o retirado en B respecto de la última mezcla aprobada. El editor podría revisar una cola de reverberación, un golpe desplazado o una palabra afectada sin repetir el anuncio completo.

**Primer ensayo.** Alinear las pistas a 48 kHz y restar las señales antes de comprimir o igualar la escucha. Resaltar la primera y la última muestra modificada. Para cambios de duración, comparar solo intervalos de origen común. El trabajo sobre [conservación del contexto musical](https://arxiv.org/abs/2512.14629) ayuda a distinguir qué facetas conviene vigilar.

**Decisión.** En una edición exclusivamente local, exigir diferencia nula fuera del intervalo y sus fundidos declarados. Introducir diez cambios accidentales conocidos y medir cuántos localiza el editor y cuánto tarda con y sin esta escucha.

### 10. Revisar las propuestas sin depender del color ni del ratón

Cada alternativa tendría una tarjeta con el fotograma de entrada, la duración del cambio y una frase breve sobre su efecto. Se podría recorrer con teclado, escuchar desde el mismo punto y decidir con la animación del tocadiscos detenida. La escucha a ciegas ocultaría las descripciones hasta revelar el orden.

**Primer ensayo.** Reutilizar los fotogramas, el bucle y los controles de comparación. Probar tarjetas con una imagen de contexto, inspiradas en [VidTune](https://arxiv.org/abs/2601.12180), frente a una lista de pistas. Incluir navegación con teclado, foco visible, textos legibles por lector de pantalla y movimiento reducido.

**Decisión.** Exigir que seleccionar, comparar, aplicar y deshacer sean posibles sin ratón. Medir errores al elegir la versión y tiempo hasta la primera escucha útil. Conservar la vista más sencilla si las tarjetas añaden pasos sin reducir errores.

## Cómo decidir el siguiente lanzamiento

| Orden | Prueba propuesta | Qué decidir al terminar |
|---|---|---|
| 1 · Integridad | Preparar las comprobaciones de diferencias y manejo con teclado de las propuestas 9 y 10. | Corregir cualquier modificación fuera de zona, pérdida al deshacer o bloqueo de navegación antes de evaluar preferencias. |
| 2 · Identidad y voz | Probar las propuestas 1 y 2 por separado y después juntas. Incluir la 6 cuando la palabra se conserve pero cueste entenderla. | Elegir el método de corte que proteja el mensaje y mantenga reconocible la firma. |
| 3 · Imagen y alternativas | Evaluar las propuestas 4, 5 y 7 en piezas con movimiento, cámara móvil y escenas tranquilas. | Mantener solo las sugerencias que ayuden a montar. Permitir que el editor descarte todos los acentos o cierres. |
| 4 · Trabajo repetido | Evaluar las propuestas 3 y 8 en una segunda sesión con escenas nuevas. | Activar la memoria de preferencias únicamente si aporta una ventaja medible y se puede borrar. |

**Piloto propuesto.** Empezar con seis editores, doce oyentes y diez piezas autorizadas ajenas a las demos. Incluir radio, diálogo sobre música, acción dentro del plano y escenas sin un gesto destacado. Usar las demos para aprender los controles. Reservar piezas completas para la evaluación y evitar que dos versiones de la misma campaña se repartan entre ajuste y prueba.

Para cada comparación, alternar qué variante se escucha primero e igualar la sonoridad del monitor. Separar el tiempo de cálculo del tiempo de decisión. Anotar por pieza los errores, las correcciones manuales, los empates y los casos en que el editor elige quedarse con el original. Presentar resultados por editor y por encargo, además de la mediana.

**La primera decisión de producto será pequeña.** Si proteger la firma y respetar las palabras permite terminar antes y mantener la calidad de escucha, incorporar ambos controles. Si falla uno, ofrecer el otro por separado y revisar los casos fallidos antes de ampliar el piloto.

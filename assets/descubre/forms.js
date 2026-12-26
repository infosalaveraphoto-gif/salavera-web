// SALAVERA · Cuestionarios de /descubre
// Definición en datos (sin lógica) para poder editarla desde el panel en una fase posterior.
// Tipos de paso: single | multi | fields | location
// Condiciones: when: { id, in: [...] } muestra el paso solo si la respuesta `id` está en la lista.
// Tramos de presupuesto: los mismos en todos los cuestionarios (identificador = importe que se lee)
window.SLVR_PRESUPUESTOS = [
  { v: 'menos-500', l: 'Menos de 500 €' }, { v: '500-1000', l: 'Entre 500 y 1.000 €' }, { v: '1000-2000', l: 'Entre 1.000 y 2.000 €' },
  { v: '2000-3500', l: 'Entre 2.000 y 3.500 €' }, { v: '3500-5000', l: 'Entre 3.500 y 5.000 €' }, { v: '5000-10000', l: 'Entre 5.000 y 10.000 €' },
  { v: 'mas-10000', l: 'Más de 10.000 €' }, { v: 'asesoramiento', l: 'Necesito asesoramiento' }];
const PRESU = () => window.SLVR_PRESUPUESTOS.map(o => ({ ...o }));
// Modalidades para artistas y creadores. El texto público de colaboraciones se edita en el panel (Captación › Configuración)
const MODALIDADES = () => [{ v: 'contratacion', l: 'Contratación profesional' }, { v: 'colaboracion', l: 'Colaboración creativa' }, { v: 'mixta', l: 'Colaboración mixta' }];
window.SLVR_COLAB = `En Salavera también desarrollamos proyectos creativos en colaboración con artistas y creadores de contenido. Valoramos cada propuesta individualmente según su potencial creativo, afinidad con nuestro estilo, alcance, disponibilidad y beneficio para ambas partes.

La presentación de una propuesta no garantiza su aceptación. Las condiciones, entregables, publicaciones, costes y derechos de uso se acordarán previamente.

Cuando exista una campaña comercial de una marca o una necesidad recurrente de producción, se valorará mediante una propuesta económica personalizada.`;
// Al elegir estos sectores en el cuestionario general se continúa con el cuestionario especializado
window.SLVR_RUTAS = { artista: 'videoclips', creador: 'creadores', restaurante: 'restaurantes', evento: 'eventos', boda: 'bodas' };
window.SLVR_FORMS = {
  general: {
    id: 'general', nombre: 'Cuestionario general',
    steps: [
      { id: 'sector', type: 'single', q: '¿Qué tipo de proyecto tienes?', options: [
        { v: 'restaurante', l: 'Restaurante o negocio gastronómico' }, { v: 'empresa', l: 'Empresa o negocio' },
        { v: 'artista', l: 'Artista musical' }, { v: 'marca-personal', l: 'Marca personal' },
        { v: 'creador', l: 'Creador de contenido' }, { v: 'agencia', l: 'Agencia o productora' },
        { v: 'evento', l: 'Evento' }, { v: 'boda', l: 'Boda' }, { v: 'otro', l: 'Otro proyecto' }] },
      { id: 'servicios', type: 'multi', max: 4, q: '¿Qué servicio necesitas?', sub: 'Puedes elegir varios.', options: [
        { v: 'foto', l: 'Fotografía profesional' }, { v: 'audiovisual', l: 'Producción audiovisual' },
        { v: 'videoclip', l: 'Videoclips musicales' }, { v: 'contenido-redes', l: 'Contenido para redes sociales' },
        { v: 'gestion-redes', l: 'Gestión de redes sociales' }, { v: 'campanas', l: 'Campañas publicitarias' },
        { v: 'edicion', l: 'Edición y postproducción' }, { v: 'dop', l: 'Dirección de fotografía' },
        { v: 'web-branding', l: 'Diseño web y branding' }, { v: 'integral', l: 'Producción integral' },
        { v: 'asesoramiento', l: 'Necesito asesoramiento', solo: true }] },
      { id: 'objetivo', type: 'multi', max: 2, q: '¿Qué quieres conseguir?', sub: 'Elige hasta dos.', options: [
        { v: 'ventas', l: 'Aumentar ventas' }, { v: 'clientes', l: 'Conseguir clientes' },
        { v: 'imagen', l: 'Mejorar mi imagen de marca' }, { v: 'visibilidad', l: 'Ganar visibilidad' },
        { v: 'profesionalizar', l: 'Profesionalizar mi contenido' }, { v: 'lanzamiento', l: 'Lanzar un producto' },
        { v: 'musica', l: 'Promocionar un lanzamiento musical' }, { v: 'evento', l: 'Documentar un evento' },
        { v: 'otros', l: 'Otros objetivos' }] },
      { id: 'dificultad', type: 'multi', max: 2, q: '¿Cuál es tu principal dificultad?', sub: 'Elige hasta dos.', options: [
        { v: 'tiempo', l: 'Falta de tiempo' }, { v: 'ideas', l: 'Falta de ideas' },
        { v: 'conocimientos', l: 'Falta de conocimientos' }, { v: 'equipo', l: 'Falta de equipo profesional' },
        { v: 'resultados', l: 'Mis redes no generan resultados' }, { v: 'delegar', l: 'Necesito delegar la producción' },
        { v: 'imagen', l: 'Quiero mejorar mi imagen audiovisual' }] },
      { id: 'colaboracion', type: 'single', q: '¿Qué tipo de servicio buscas?', options: [
        { v: 'puntual', l: 'Proyecto puntual' }, { v: 'mensual', l: 'Servicio mensual' },
        { v: 'campana', l: 'Campaña de varios meses' }, { v: 'integral', l: 'Producción integral' },
        { v: 'no-claro', l: 'Todavía no lo tengo claro' }] },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tienes previsto para el proyecto?',
        qAlt: { when: { id: 'colaboracion', in: ['mensual', 'campana'] }, q: '¿Qué presupuesto mensual tienes previsto?' },
        sub: 'Es orientativo: sirve para proponerte algo realista.', options: PRESU() },
      { id: 'inicio', type: 'single', q: '¿Cuándo quieres empezar?', options: [
        { v: 'ya', l: 'Lo antes posible' }, { v: '2-semanas', l: 'En las próximas dos semanas' },
        { v: 'mes', l: 'Durante el próximo mes' }, { v: '3-meses', l: 'Dentro de tres meses' },
        { v: 'fecha', l: 'Tengo una fecha concreta', field: { id: 'fecha_concreta', type: 'date', l: '¿Qué fecha?' } },
        { v: 'valorando', l: 'Estoy valorando opciones' }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde se realizará el proyecto?', sub: 'Ciudad, provincia, país o en remoto.' }
    ]
  },

  restaurantes: {
    id: 'restaurantes', nombre: 'Restaurantes', preset: { sector: { v: 'restaurante', l: 'Restaurante o negocio gastronómico', q: 'Tipo de proyecto' } },
    steps: [
      { id: 'tipo_restaurante', type: 'single', q: '¿Qué tipo de local tienes?', options: [
        { v: 'tradicional', l: 'Cocina tradicional o de mercado' }, { v: 'internacional', l: 'Cocina internacional o fusión' },
        { v: 'asiatico', l: 'Japonés o asiático' }, { v: 'burger', l: 'Hamburguesería o street food' },
        { v: 'brunch', l: 'Brunch o cafetería' }, { v: 'bar', l: 'Bar, coctelería o lounge' },
        { v: 'obrador', l: 'Pastelería u obrador' }, { v: 'otro', l: 'Otro' }] },
      { id: 'locales', type: 'single', q: '¿Cuántos establecimientos tenéis?', options: [
        { v: '1', l: 'Uno' }, { v: '2', l: 'Dos o tres' }, { v: '4', l: 'Cuatro o más' }, { v: 'apertura', l: 'Estamos a punto de abrir' }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde está el restaurante?', sub: 'Ciudad o barrio.' },
      { id: 'redes_actuales', type: 'multi', q: '¿Qué redes usáis ahora?', options: [
        { v: 'instagram', l: 'Instagram' }, { v: 'tiktok', l: 'TikTok' }, { v: 'facebook', l: 'Facebook' },
        { v: 'google', l: 'Ficha de Google' }, { v: 'ninguna', l: 'Ninguna todavía', solo: true }] },
      { id: 'frecuencia', type: 'single', q: '¿Con qué frecuencia publicáis?', when: { id: 'redes_actuales', notIn: ['ninguna'] }, options: [
        { v: 'diario', l: 'Casi cada día' }, { v: 'semanal-varias', l: 'Varias veces por semana' },
        { v: 'semanal', l: 'Una vez por semana' }, { v: 'poco', l: 'De vez en cuando' }, { v: 'nunca', l: 'Casi nunca' }] },
      { id: 'problema', type: 'single', q: '¿Cuál es vuestro principal reto ahora mismo?', options: [
        { v: 'mesas-vacias', l: 'Llenar mesas entre semana' }, { v: 'redes-sin-clientes', l: 'Las redes no traen clientes' },
        { v: 'imagen', l: 'La imagen no está a la altura de la comida' }, { v: 'tiempo', l: 'No tenemos tiempo para las redes' },
        { v: 'apertura', l: 'Abrimos local o cambiamos de carta' }, { v: 'otro', l: 'Otro' }] },
      { id: 'servicios', type: 'multi', max: 4, q: '¿Qué necesitáis?', sub: 'Puedes elegir varios.', options: [
        { v: 'foto', l: 'Fotografía de carta y del local' }, { v: 'contenido-redes', l: 'Reels y contenido para redes' },
        { v: 'gestion-redes', l: 'Que nos llevéis las redes cada mes' }, { v: 'audiovisual', l: 'Vídeo de presentación del local' },
        { v: 'web-branding', l: 'Web o branding' }, { v: 'asesoramiento', l: 'No lo sé, necesito asesoramiento', solo: true }] },
      { id: 'colaboracion', type: 'single', q: '¿Qué tipo de servicio os encaja?', options: [
        { v: 'mensual', l: 'Un servicio mensual' }, { v: 'puntual', l: 'Una sesión o proyecto puntual' }, { v: 'no-claro', l: 'Todavía no lo tenemos claro' }] },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tenéis previsto?',
        qAlt: { when: { id: 'colaboracion', in: ['mensual'] }, q: '¿Qué presupuesto mensual tenéis previsto?' },
        sub: 'Orientativo, para proponer algo realista.', options: PRESU() },
      { id: 'inicio', type: 'single', q: '¿Cuándo podríais empezar?', options: [
        { v: 'ya', l: 'Lo antes posible' }, { v: '2-semanas', l: 'En las próximas dos semanas' },
        { v: 'mes', l: 'El mes que viene' }, { v: '3-meses', l: 'Más adelante' }, { v: 'valorando', l: 'Estamos valorando opciones' }] }
    ]
  },

  creadores: {
    id: 'creadores', nombre: 'Creadores de contenido', preset: { sector: { v: 'creador', l: 'Creador de contenido', q: 'Tipo de proyecto' } },
    steps: [
      { id: 'plataforma', type: 'single', q: '¿Dónde publicas sobre todo?', options: [
        { v: 'youtube', l: 'YouTube (vídeos largos)' }, { v: 'vertical', l: 'Instagram o TikTok (vertical)' },
        { v: 'streaming', l: 'Twitch o directos' }, { v: 'podcast', l: 'Podcast' }, { v: 'varias', l: 'Varias por igual' }] },
      { id: 'audiencia', type: 'single', q: '¿Qué tamaño tiene tu comunidad?', sub: 'En tu red principal.', options: [
        { v: '<10k', l: 'Menos de 10.000' }, { v: '10-100k', l: 'De 10.000 a 100.000' }, { v: '100-500k', l: 'De 100.000 a 500.000' }, { v: '500k+', l: 'Más de 500.000' }] },
      { id: 'servicios', type: 'multi', max: 5, q: '¿Qué necesitas?', sub: 'Puedes elegir varios.', options: [
        { v: 'foto', l: 'Sesiones de fotos' }, { v: 'grabacion', l: 'Grabación de vídeos' }, { v: 'edicion', l: 'Edición de vídeos' },
        { v: 'youtube', l: 'Vídeos para YouTube' }, { v: 'vertical', l: 'Contenido vertical' }, { v: 'eventos', l: 'Acompañamiento a eventos' },
        { v: 'viajes', l: 'Viajes y trabajos fuera de tu ciudad' }, { v: 'marcas', l: 'Campañas con marcas' }] },
      { id: 'relacion', type: 'single', q: '¿Qué modalidad buscas?', colab: true, options: MODALIDADES() },
      { id: 'frecuencia_c', type: 'single', q: '¿Con qué frecuencia lo necesitas?', options: [
        { v: 'puntual', l: 'Una vez' }, { v: 'proyecto', l: 'Por proyecto (eventos, viajes, campañas)' },
        { v: 'mensual-varias', l: 'Varias veces al mes' }, { v: 'semanal', l: 'Cada semana (equipo habitual)' }] },
      { id: 'volumen', type: 'single', q: '¿Cuántas piezas publicas al mes?', options: [
        { v: '1-4', l: 'De 1 a 4' }, { v: '5-12', l: 'De 5 a 12' }, { v: '13-30', l: 'De 13 a 30' }, { v: '30+', l: 'Más de 30' }] },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tienes previsto?', when: { id: 'relacion', notIn: ['colaboracion'] },
        qAlt: { when: { id: 'frecuencia_c', in: ['mensual-varias', 'semanal'] }, q: '¿Qué presupuesto mensual tienes previsto?' },
        sub: 'Orientativo, para proponerte algo realista. En la modalidad mixta, indica solo la parte contratada.', options: PRESU() },
      { id: 'inicio', type: 'single', q: '¿Cuándo quieres empezar?', options: [
        { v: 'ya', l: 'Lo antes posible' }, { v: '2-semanas', l: 'En las próximas dos semanas' }, { v: 'mes', l: 'El mes que viene' },
        { v: '3-meses', l: 'Más adelante' }, { v: 'valorando', l: 'Estoy valorando opciones' }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde grabarías normalmente?', sub: 'Ciudad o zona.',
        // La pregunta cambia según lo que ha pedido: se usa la primera variante que encaja
        qVar: [{ id: 'servicios', only: ['foto'], q: '¿Dónde haríamos las sesiones de fotos?' }, { id: 'servicios', only: ['edicion'], q: '¿Desde dónde trabajas?' }, { id: 'servicios', in: ['foto', 'eventos', 'viajes', 'marcas'], q: '¿Dónde trabajaríamos normalmente?' }] },
      { id: 'canal', type: 'fields', q: 'Enséñanos tu contenido', sub: 'Opcional. Solo lo verá Daniel.', private: true, fields: [
        { id: 'link_canal', l: 'Tu canal o perfil principal', type: 'url', ph: 'https://youtube.com/@… o https://instagram.com/…' },
        { id: 'referencias', l: 'Creadores o vídeos que te inspiran', type: 'textarea', ph: 'Enlaces o nombres' }] }
    ]
  },

  videoclips: {
    id: 'videoclips', nombre: 'Videoclips', preset: { sector: { v: 'artista', l: 'Artista musical', q: 'Tipo de proyecto' }, servicios: { v: ['videoclip'], l: ['Videoclips musicales'], q: 'Servicio' } },
    steps: [
      { id: 'trayectoria', type: 'single', q: '¿En qué punto está tu carrera?', options: [
        { v: 'empezando', l: 'Estoy empezando' }, { v: 'regular', l: 'Publico con regularidad' },
        { v: 'consolidado', l: 'Tengo una base de público consolidada' }, { v: 'sello', l: 'Trabajo con sello o management' }] },
      { id: 'tipo_videoclip', type: 'multi', max: 3, q: '¿Qué tipo de producción buscas?', sub: 'Puedes elegir varias.', options: [
        { v: 'cinematografico', l: 'Videoclip cinematográfico' }, { v: 'narrativo', l: 'Videoclip narrativo' },
        { v: 'performance', l: 'Performance' }, { v: 'visualizer', l: 'Visualizer' }, { v: 'live', l: 'Live session' },
        { v: 'vertical', l: 'Videoclip vertical' }, { v: 'teaser', l: 'Teaser' }, { v: 'campana', l: 'Campaña de lanzamiento completa' }] },
      { id: 'idea', type: 'fields', q: '¿Tienes ya un concepto?', sub: 'Opcional. Una frase basta.', fields: [
        { id: 'concepto', l: 'Concepto o idea', type: 'textarea', ph: 'Una historia, una estética, un lugar…' }] },
      { id: 'produccion', type: 'multi', q: '¿Qué necesitas para el rodaje?', sub: 'Marca lo que aplique.', options: [
        { v: 'localizacion', l: 'Buscar localización' }, { v: 'actores', l: 'Actores o figuración' }, { v: 'estilismo', l: 'Estilismo y vestuario' },
        { v: 'maquillaje', l: 'Maquillaje' }, { v: 'atrezzo', l: 'Coches o atrezo' }, { v: 'drone', l: 'Planos con dron' },
        { v: 'making', l: 'Making of' }, { v: 'fotos', l: 'Fotos para la portada' }, { v: 'nada', l: 'Lo tengo cubierto', solo: true }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde te gustaría rodar?', sub: 'Ciudad o zona. Si no lo sabes, dilo.' },
      { id: 'relacion', type: 'single', q: '¿Qué modalidad buscas?', colab: true, options: MODALIDADES() },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tienes previsto?', when: { id: 'relacion', notIn: ['colaboracion'] }, sub: 'Orientativo, para proponerte algo realista. En la modalidad mixta, indica solo la parte contratada.', options: PRESU() },
      { id: 'artista', type: 'fields', q: 'Cuéntanos quién eres', fields: [
        { id: 'nombre_artistico', l: 'Nombre artístico', req: true, ph: 'Tu nombre o el del grupo' },
        { id: 'genero', l: 'Género musical', ph: 'Urbano, pop, flamenco, rock…' }] },
      { id: 'fechas', type: 'fields', q: '¿Tienes fechas en mente?', sub: 'Aunque sean aproximadas.', fields: [
        { id: 'fecha_rodaje', l: 'Fecha de rodaje', type: 'month' }, { id: 'fecha_lanzamiento', l: 'Fecha de lanzamiento', type: 'month' }],
        derive: { id: 'inicio' } },
      { id: 'enlaces', type: 'fields', q: 'Comparte tu música y tus referencias', sub: 'Opcional. Solo lo verá Daniel: no se publica ni se envía a herramientas de analítica.', private: true, fields: [
        { id: 'link_spotify', l: 'Spotify', type: 'url', ph: 'https://open.spotify.com/…' }, { id: 'link_youtube', l: 'YouTube', type: 'url', ph: 'https://youtube.com/…' },
        { id: 'link_instagram', l: 'Instagram', ph: '@tuusuario' }, { id: 'link_cancion', l: 'Canción inédita (enlace privado)', type: 'url', ph: 'Drive, WeTransfer, SoundCloud privado…' },
        { id: 'referencias', l: 'Referencias audiovisuales', type: 'textarea', ph: 'Enlaces a videoclips que te gusten' }, { id: 'link_moodboard', l: 'Moodboard', type: 'url', ph: 'Pinterest, Drive…' }] }
    ]
  },

  // En bodas y eventos la fecha del acto y la prisa por contratar son dos preguntas distintas
  bodas: {
    id: 'bodas', nombre: 'Bodas', preset: { sector: { v: 'boda', l: 'Boda', q: 'Tipo de proyecto' } },
    steps: [
      { id: 'fecha_evento', type: 'single', q: '¿Cuándo es la boda?', options: [
        { v: 'fecha', l: 'Ya tenemos fecha', field: { id: 'fecha_concreta', type: 'date', l: '¿Qué día?', req: true, futura: true } }, { v: 'sin-fecha', l: 'Aún no la tenemos' }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde será?', sub: 'Municipio o lugar de la celebración.', label: 'O escribid el municipio o el lugar', chips: ['Madrid', 'Otra ciudad de España', 'Fuera de España', 'Aún no lo sabemos'] },
      { id: 'servicios', type: 'multi', max: 2, q: '¿Queréis fotos, vídeo o las dos cosas?', sub: 'Podéis elegir las dos.', options: [
        { v: 'foto', l: 'Fotografía' }, { v: 'audiovisual', l: 'Vídeo' }, { v: 'asesoramiento', l: 'No lo tenemos claro', solo: true }] },
      { id: 'momentos', type: 'multi', q: '¿Qué momentos queréis cubrir?', sub: 'Elegid todos los que queráis.', options: [
        { v: 'preparativos', l: 'Preparativos' }, { v: 'ceremonia', l: 'Ceremonia' }, { v: 'retratos', l: 'Retratos de pareja' }, { v: 'coctel', l: 'Cóctel' },
        { v: 'banquete', l: 'Banquete y discursos' }, { v: 'fiesta', l: 'Fiesta' }, { v: 'fuera', l: 'Preboda o postboda' }] },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tenéis previsto?', sub: 'Orientativo, para proponeros algo realista.', options: PRESU() },
      { id: 'inicio', type: 'single', q: '¿En qué punto estáis?', sub: 'Para saber cuándo queréis cerrar foto y vídeo.', options: [
        { v: 'ya', l: 'Queremos reservar cuanto antes' }, { v: 'mes', l: 'Queremos decidirlo este mes' }, { v: 'valorando', l: 'Estamos comparando opciones' }] }
    ]
  },

  eventos: {
    id: 'eventos', nombre: 'Eventos', preset: { sector: { v: 'evento', l: 'Evento', q: 'Tipo de proyecto' } },
    steps: [
      { id: 'tipo_evento', type: 'single', q: '¿Qué tipo de acto es?', options: [
        { v: 'corporativo', l: 'Congreso o acto de empresa' }, { v: 'marca', l: 'Presentación o acción de marca' }, { v: 'concierto', l: 'Concierto, festival o fiesta' },
        { v: 'deportivo', l: 'Evento deportivo' }, { v: 'privado', l: 'Celebración privada' }, { v: 'otro', l: 'Otro' }] },
      { id: 'fecha_evento', type: 'single', q: '¿Cuándo es el evento?', options: [
        { v: 'fecha', l: 'Ya tiene fecha', field: { id: 'fecha_concreta', type: 'date', l: '¿Qué día? Si dura varios, el primero', req: true, futura: true } }, { v: 'sin-fecha', l: 'Aún no está cerrada' }] },
      { id: 'ubicacion', type: 'location', q: '¿Dónde se celebra?', sub: 'Ciudad o recinto.', label: 'O escribe la ciudad o el recinto', chips: ['Madrid', 'Otra ciudad de España', 'Fuera de España', 'Aún no lo sé'] },
      { id: 'duracion', type: 'single', q: '¿Cuánto dura?', options: [
        { v: 'horas', l: 'Unas horas' }, { v: 'media', l: 'Media jornada' }, { v: 'dia', l: 'Un día completo' }, { v: 'varios', l: 'Varios días' }, { v: 'no-claro', l: 'Aún no lo sé' }] },
      { id: 'servicios', type: 'multi', max: 3, q: '¿Qué cobertura necesitas?', sub: 'Puedes elegir varias.', options: [
        { v: 'foto', l: 'Fotografía' }, { v: 'audiovisual', l: 'Vídeo resumen' }, { v: 'contenido-redes', l: 'Clips verticales para redes' }, { v: 'asesoramiento', l: 'No lo tengo claro', solo: true }] },
      { id: 'entrega', type: 'single', q: '¿Para cuándo necesitas el primer material?', options: [
        { v: 'acto', l: 'Al acabar el acto, para prensa o redes' }, { v: 'dia', l: 'Al día siguiente' }, { v: 'semana', l: 'Durante la semana siguiente' }, { v: 'calma', l: 'No hay prisa' }] },
      { id: 'presupuesto', type: 'single', q: '¿Qué presupuesto tienes previsto?', sub: 'Orientativo, para proponerte algo realista.', options: PRESU() },
      { id: 'inicio', type: 'single', q: '¿Cuándo quieres cerrar la contratación?', options: [
        { v: 'ya', l: 'Cuanto antes' }, { v: 'mes', l: 'Durante este mes' }, { v: 'valorando', l: 'Estoy comparando opciones' }] }
    ]
  }
};
// Formulario de contacto común a todos los cuestionarios
window.SLVR_CONTACT = {
  q: '¿A dónde te enviamos tu diagnóstico?',
  sub: 'Lo verás en pantalla al momento y te contactaremos para comentarlo.',
  version: '2026-12-26',
  privacidad: 'He leído y acepto la política de privacidad. Usaremos tus respuestas para preparar tu diagnóstico, valorar tu solicitud y contactarte.',
  comercial: 'Acepto recibir ocasionalmente novedades y propuestas de SALAVERA. Puedes darte de baja cuando quieras.'
};

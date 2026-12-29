/** Ideas para «¿Quién es más probable que…?». Cada línea completa la frase. */
const list = (text: string) => text.trim().split('\n');

export const QUESTION_BANK = {
  fiesta: { label: '🍻 Fiesta', questions: list(`
desaparezca en plena fiesta sin despedirse
acabe la noche vomitando
se duerma en el baño de una discoteca
pida la última copa cinco veces
pierda el móvil esta noche
acabe cantando en un karaoke a las cinco de la mañana
se haga amigo del portero
invite a una ronda y luego se arrepienta
llame a un taxi y se quede dormido dentro
acabe bailando encima de una mesa
mezcle bebidas que no deberían mezclarse
diga «yo hoy no bebo» y acabe el peor
se cuele en una fiesta ajena
llegue a casa sin un zapato
monte un drama por una canción
acabe cenando un kebab a las siete de la mañana
mande audios de cinco minutos borracho
se quede a limpiar después de la fiesta
rompa algo y disimule
empalme y vaya directo a trabajar
`) },
  amigos: { label: '😂 Amigos', questions: list(`
conteste un mensaje tres días tarde
cancele el plan en el último momento
llegue una hora tarde y diga que está llegando
deba dinero a todo el grupo
cuente un secreto sin querer
se enfade por perder a un juego
organice el viaje y acabe harto de todos
se coma la comida de otro
haga capturas de pantalla para cotillear
se apunte a todo y no vaya a nada
ronque más fuerte en un viaje
use el cargador de otro y no lo devuelva
repita la misma anécdota cien veces
se ría en el peor momento
se olvide de tu cumpleaños
discuta con un desconocido por defenderte
salga del grupo de WhatsApp enfadado
pida prestada ropa y se la quede
sepa todos los cotilleos antes que nadie
acabe siendo el padrino de todas las bodas
`) },
  vergüenza: { label: '🙈 Vergüenza', questions: list(`
llore con un anuncio
se caiga en mitad de la calle
salude a alguien que no le saludaba a él
mande un mensaje a la persona de la que está hablando
se tire un pedo y culpe a otro
salga a la calle con la ropa del revés
llame «mamá» a una profesora o a una jefa
dé like a una foto de hace cinco años mientras espía
hable solo por la calle
se quede atrapado en un baño
empuje una puerta en la que pone «tirar»
responda «igualmente» cuando le digan «feliz cumpleaños»
se le escape la risa en un funeral
busque las gafas llevándolas puestas
se tropiece subiendo las escaleras
tenga el historial de búsqueda más raro
mienta sobre haber visto una serie
finja hablar por teléfono para no saludar
se ponga rojo por cualquier cosa
cante fatal convencido de que lo hace genial
`) },
  vida: { label: '🔮 Futuro', questions: list(`
se case primero
tenga hijos antes que nadie
se haga millonario
acabe detenido
se vaya a vivir a otro país
monte una empresa rarísima
se haga famoso por accidente
salga en un reality
adopte siete gatos
siga viviendo con sus padres a los cuarenta
se divorcie tres veces
gane la lotería y lo pierda todo
acabe en una secta sin enterarse
se haga influencer
sobreviva a un apocalipsis zombi
muera primero en una película de miedo
deje el trabajo para irse a surfear
se presente a alcalde
escriba un libro sobre su vida
se tatúe algo de lo que se arrepienta
`) },
  absurdas: { label: '🤪 Absurdas', questions: list(`
se pierda usando el GPS
gaste el sueldo en una tontería
intente pelearse con un ganso
crea que ha visto un fantasma
confunda la sal con el azúcar
queme la cocina haciendo pasta
hable con su perro como si le contestara
compre algo por internet a las cuatro de la mañana
se crea un horóscopo al pie de la letra
acabe en el avión equivocado
se quede encerrado fuera de casa en pijama
discuta con un robot de atención al cliente
pida una pizza con piña y la defienda
se quede sin batería en el peor momento
intente arreglar algo y lo rompa del todo
se apunte al gimnasio y vaya un día
tenga una teoría conspirativa
le robe la comida una gaviota
se quede dormido en el cine
invente una palabra y la use en serio
`) },
  picante: { label: '🌶️ Picante', questions: list(`
ligue esta noche
se líe con el ex de un amigo
mande una foto subida de tono a la persona equivocada
tenga más citas en una semana
se acueste con alguien en la primera cita
vuelva con su ex aunque jure que no
se haya liado con alguien de esta sala
tenga una aventura en el trabajo
use una app de ligar mientras está con sus amigos
haya fingido un orgasmo
tenga el cajón de la mesilla más interesante
se líe con dos personas la misma noche
lo haya hecho en un sitio público
tenga un amigo con derecho a roce
mande un «¿estás despierto?» a las cuatro de la mañana
proponga un trío
se haya liado con alguien sin saber su nombre
tenga la fantasía más rara
pruebe cualquier cosa en la cama
sea pillado en pleno asunto
se enrolle en el baño de un bar
bese mejor
tenga más fotos subidas de tono en el móvil
se haya liado con alguien mucho mayor
haga un striptease con dos copas
salga corriendo a la mañana siguiente sin despedirse
gima tan fuerte que se enteren los vecinos
se ponga a ligar con el camarero
tenga un juguete erótico favorito
acabe liado con su peor enemigo
se enamore después de un solo polvo
cuente con todo detalle lo que hizo anoche
haya usado comida para algo que no era comer
tenga un vídeo que no quiere que veamos
se líe con alguien del grupo antes de que acabe el año
mienta sobre con cuánta gente ha estado
haya hecho algo en el coche
ligue solo para que le inviten a copas
duerma desnudo en casa ajena
escriba a tres ex la misma noche
`) },
} as const;

export type Category = keyof typeof QUESTION_BANK | 'todas';

/** Una idea al azar de la categoría que no esté entre las que se pasan. */
export function randomQuestion(category: Category, used: string[]): string {
  const pool: readonly string[] =
    category === 'todas' ? Object.values(QUESTION_BANK).flatMap((c) => c.questions) : QUESTION_BANK[category].questions;
  const taken = new Set(used.map((q) => q.toLowerCase()));
  const free = pool.filter((q) => !taken.has(q.toLowerCase()));
  return free[Math.floor(Math.random() * free.length)] ?? '';
}

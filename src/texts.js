// Every text of the page, one block per language. To add a language, copy a block and translate it.

export const TEXTS = {
  en: {
    approvedBy: (names) => `Approved by ${list('en', names)}`,
    authorAnswer: 'Waiting for an answer from the author',
    authorChanges: 'Waiting for changes from the author',
    columns: {
      again: { name: 'Review again', tooltip: 'The author has already answered the requested changes' },
      merge: { name: 'Ready to merge', tooltip: 'Approved, and nobody requests changes' },
      ongoing: { name: 'In progress', tooltip: 'A reviewer has answered and the conversation goes on' },
      review: { name: 'To review', tooltip: 'No reviewer has answered' },
    },
    commented: (names) => `${list('en', names)} commented`,
    days: (count) => (count === 1 ? '1 day' : `${count} days`),
    deletedUser: 'Deleted user',
    firstReview: 'Waiting for the first review',
    hours: (count) => `${count} h`,
    incomplete: 'Some pull requests may be missing: Bitbucket did not let the page read all of them.',
    language: 'en',
    leave: 'Delete the token from this browser',
    leaveDemo: 'Leave the demo',
    loading: 'Loading your pull requests…',
    minutes: (count) => `${count} min`,
    months: (count) => `${count} months`,
    noAnswer: 'Bitbucket is not responding. The page will try again in 5 minutes.',
    noAnswerSince: (when) => `Bitbucket is not responding. Last list loaded: ${when}.`,
    page: {
      approved: 'approved',
      changes: 'requests changes',
      commented: 'commented',
      createToken: 'Create it with these permissions:',
      demo: 'See a demo',
      email: 'Atlassian email',
      none: 'no answer yet',
      privacy: 'Note: the token is kept in this browser and is only sent to Bitbucket.',
      save: 'Save',
      token: 'Bitbucket token',
      tokenDocs: 'Atlassian documentation',
      tokenHow: 'How do I get the token?',
    },
    pushed: (name) => `${name} pushed changes after your review`,
    rejected: 'Bitbucket does not accept the token. Check the email, the permissions and whether it has expired.',
    replied: (name, comments) => `${name} replied to your ${['review', 'comment'][comments] ?? `${comments} comments`}`,
    requested: (names) => `${list('en', names)} requested changes`,
    reviewAgain: (names) => `Waiting for ${list('en', names)} to review it again`,
    stale: 'No activity',
    staleTooltip: 'More than 30 days without activity',
    unexpected: (detail) => `Bitbucket answered, but the page did not understand it (${detail}).`,
    waitingTime: 'Waiting time',
    yourTurn: 'Waiting for you',
    yours: 'yours',
  },
  es: {
    approvedBy: (names) => `Aprobado por ${list('es', names)}`,
    authorAnswer: 'Esperando respuesta del autor',
    authorChanges: 'Esperando cambios del autor',
    columns: {
      again: { name: 'Volver a revisar', tooltip: 'El autor ya ha respondido a los cambios pedidos' },
      merge: { name: 'Pendiente de merge', tooltip: 'Con aprobación y sin cambios pedidos' },
      ongoing: { name: 'En curso', tooltip: 'Un revisor ha respondido y la conversación sigue' },
      review: { name: 'Pendiente de revisar', tooltip: 'Ningún revisor ha respondido' },
    },
    commented: (names) => `${list('es', names)} ${names.length > 1 ? 'han' : 'ha'} comentado`,
    days: (count) => (count === 1 ? '1 día' : `${count} días`),
    deletedUser: 'Usuario eliminado',
    firstReview: 'Esperando la primera revisión',
    hours: (count) => `${count} h`,
    incomplete: 'Puede que falte algún pull request: Bitbucket no ha dejado leerlos todos.',
    language: 'es',
    leave: 'Borrar el token de este navegador',
    leaveDemo: 'Salir de la demo',
    loading: 'Cargando tus pull requests…',
    minutes: (count) => `${count} min`,
    months: (count) => `${count} meses`,
    noAnswer: 'Bitbucket no responde. Se volverá a intentar en 5 minutos.',
    noAnswerSince: (when) => `Bitbucket no responde. Última lista cargada: ${when}.`,
    page: {
      approved: 'aprobado',
      changes: 'pide cambios',
      commented: 'ha comentado',
      createToken: 'Créalo con estos permisos:',
      demo: 'Ver una demo',
      email: 'Email de Atlassian',
      none: 'sin responder',
      privacy: 'Nota: el token se guarda en este navegador y solo se envía a Bitbucket.',
      save: 'Guardar',
      token: 'Token de Bitbucket',
      tokenDocs: 'Documentación de Atlassian',
      tokenHow: '¿Cómo consigo el token?',
    },
    pushed: (name) => `${name} ha subido cambios tras tu revisión`,
    rejected: 'Bitbucket no acepta el token. Revisa el email, los permisos y si ha caducado.',
    replied: (name, comments) => (
      `${name} ha respondido a ${['tu revisión', 'tu comentario'][comments] ?? `tus ${comments} comentarios`}`
    ),
    requested: (names) => `${list('es', names)} ${names.length > 1 ? 'piden' : 'pide'} cambios`,
    reviewAgain: (names) => `Esperando a que ${list('es', names)} lo ${names.length > 1 ? 'revisen' : 'revise'} otra vez`,
    stale: 'Sin movimiento',
    staleTooltip: 'Más de 30 días sin movimiento',
    unexpected: (detail) => `Bitbucket responde, pero la página no ha entendido la respuesta (${detail}).`,
    waitingTime: 'Tiempo de espera',
    yourTurn: 'Pendiente de ti',
    yours: 'tuyo',
  },
};

/** The texts of the first language of the browser that exists here, or the English ones. */
export function textsFor(languages) {
  const found = languages.map((language) => language.split('-')[0]).find((language) => Object.hasOwn(TEXTS, language));

  return TEXTS[found ?? 'en'];
}

function list(language, names) {
  return new Intl.ListFormat(language).format(names);
}

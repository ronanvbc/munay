/**
 * Códigos de los errores que el servidor envía a la web (`{ error, code, params }`). El servidor no
 * redacta textos para la interfaz: la web traduce cada código al idioma de la persona con
 * src/locales/<idioma>/errors.json (`auth.invalidCredentials` → { "auth": { "invalidCredentials": … } }).
 * Una prueba comprueba que cada código tenga su texto en todos los idiomas.
 *
 * Los errores que aún no tienen código llegan solo con `error` (texto en español) y la web lo
 * muestra tal cual; se irán pasando a códigos área por área.
 */
export const ERROR_CODES = [
  'http.notFound',
  'http.forbidden',
  'http.unauthorized',
  'http.adminOnly',
  'http.internal',
  'auth.alreadyConfigured',
  'auth.invalidUsername',
  'auth.nameRequired',
  'auth.tooManyAttempts',
  'auth.invalidCredentials',
  'auth.accountDisabled',
  'auth.wrongCurrentPassword',
  'auth.invalidLanguage',
  'password.tooShort',
  'password.tooLong',
  'agent.notConfigured',
  'agent.invalidSettings',
  'agent.invalidUrl',
  'agent.insecureUrl',
  'agent.invalidModel',
  'agent.keyRequired',
  'agent.noSecretKey',
  'agent.keyUnreadable',
  'agent.invalidMessages',
  'agent.tooManyRequests',
  'agent.invalidKey',
  'agent.modelNotFound',
  'agent.unreachable',
  'agent.timeout',
  'agent.providerBusy',
  'agent.providerError',
  'agent.emptyReply',
  'qa.invalidName',
  'qa.invalidUrl',
  'qa.invalidBranch',
  'qa.invalidFramework',
  'qa.frameworkNotReady',
  'qa.invalidInstructions',
  'qa.notFound',
  'qa.notAllowed',
  'qa.agentMissing',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Datos que completan el texto del error («Espera {{seconds}} s»). */
export type ErrorParams = Record<string, string | number>;

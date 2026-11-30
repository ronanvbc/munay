/** Error con código HTTP: el mensaje se envía tal cual al cliente (debe ser apto para mostrarse). */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

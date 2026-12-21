// An error that is safe to show a person. Never put keys, prompts or upstream bodies in it.
export class CurlewError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

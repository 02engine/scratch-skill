export class ScratchSkillError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "ScratchSkillError";
    this.code = code;
    this.details = details;
  }
}

export const fail = (code, message, details) => {
  throw new ScratchSkillError(code, message, details);
};
